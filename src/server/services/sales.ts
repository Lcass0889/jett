import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, conflict, forbidden, notFound } from "../errors";
import { allocateProportional } from "@/lib/money";
import { CHANNELS, PAYMENT_METHODS, type Role } from "@/lib/constants";
import { isDateKey, keyToDate } from "@/lib/dates";
import { consumeFifo, defaultWarehouseId, assertWarehouse, restoreToLot } from "./inventory";
import { recomputeProductsSafe } from "./intelligence";
import { maxDiscountPct } from "./settings";
import { requestApproval } from "./approvals";
import { createEmailDraftTx } from "./mailx";

export async function nextNumber(tx: Tx, orgId: string, key: string, start = 1000) {
  const c = await tx.counter.upsert({
    where: { organizationId_key: { organizationId: orgId, key } },
    create: { organizationId: orgId, key, value: start + 1 },
    update: { value: { increment: 1 } },
  });
  return c.value;
}

export const orderInput = z.object({
  customerId: z.string().nullable().optional(),
  channel: z.enum(CHANNELS),
  warehouseId: z.string().nullable().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable().optional(),
  receiptTracking: z.enum(["TRACKED", "UNKNOWN"]).default("TRACKED"),
  items: z
    .array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive("Quantidade deve ser maior que zero"), unitPriceCents: z.number().int().min(0).optional() }))
    .min(1, "Inclua ao menos um item"),
  discountPct: z.number().min(0).max(100).default(0),
  receivables: z.array(z.object({ dueDate: z.string().refine(isDateKey), amountCents: z.number().int().positive() })).default([]),
  campaignId: z.string().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  externalRef: z.string().max(80).nullable().optional(),
});

/** Cria pedido em rascunho; totais calculados no servidor em centavos. Desconto acima do limite gera aprovação. */
export async function createOrder(ctx: Ctx, raw: z.input<typeof orderInput>, tx?: Tx) {
  assertCan(ctx, "orders:write");
  const input = orderInput.parse(raw);
  const run = async (db: Tx) => {
    if (input.customerId) {
      const c = await db.customer.findFirst({ where: { id: input.customerId, organizationId: ctx.orgId } });
      if (!c) throw notFound("Cliente");
    }
    const warehouseId = input.warehouseId ? (await assertWarehouse(ctx.orgId, input.warehouseId, db)).id : await defaultWarehouseId(ctx.orgId, db);
    const ids = [...new Set(input.items.map((i) => i.productId))];
    const products = await db.product.findMany({ where: { id: { in: ids }, organizationId: ctx.orgId } });
    if (products.length !== ids.length) throw notFound("Produto");
    const pmap = new Map(products.map((p) => [p.id, p]));
    const lines = input.items.map((it) => {
      const p = pmap.get(it.productId)!;
      if (!p.active) throw badRequest(`${p.sku} está inativo.`);
      const unit = it.unitPriceCents ?? p.priceCents;
      if (unit !== p.priceCents && ctx.role === "OPERADOR") throw forbidden("Operadores não podem alterar o preço unitário. Use desconto dentro do limite ou solicite aprovação.");
      return { p, quantity: it.quantity, unit };
    });
    const lineTotals = lines.map((l) => l.quantity * l.unit);
    const subtotal = lineTotals.reduce((a, b) => a + b, 0);
    const limit = await maxDiscountPct(ctx.orgId, ctx.role, db);
    const overLimit = input.discountPct > limit;
    const applied = overLimit ? 0 : input.discountPct;
    const discount = Math.round((subtotal * applied) / 100);
    const parts = allocateProportional(discount, lineTotals);
    if (input.campaignId) {
      const camp = await db.campaign.findFirst({ where: { id: input.campaignId, organizationId: ctx.orgId } });
      if (!camp) throw notFound("Campanha");
    }
    const number = await nextNumber(db, ctx.orgId, "order");
    const order = await db.order.create({
      data: {
        organizationId: ctx.orgId,
        number,
        customerId: input.customerId ?? null,
        channel: input.channel,
        warehouseId,
        paymentMethod: input.paymentMethod ?? null,
        receiptTracking: input.receiptTracking,
        subtotalCents: subtotal,
        discountCents: discount,
        totalCents: subtotal - discount,
        notes: input.notes ?? null,
        externalRef: input.externalRef ?? null,
        campaignId: input.campaignId ?? null,
        createdById: ctx.userId,
        items: {
          create: lines.map((l, i) => ({
            productId: l.p.id,
            skuSnapshot: l.p.sku,
            nameSnapshot: l.p.name,
            quantity: l.quantity,
            unitPriceCents: l.unit,
            discountCents: parts[i],
            totalCents: lineTotals[i] - parts[i],
            tracksStockSnapshot: l.p.tracksStock,
          })),
        },
        receivables: { create: input.receivables.map((r) => ({ organizationId: ctx.orgId, dueDate: keyToDate(r.dueDate), amountCents: r.amountCents })) },
      },
    });
    let approvalId: string | null = null;
    if (overLimit) {
      approvalId = (
        await requestApproval(
          ctx,
          {
            actionType: "DESCONTO_EXCECIONAL",
            payload: { orderId: order.id, pct: input.discountPct },
            reason: `Desconto de ${input.discountPct}% no pedido #${number} acima do limite de ${limit}% do perfil.`,
            entityType: "Order",
            entityId: order.id,
          },
          db,
        )
      ).id;
    }
    await audit(db, ctx, "pedido.criar", "Order", order.id, { numero: number, total: order.totalCents, canal: input.channel });
    return { order, approvalId };
  };
  return tx ? run(tx) : prisma.$transaction(run);
}

/** Recalcula totais de um rascunho com novo percentual de desconto (usado na execução de aprovação). */
export async function applyDraftDiscount(tx: Tx, orderId: string, pct: number) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { orderBy: { id: "asc" } } } });
  const lineTotals = o.items.map((i) => i.quantity * i.unitPriceCents);
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const discount = Math.round((subtotal * pct) / 100);
  const parts = allocateProportional(discount, lineTotals);
  for (let i = 0; i < o.items.length; i++) await tx.orderItem.update({ where: { id: o.items[i].id }, data: { discountCents: parts[i], totalCents: lineTotals[i] - parts[i] } });
  return tx.order.update({ where: { id: orderId }, data: { subtotalCents: subtotal, discountCents: discount, totalCents: subtotal - discount } });
}

/**
 * Confirma a venda: baixa de estoque FIFO única e atômica, movimentações, alocações com custo histórico,
 * eventos para CRM/pós-venda/MailX. Repetir a confirmação não baixa de novo (idempotente).
 */
export async function confirmOrder(ctx: Ctx, orderId: string, opts: { at?: Date } = {}) {
  assertCan(ctx, "orders:write");
  const at = opts.at ?? new Date();
  const res = await prisma.$transaction((tx) => confirmOrderTx(tx, ctx, orderId, at));
  if (res.productIds.length) {
    await recomputeProductsSafe(ctx.orgId, res.productIds);
  }
  return { order: res.order, already: res.already };
}

/** Núcleo transacional da confirmação (reutilizado por criar+confirmar atômico). */
export async function confirmOrderTx(tx: Tx, ctx: Ctx, orderId: string, at: Date) {
  {
    const order = await tx.order.findFirst({ where: { id: orderId, organizationId: ctx.orgId }, include: { items: true, customer: true } });
    if (!order) throw notFound("Pedido");
    if (order.status === "CANCELLED") throw badRequest("Pedido cancelado não pode ser confirmado.");
    const flip = await tx.order.updateMany({ where: { id: order.id, status: "DRAFT" }, data: { status: "CONFIRMED", confirmedAt: at } });
    if (flip.count !== 1) return { order, already: true, productIds: [] as string[] };
    const productIds: string[] = [];
    for (const it of order.items) {
      if (!it.tracksStockSnapshot) continue; // serviço: sem movimentação
      const product = await tx.product.findUniqueOrThrow({ where: { id: it.productId } });
      if (!product.tracksStock) continue;
      const takes = await consumeFifo(tx, ctx, { productId: it.productId, warehouseId: order.warehouseId, quantity: it.quantity, productLabel: product.sku });
      const revenue = allocateProportional(it.totalCents, takes.map((t) => t.quantity));
      for (let i = 0; i < takes.length; i++) {
        const t = takes[i];
        await tx.saleLotAllocation.create({
          data: { organizationId: ctx.orgId, orderItemId: it.id, lotId: t.lotId, quantity: t.quantity, unitCostCents: t.unitCostCents, netRevenueCents: revenue[i], soldAt: at },
        });
        await tx.inventoryMovement.create({
          data: {
            organizationId: ctx.orgId,
            productId: it.productId,
            lotId: t.lotId,
            warehouseId: t.warehouseId,
            type: "SALE",
            quantityDelta: -t.quantity,
            reason: `Venda #${order.number}`,
            orderId: order.id,
            actorId: ctx.userId,
            eventKey: `sale:${it.id}:${t.lotId}`,
            createdAt: at,
          },
        });
      }
      productIds.push(it.productId);
    }
    await tx.fulfillmentEvent.create({ data: { organizationId: ctx.orgId, orderId: order.id, fromStatus: null, toStatus: order.fulfillmentStatus, note: "Pedido confirmado", actorId: ctx.userId, createdAt: at } });
    // eventos integrados (idempotentes por chave)
    if (order.customer?.email) {
      await createEmailDraftTx(tx, ctx, { customerId: order.customer.id, orderId: order.id, type: "CONFIRMACAO_COMPRA", eventKey: `order-confirmed:${order.id}` });
    }
    await tx.opportunity.updateMany({ where: { organizationId: ctx.orgId, relatedOrderId: order.id }, data: { stage: "GANHO" } });
    if (order.campaignId && order.customerId) {
      await tx.campaignRecipient.updateMany({ where: { campaignId: order.campaignId, customerId: order.customerId, attributedOrderId: null }, data: { attributedOrderId: order.id, attributionRef: "informada pelo vendedor" } });
    }
    await audit(tx, ctx, "pedido.confirmar", "Order", order.id, { numero: order.number, total: order.totalCents });
    return { order: await tx.order.findUniqueOrThrow({ where: { id: order.id } }), already: false, productIds };
  }
}

/**
 * Cria e (opcionalmente) confirma a venda numa ÚNICA transação: se a baixa falhar (ex.: estoque insuficiente),
 * nada é gravado — nem rascunho, nem movimentação. Desconto acima do limite: rascunho sem desconto + aprovação.
 */
export async function createAndConfirmOrder(ctx: Ctx, raw: z.input<typeof orderInput>, opts: { confirm: boolean; receiveNow: boolean }) {
  assertCan(ctx, "orders:write");
  const at = new Date();
  const res = await prisma.$transaction(async (tx) => {
    const { order, approvalId } = await createOrder(ctx, raw, tx);
    if (!opts.confirm || approvalId) return { order, approvalId, confirmed: false, productIds: [] as string[] };
    const c = await confirmOrderTx(tx, ctx, order.id, at);
    if (opts.receiveNow) {
      assertCan(ctx, "receipts:write");
      await tx.customerReceipt.create({ data: { organizationId: ctx.orgId, orderId: order.id, amountCents: c.order.totalCents, receivedAt: at, method: c.order.paymentMethod, note: "Recebimento registrado na venda", createdById: ctx.userId } });
      await audit(tx, ctx, "pedido.recebimento", "Order", order.id, { valor: c.order.totalCents });
    }
    return { order: c.order, approvalId: null, confirmed: true, productIds: c.productIds };
  });
  if (res.productIds.length) {
    await recomputeProductsSafe(ctx.orgId, res.productIds);
  }
  return { order: res.order, approvalId: res.approvalId, confirmed: res.confirmed };
}

/** Cancela pedido. Venda confirmada: reverte as alocações originais uma única vez (sem estorno financeiro real). */
export async function cancelOrder(ctx: Ctx, orderId: string, reason: string) {
  assertCan(ctx, "orders:write");
  const pre = await prisma.order.findFirst({ where: { id: orderId, organizationId: ctx.orgId } });
  if (!pre) throw notFound("Pedido");
  if (pre.status === "CANCELLED") return { order: pre, already: true };
  if (pre.status === "CONFIRMED") assertCan(ctx, "orders:cancel", "Cancelar venda confirmada exige perfil de gestor ou administrador.");
  const res = await prisma.$transaction(async (tx) => {
    const returns = await tx.returnRecord.count({ where: { orderId } });
    if (returns) throw badRequest("Pedido com devolução registrada não pode ser cancelado; trate pela devolução.");
    const flip = await tx.order.updateMany({ where: { id: orderId, status: { in: ["DRAFT", "CONFIRMED"] } }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    if (flip.count !== 1) return { already: true, productIds: [] as string[] };
    const productIds: string[] = [];
    if (pre.status === "CONFIRMED") {
      const allocs = await tx.saleLotAllocation.findMany({ where: { orderItem: { orderId }, reversedAt: null }, include: { orderItem: true, lot: true } });
      for (const a of allocs) {
        const r = await tx.saleLotAllocation.updateMany({ where: { id: a.id, reversedAt: null }, data: { reversedAt: new Date() } });
        if (r.count !== 1) continue;
        await restoreToLot(tx, a.lotId, a.orderItem.productId, a.quantity);
        await tx.inventoryMovement.create({
          data: {
            organizationId: ctx.orgId,
            productId: a.orderItem.productId,
            lotId: a.lotId,
            warehouseId: a.lot.warehouseId,
            type: "SALE_REVERSAL",
            quantityDelta: a.quantity,
            reason: `Cancelamento #${pre.number}: ${reason || "sem motivo"}`,
            orderId,
            actorId: ctx.userId,
            eventKey: `reversal:${a.id}`,
          },
        });
        productIds.push(a.orderItem.productId);
      }
      const received = await tx.customerReceipt.aggregate({ where: { orderId }, _sum: { amountCents: true } });
      const net = received._sum.amountCents ?? 0;
      if (net > 0)
        await tx.customerReceipt.create({
          data: { organizationId: ctx.orgId, orderId, receivedAt: new Date(), amountCents: -net, note: "Reversão registrada por cancelamento (sem estorno real)", createdById: ctx.userId },
        });
    }
    await audit(tx, ctx, "pedido.cancelar", "Order", orderId, { numero: pre.number, motivo: reason, statusAnterior: pre.status });
    return { already: false, productIds };
  });
  if (res.productIds.length) await recomputeProductsSafe(ctx.orgId, [...new Set(res.productIds)]);
  return { order: await prisma.order.findUniqueOrThrow({ where: { id: orderId } }), already: res.already };
}

export const receiptInput = z.object({
  amountCents: z.number().int().positive("Valor deve ser positivo"),
  receivedAt: z.string().refine(isDateKey, "Data inválida"),
  method: z.string().max(40).optional().nullable(),
  note: z.string().max(300).optional().nullable(),
  requestId: z.string().max(80).optional(),
});

export async function registerReceipt(ctx: Ctx, orderId: string, raw: z.input<typeof receiptInput>) {
  assertCan(ctx, "receipts:write");
  const input = receiptInput.parse(raw);
  const res = await prisma.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, organizationId: ctx.orgId }, include: { items: true } });
    if (!o) throw notFound("Pedido");
    if (o.status !== "CONFIRMED") throw badRequest("Recebimentos só podem ser registrados em vendas confirmadas.");
    const ref = input.requestId ? `req:${input.requestId}` : null;
    if (ref) {
      const dup = await tx.customerReceipt.findFirst({ where: { orderId, externalRef: ref } });
      if (dup) return { receipt: dup, duplicated: true, productIds: [] };
    }
    const received = (await tx.customerReceipt.aggregate({ where: { orderId }, _sum: { amountCents: true } }))._sum.amountCents ?? 0;
    const returned = (await tx.returnRecord.aggregate({ where: { orderId }, _sum: { revenueCents: true } }))._sum.revenueCents ?? 0;
    const balance = o.totalCents - returned - received;
    if (input.amountCents > balance) throw badRequest(`Valor acima do saldo a receber (${(balance / 100).toFixed(2).replace(".", ",")}).`);
    const receipt = await tx.customerReceipt.create({
      data: { organizationId: ctx.orgId, orderId, amountCents: input.amountCents, receivedAt: keyToDate(input.receivedAt), method: input.method ?? null, note: input.note ?? null, externalRef: ref, createdById: ctx.userId },
    });
    if (o.receiptTracking !== "TRACKED") await tx.order.update({ where: { id: orderId }, data: { receiptTracking: "TRACKED" } });
    await audit(tx, ctx, "pedido.recebimento", "Order", orderId, { valor: input.amountCents, data: input.receivedAt });
    return { receipt, duplicated: false, productIds: o.items.map((i) => i.productId) };
  });
  if (res.productIds.length) {
    await recomputeProductsSafe(ctx.orgId, res.productIds);
  }
  return res;
}

export async function setReceiptTracking(ctx: Ctx, orderId: string, tracking: "TRACKED" | "UNKNOWN") {
  assertCan(ctx, "receipts:write");
  const o = await prisma.order.findFirst({ where: { id: orderId, organizationId: ctx.orgId }, include: { items: true } });
  if (!o) throw notFound("Pedido");
  await prisma.order.update({ where: { id: orderId }, data: { receiptTracking: tracking } });
  await audit(prisma, ctx, "pedido.recebimento_rastreamento", "Order", orderId, { tracking });
  await recomputeProductsSafe(ctx.orgId, o.items.map((i) => i.productId));
}

// ---------------------------------------------------------------- consultas

export async function listOrders(
  ctx: Ctx,
  f: { q?: string; status?: string; channel?: string; fulfillment?: string; from?: Date; to?: Date; customerId?: string; page?: number; pageSize?: number },
) {
  assertCan(ctx, "orders:write");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, f.pageSize ?? 20);
  const where: Prisma.OrderWhereInput = { organizationId: ctx.orgId };
  if (f.status) where.status = f.status;
  if (f.channel) where.channel = f.channel;
  if (f.fulfillment) where.fulfillmentStatus = f.fulfillment;
  if (f.customerId) where.customerId = f.customerId;
  const and: Prisma.OrderWhereInput[] = [];
  // período: pedido confirmado conta pela data da confirmação; rascunho e cancelado sem confirmação, pela criação
  if (f.from || f.to) {
    const range = { gte: f.from, lte: f.to };
    and.push({ OR: [{ confirmedAt: range }, { confirmedAt: null, createdAt: range }] });
  }
  if (f.q) {
    const n = Number(f.q.replace(/\D/g, ""));
    and.push({ OR: [{ customer: { name: { contains: f.q, mode: "insensitive" } } }, ...(n ? [{ number: n }] : [])] });
  }
  if (and.length) where.AND = and;
  const confirmedWhere: Prisma.OrderWhereInput = { ...where, AND: [...and, { status: "CONFIRMED" }] };
  const [total, items, gross, orgReturns] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: { customer: { select: { id: true, name: true } }, items: { select: { quantity: true } }, receipts: { select: { amountCents: true } } },
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.aggregate({ where: confirmedWhere, _sum: { totalCents: true } }),
    prisma.returnRecord.groupBy({ by: ["orderId"], where: { organizationId: ctx.orgId }, _sum: { revenueCents: true } }),
  ]);
  const returnedBy = new Map(orgReturns.map((r) => [r.orderId, r._sum.revenueCents ?? 0]));
  // devoluções dos pedidos confirmados que entram no filtro (descontadas do total vendido)
  let returnedInFilter = 0;
  if (returnedBy.size) {
    const hit = await prisma.order.findMany({ where: { ...confirmedWhere, id: { in: [...returnedBy.keys()] } }, select: { id: true } });
    returnedInFilter = hit.reduce((a, o) => a + (returnedBy.get(o.id) ?? 0), 0);
  }
  return {
    total,
    page,
    pageSize,
    confirmedNetCents: (gross._sum.totalCents ?? 0) - returnedInFilter,
    items: items.map((o) => {
      const returnedCents = returnedBy.get(o.id) ?? 0;
      return {
        ...o,
        units: o.items.reduce((a, i) => a + i.quantity, 0),
        receivedCents: o.receipts.reduce((a, r) => a + r.amountCents, 0),
        returnedCents,
        netCents: Math.max(0, o.totalCents - returnedCents),
      };
    }),
  };
}

export async function getOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "orders:write");
  const o = await prisma.order.findFirst({
    where: { id, organizationId: ctx.orgId },
    include: {
      customer: true,
      items: { include: { allocations: { include: { lot: { select: { id: true, receivedAt: true, sourceType: true, warehouseId: true, purchaseItemId: true } } } } } },
      receipts: { orderBy: { receivedAt: "asc" } },
      receivables: { orderBy: { dueDate: "asc" } },
    },
  });
  if (!o) throw notFound("Pedido");
  const canCosts = ctx.role === "ADMIN" || ctx.role === "GESTOR";
  const [events, tickets, emails, tasks, satisfaction, returns, auditEvents] = await Promise.all([
    prisma.fulfillmentEvent.findMany({ where: { orderId: id }, orderBy: { createdAt: "asc" } }),
    prisma.supportTicket.findMany({ where: { orderId: id, organizationId: ctx.orgId } }),
    prisma.emailDraft.findMany({ where: { orderId: id, organizationId: ctx.orgId }, orderBy: { createdAt: "desc" } }),
    prisma.followUpTask.findMany({ where: { orderId: id, organizationId: ctx.orgId } }),
    prisma.satisfactionResponse.findFirst({ where: { orderId: id, organizationId: ctx.orgId } }),
    prisma.returnRecord.findMany({ where: { orderId: id, organizationId: ctx.orgId } }),
    prisma.auditEvent.findMany({ where: { organizationId: ctx.orgId, entityType: "Order", entityId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const actorIds = [...new Set([...events.map((e) => e.actorId), ...auditEvents.map((a) => a.actorId)].filter(Boolean))] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } });
  return {
    ...o,
    items: o.items.map((it) => ({ ...it, allocations: it.allocations.map((a) => ({ ...a, unitCostCents: canCosts ? a.unitCostCents : null })) })),
    events,
    tickets,
    emails,
    tasks,
    satisfaction,
    returns,
    auditEvents,
    userNames: Object.fromEntries(users.map((u) => [u.id, u.name])),
  };
}

// ---------------------------------------------------------------- orçamentos e oportunidades

export const quoteInput = z.object({
  customerId: z.string().min(1),
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive() })).min(1),
  validDays: z.number().int().min(1).max(180).default(10),
  channel: z.enum(CHANNELS).default("B2B"),
  notes: z.string().max(1000).optional().nullable(),
});

export async function createQuote(ctx: Ctx, raw: z.input<typeof quoteInput>) {
  assertCan(ctx, "orders:write");
  const input = quoteInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findFirst({ where: { id: input.customerId, organizationId: ctx.orgId } });
    if (!c) throw notFound("Cliente");
    const products = await tx.product.findMany({ where: { id: { in: input.items.map((i) => i.productId) }, organizationId: ctx.orgId } });
    const pmap = new Map(products.map((p) => [p.id, p]));
    const items = input.items.map((i) => {
      const p = pmap.get(i.productId);
      if (!p) throw notFound("Produto");
      return { productId: p.id, sku: p.sku, name: p.name, quantity: i.quantity, unitPriceCents: p.priceCents };
    });
    const total = items.reduce((a, i) => a + i.quantity * i.unitPriceCents, 0);
    const number = await nextNumber(tx, ctx.orgId, "quote", 50);
    const quote = await tx.quote.create({
      data: {
        organizationId: ctx.orgId,
        number,
        customerId: c.id,
        state: "ENVIADO",
        items: JSON.stringify(items),
        totalCents: total,
        channel: input.channel,
        expirationDate: new Date(Date.now() + input.validDays * 86400_000),
        notes: input.notes ?? null,
        createdById: ctx.userId,
      },
    });
    await tx.opportunity.create({ data: { organizationId: ctx.orgId, customerId: c.id, title: `Orçamento #${number}`, stage: "NEGOCIACAO", estimatedValueCents: total, quoteId: quote.id } });
    await audit(tx, ctx, "orcamento.criar", "Quote", quote.id, { numero: number, total });
    return quote;
  });
}

/** Converte orçamento em pedido rascunho (sem baixa de estoque). Idempotente. */
export async function convertQuote(ctx: Ctx, quoteId: string) {
  assertCan(ctx, "orders:write");
  return prisma.$transaction(async (tx) => {
    const q = await tx.quote.findFirst({ where: { id: quoteId, organizationId: ctx.orgId } });
    if (!q) throw notFound("Orçamento");
    if (q.convertedOrderId) return { order: await tx.order.findUniqueOrThrow({ where: { id: q.convertedOrderId } }), already: true };
    if (q.expirationDate < new Date()) throw badRequest("Orçamento expirado.");
    if (q.state === "RECUSADO") throw badRequest("Orçamento recusado.");
    const items = JSON.parse(q.items) as { productId: string; quantity: number; unitPriceCents: number }[];
    const { order } = await createOrder(ctx, { customerId: q.customerId, channel: q.channel as (typeof CHANNELS)[number], items: items.map((i) => ({ productId: i.productId, quantity: i.quantity, unitPriceCents: ctx.role === "OPERADOR" ? undefined : i.unitPriceCents })), paymentMethod: "BOLETO" }, tx);
    const upd = await tx.quote.updateMany({ where: { id: q.id, convertedOrderId: null }, data: { state: "CONVERTIDO", convertedOrderId: order.id } });
    if (upd.count !== 1) throw conflict("Orçamento já convertido.");
    await tx.order.update({ where: { id: order.id }, data: { quoteId: q.id } });
    await tx.opportunity.updateMany({ where: { organizationId: ctx.orgId, quoteId: q.id }, data: { relatedOrderId: order.id } });
    await audit(tx, ctx, "orcamento.converter", "Quote", q.id, { pedido: order.number });
    return { order, already: false };
  });
}

export async function setQuoteState(ctx: Ctx, quoteId: string, state: "ACEITO" | "RECUSADO" | "EXPIRADO" | "ENVIADO") {
  assertCan(ctx, "orders:write");
  const q = await prisma.quote.findFirst({ where: { id: quoteId, organizationId: ctx.orgId } });
  if (!q) throw notFound("Orçamento");
  if (q.state === "CONVERTIDO") throw badRequest("Orçamento convertido não pode mudar de estado.");
  await prisma.quote.update({ where: { id: q.id }, data: { state } });
  if (state === "RECUSADO") await prisma.opportunity.updateMany({ where: { quoteId: q.id }, data: { stage: "PERDIDO" } });
  await audit(prisma, ctx, "orcamento.estado", "Quote", q.id, { state });
}

export async function createOpportunity(ctx: Ctx, input: { customerId: string; title: string; estimatedValueCents: number }) {
  assertCan(ctx, "orders:write");
  if (input.title.trim().length < 3) throw badRequest("Informe o título.");
  const c = await prisma.customer.findFirst({ where: { id: input.customerId, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  const o = await prisma.opportunity.create({ data: { organizationId: ctx.orgId, customerId: c.id, title: input.title.trim(), estimatedValueCents: Math.max(0, Math.round(input.estimatedValueCents)) } });
  await audit(prisma, ctx, "oportunidade.criar", "Opportunity", o.id, { titulo: o.title });
  return o;
}

export async function moveOpportunity(ctx: Ctx, id: string, stage: string) {
  assertCan(ctx, "orders:write");
  if (!["NOVO", "NEGOCIACAO", "GANHO", "PERDIDO"].includes(stage)) throw badRequest("Etapa inválida.");
  const o = await prisma.opportunity.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!o) throw notFound("Oportunidade");
  await prisma.opportunity.update({ where: { id }, data: { stage } });
  await audit(prisma, ctx, "oportunidade.etapa", "Opportunity", id, { de: o.stage, para: stage });
}

export function roleCanEditPrice(role: Role | null) {
  return role === "ADMIN" || role === "GESTOR";
}

export { AppError, notify };

export async function listQuotes(ctx: Ctx) {
  assertCan(ctx, "orders:write");
  const rows = await prisma.quote.findMany({ where: { organizationId: ctx.orgId }, include: { customer: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  const orderIds = rows.map((q) => q.convertedOrderId).filter(Boolean) as string[];
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true, status: true } });
  const om = new Map(orders.map((o) => [o.id, o]));
  return rows.map((q) => ({
    ...q,
    items: JSON.parse(q.items) as { productId: string; sku: string; name: string; quantity: number; unitPriceCents: number }[],
    order: q.convertedOrderId ? om.get(q.convertedOrderId) ?? null : null,
    expired: !q.convertedOrderId && q.expirationDate < new Date(),
  }));
}

export async function listOpportunities(ctx: Ctx) {
  assertCan(ctx, "orders:write");
  const rows = await prisma.opportunity.findMany({ where: { organizationId: ctx.orgId }, include: { customer: { select: { id: true, name: true } } }, orderBy: { updatedAt: "desc" }, take: 300 });
  const orders = await prisma.order.findMany({ where: { id: { in: rows.map((r) => r.relatedOrderId).filter(Boolean) as string[] } }, select: { id: true, number: true, status: true } });
  const om = new Map(orders.map((o) => [o.id, o]));
  return rows.map((r) => ({ ...r, order: r.relatedOrderId ? om.get(r.relatedOrderId) ?? null : null }));
}

/** Dados de apoio para formulários de venda/orçamento (limitados para catálogos grandes). */
export async function salesFormOptions(ctx: Ctx) {
  assertCan(ctx, "orders:write");
  const [customers, products, warehouses, campaigns, maxPct] = await Promise.all([
    prisma.customer.findMany({ where: { organizationId: ctx.orgId, active: true }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" }, take: 2000 }),
    prisma.product.findMany({ where: { organizationId: ctx.orgId, active: true }, select: { id: true, sku: true, name: true, priceCents: true, tracksStock: true, quantity: true, minQuantity: true }, orderBy: { sku: "asc" }, take: 1000 }),
    prisma.warehouse.findMany({ where: { organizationId: ctx.orgId, active: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] }),
    prisma.campaign.findMany({ where: { organizationId: ctx.orgId, state: "ENVIADA" }, select: { id: true, name: true }, orderBy: { sentAt: "desc" } }),
    maxDiscountPct(ctx.orgId, ctx.role),
  ]);
  const productCount = await prisma.product.count({ where: { organizationId: ctx.orgId, active: true } });
  return { customers, products, productsTruncated: productCount > products.length, warehouses, campaigns, maxPct };
}
