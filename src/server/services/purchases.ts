import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, conflict, notFound } from "../errors";
import { addLot, assertWarehouse } from "./inventory";
import { recomputeProductsSafe } from "./intelligence";
import { isDateKey, keyToDate } from "@/lib/dates";

const dateStr = z.string().refine(isDateKey, "Data inválida (AAAA-MM-DD)");

export const purchaseInput = z.object({
  supplierId: z.string().min(1, "Selecione o fornecedor"),
  warehouseId: z.string().min(1, "Selecione o depósito"),
  reference: z.string().trim().max(80).optional().nullable(),
  orderedAt: dateStr,
  receivedAt: dateStr.optional().nullable(), // vazio = pedido ainda não recebido
  notes: z.string().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive("Quantidade deve ser positiva"),
        unitCostCents: z.number().int().min(0, "Custo não pode ser negativo"),
      }),
    )
    .min(1, "Inclua ao menos um item"),
  installments: z
    .array(
      z.object({
        dueDate: dateStr,
        amountCents: z.number().int().positive("Valor da parcela deve ser positivo"),
        itemIndex: z.number().int().min(0).nullable().optional(), // vínculo opcional a um item
      }),
    )
    .default([]),
  payments: z
    .array(z.object({ installmentIndex: z.number().int().min(0), paidAt: dateStr, amountCents: z.number().int().positive() }))
    .default([]),
});

export async function createPurchase(ctx: Ctx, raw: z.input<typeof purchaseInput>) {
  assertCan(ctx, "inventory:write");
  const input = purchaseInput.parse(raw);
  const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, organizationId: ctx.orgId } });
  if (!supplier) throw notFound("Fornecedor");
  await assertWarehouse(ctx.orgId, input.warehouseId);
  const productIds = [...new Set(input.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({ where: { id: { in: productIds }, organizationId: ctx.orgId } });
  if (products.length !== productIds.length) throw notFound("Produto");
  const pmap = new Map(products.map((p) => [p.id, p]));
  for (const it of input.items) if (!pmap.get(it.productId)!.tracksStock) throw badRequest(`${pmap.get(it.productId)!.sku} não controla estoque e não pode ser comprado como mercadoria.`);
  if (input.reference) {
    const dup = await prisma.purchase.findFirst({ where: { organizationId: ctx.orgId, reference: input.reference } });
    if (dup) throw conflict(`Já existe compra com a referência ${input.reference}.`);
  }
  for (const ins of input.installments) {
    if (ins.itemIndex != null && ins.itemIndex >= input.items.length) throw badRequest("Parcela vinculada a item inexistente.");
  }
  if (input.receivedAt && input.receivedAt < input.orderedAt) throw badRequest("Recebimento não pode ser anterior ao pedido.");
  const total = input.items.reduce((a, i) => a + i.quantity * i.unitCostCents, 0);

  const purchase = await prisma.$transaction(async (tx) => {
    const p = await tx.purchase.create({
      data: {
        organizationId: ctx.orgId,
        supplierId: supplier.id,
        warehouseId: input.warehouseId,
        reference: input.reference || null,
        orderedAt: keyToDate(input.orderedAt),
        receivedAt: input.receivedAt ? keyToDate(input.receivedAt) : null,
        status: input.receivedAt ? "RECEIVED" : "ORDERED",
        totalCostCents: total,
        notes: input.notes || null,
        createdById: ctx.userId,
      },
    });
    const items = [];
    for (const it of input.items) {
      const item = await tx.purchaseItem.create({ data: { purchaseId: p.id, productId: it.productId, quantity: it.quantity, unitCostCents: it.unitCostCents } });
      items.push(item);
      if (input.receivedAt) await receiveItem(tx, ctx, p.id, item, input.warehouseId, keyToDate(input.receivedAt));
    }
    const installments = [];
    let n = 1;
    for (const ins of [...input.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
      installments.push(
        await tx.supplierInstallment.create({
          data: {
            organizationId: ctx.orgId,
            purchaseId: p.id,
            purchaseItemId: ins.itemIndex != null ? items[ins.itemIndex].id : null,
            number: n++,
            dueDate: keyToDate(ins.dueDate),
            amountCents: ins.amountCents,
          },
        }),
      );
    }
    // pagamentos informados junto ao cadastro (ex.: entrada à vista)
    const sortedInst = [...input.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    for (const pay of input.payments) {
      const original = input.installments[pay.installmentIndex];
      if (!original) throw badRequest("Pagamento vinculado a parcela inexistente.");
      const idx = sortedInst.indexOf(original);
      await payInstallment(tx, ctx, installments[idx].id, pay.amountCents, keyToDate(pay.paidAt), "Pagamento informado no cadastro da compra");
    }
    const instSum = input.installments.reduce((a, i) => a + i.amountCents, 0);
    await audit(tx, ctx, "compra.criar", "Purchase", p.id, {
      fornecedor: supplier.name,
      total,
      parcelas: input.installments.length,
      divergente: input.installments.length > 0 && instSum !== total,
    });
    return p;
  });
  await recomputeProductsSafe(ctx.orgId, productIds);
  return purchase;
}

async function receiveItem(tx: Tx, ctx: Ctx, purchaseId: string, item: { id: string; productId: string; quantity: number; unitCostCents: number }, warehouseId: string, at: Date) {
  await addLot(tx, ctx, {
    productId: item.productId,
    warehouseId,
    quantity: item.quantity,
    unitCostCents: item.unitCostCents,
    receivedAt: at,
    sourceType: "PURCHASE",
    sourceRef: purchaseId,
    purchaseItemId: item.id,
    reason: "Recebimento de compra",
    movementType: "PURCHASE_RECEIPT",
    eventKey: `receipt:${item.id}`,
    at,
  });
}

/** Registra o recebimento efetivo de uma compra pedida (idempotente). */
export async function receivePurchase(ctx: Ctx, purchaseId: string, receivedAtKey: string) {
  assertCan(ctx, "inventory:write");
  if (!isDateKey(receivedAtKey)) throw badRequest("Data de recebimento inválida.");
  const p = await prisma.purchase.findFirst({ where: { id: purchaseId, organizationId: ctx.orgId }, include: { items: true } });
  if (!p) throw notFound("Compra");
  if (p.status === "RECEIVED") return p;
  if (p.status === "CANCELLED") throw badRequest("Compra cancelada.");
  const at = keyToDate(receivedAtKey);
  const res = await prisma.$transaction(async (tx) => {
    const upd = await tx.purchase.updateMany({ where: { id: p.id, status: "ORDERED" }, data: { status: "RECEIVED", receivedAt: at } });
    if (upd.count !== 1) return tx.purchase.findUniqueOrThrow({ where: { id: p.id } });
    for (const it of p.items) await receiveItem(tx, ctx, p.id, it, p.warehouseId, at);
    await audit(tx, ctx, "compra.receber", "Purchase", p.id, { recebidoEm: receivedAtKey });
    return tx.purchase.findUniqueOrThrow({ where: { id: p.id } });
  });
  await recomputeProductsSafe(ctx.orgId, p.items.map((i) => i.productId));
  return res;
}

async function installmentPaid(tx: Tx, installmentId: string) {
  const agg = await tx.supplierPayment.aggregate({ where: { installmentId }, _sum: { amountCents: true } });
  return agg._sum.amountCents ?? 0;
}

async function payInstallment(tx: Tx, ctx: Ctx, installmentId: string, amountCents: number, paidAt: Date, note: string | null, externalRef?: string | null) {
  const inst = await tx.supplierInstallment.findFirst({ where: { id: installmentId, organizationId: ctx.orgId } });
  if (!inst) throw notFound("Parcela");
  const paid = await installmentPaid(tx, inst.id);
  const open = inst.amountCents - paid;
  if (amountCents > 0 && amountCents > open)
    throw badRequest(`Pagamento acima do saldo da parcela (saldo em aberto: ${(open / 100).toFixed(2).replace(".", ",")}).`);
  if (amountCents < 0 && -amountCents > paid) throw badRequest("Correção maior que o total pago na parcela.");
  return tx.supplierPayment.create({
    data: { organizationId: ctx.orgId, installmentId: inst.id, amountCents, paidAt, note, externalRef: externalRef ?? null, createdById: ctx.userId },
  });
}

export const paymentInput = z.object({
  installmentId: z.string().min(1),
  amountCents: z.number().int().refine((n) => n !== 0, "Valor não pode ser zero"),
  paidAt: dateStr,
  note: z.string().max(300).optional().nullable(),
  requestId: z.string().max(80).optional(), // idempotência contra cliques repetidos
});

/** Pagamento (ou correção negativa) de parcela de fornecedor. Bloqueia valor acima do saldo. */
export async function registerSupplierPayment(ctx: Ctx, raw: z.input<typeof paymentInput>) {
  assertCan(ctx, "inventory:write");
  const input = paymentInput.parse(raw);
  const ref = input.requestId ? `req:${input.requestId}` : null;
  const result = await prisma.$transaction(async (tx) => {
    if (ref) {
      const dup = await tx.supplierPayment.findFirst({ where: { organizationId: ctx.orgId, installmentId: input.installmentId, externalRef: ref } });
      if (dup) return { payment: dup, duplicated: true };
    }
    const payment = await payInstallment(
      tx,
      ctx,
      input.installmentId,
      input.amountCents,
      keyToDate(input.paidAt),
      input.note || (input.amountCents < 0 ? "Correção de lançamento" : null),
      ref,
    );
    await audit(tx, ctx, input.amountCents > 0 ? "fornecedor.pagamento" : "fornecedor.pagamento.correcao", "SupplierInstallment", input.installmentId, {
      valor: input.amountCents,
      data: input.paidAt,
    });
    return { payment, duplicated: false };
  });
  const inst = await prisma.supplierInstallment.findUnique({ where: { id: input.installmentId }, include: { purchase: { include: { items: true } } } });
  if (inst) await recomputeProductsSafe(ctx.orgId, inst.purchase.items.map((i) => i.productId));
  return result;
}

export async function listPurchases(ctx: Ctx, f: { q?: string; supplierId?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "inventory:costs");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, f.pageSize ?? 20);
  const where: Prisma.PurchaseWhereInput = { organizationId: ctx.orgId };
  if (f.supplierId) where.supplierId = f.supplierId;
  if (f.q) where.OR = [{ reference: { contains: f.q, mode: "insensitive" } }, { supplier: { name: { contains: f.q, mode: "insensitive" } } }];
  const [total, items] = await Promise.all([
    prisma.purchase.count({ where }),
    prisma.purchase.findMany({
      where,
      include: { supplier: true, items: { select: { id: true, quantity: true } }, installments: { include: { payments: true } } },
      orderBy: [{ orderedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const today = new Date();
  return {
    total,
    page,
    pageSize,
    items: items.map((p) => {
      const instTotal = p.installments.reduce((a, i) => a + i.amountCents, 0);
      const paid = p.installments.reduce((a, i) => a + i.payments.reduce((b, x) => b + x.amountCents, 0), 0);
      const overdue = p.installments.some((i) => i.dueDate < today && i.amountCents - i.payments.reduce((b, x) => b + x.amountCents, 0) > 0);
      return {
        id: p.id,
        reference: p.reference,
        supplierName: p.supplier.name,
        orderedAt: p.orderedAt,
        receivedAt: p.receivedAt,
        status: p.status,
        totalCostCents: p.totalCostCents,
        units: p.items.reduce((a, i) => a + i.quantity, 0),
        installmentsCount: p.installments.length,
        installmentsTotal: instTotal,
        paidCents: paid,
        openCents: instTotal - paid,
        divergent: p.installments.length > 0 && instTotal !== p.totalCostCents,
        overdue,
      };
    }),
  };
}

export async function getPurchase(ctx: Ctx, id: string) {
  assertCan(ctx, "inventory:costs");
  const p = await prisma.purchase.findFirst({
    where: { id, organizationId: ctx.orgId },
    include: {
      supplier: true,
      items: { include: { lots: true } },
      installments: { include: { payments: { orderBy: { paidAt: "asc" } } }, orderBy: { number: "asc" } },
    },
  });
  if (!p) throw notFound("Compra");
  const products = await prisma.product.findMany({ where: { id: { in: p.items.map((i) => i.productId) } }, select: { id: true, sku: true, name: true } });
  const wh = await prisma.warehouse.findUnique({ where: { id: p.warehouseId } });
  return { ...p, warehouseName: wh?.name ?? "—", products };
}
