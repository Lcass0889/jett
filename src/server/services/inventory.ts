import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, type Db, type Tx } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { recomputeProductsSafe } from "./intelligence";

// ---------------------------------------------------------------------------
// Estado de estoque
// ---------------------------------------------------------------------------

export type StockStatus = "EM_ESTOQUE" | "ESTOQUE_BAIXO" | "SEM_ESTOQUE" | "NAO_SE_APLICA";
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  EM_ESTOQUE: "Em estoque",
  ESTOQUE_BAIXO: "Estoque baixo",
  SEM_ESTOQUE: "Sem estoque",
  NAO_SE_APLICA: "Não se aplica",
};

export function stockStatus(p: { tracksStock: boolean; quantity: number; minQuantity: number }): StockStatus {
  if (!p.tracksStock) return "NAO_SE_APLICA";
  if (p.quantity <= 0) return "SEM_ESTOQUE";
  if (p.quantity <= p.minQuantity) return "ESTOQUE_BAIXO";
  return "EM_ESTOQUE";
}

/** Estoque baixo = produto ativo, com controle de estoque e quantidade ≤ mínimo (inclui sem estoque). */
export const lowStockWhere = (orgId: string): Prisma.ProductWhereInput => ({
  organizationId: orgId,
  active: true,
  tracksStock: true,
});

export async function listLowStockProducts(orgId: string, db: Db = prisma, limit = 50) {
  // Comparação entre colunas: feita via SQL para não carregar o catálogo inteiro.
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Product"
    WHERE "organizationId" = ${orgId} AND active = true AND "tracksStock" = true AND quantity <= "minQuantity"
    ORDER BY quantity ASC, sku ASC LIMIT ${limit}`;
  if (!rows.length) return [];
  return db.product.findMany({ where: { id: { in: rows.map((r) => r.id) } }, orderBy: [{ quantity: "asc" }, { sku: "asc" }] });
}

export async function countLowStock(orgId: string, db: Db = prisma): Promise<number> {
  const r = await db.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM "Product" WHERE "organizationId" = ${orgId} AND active = true AND "tracksStock" = true AND quantity <= "minQuantity"`;
  return Number(r[0]?.n ?? 0);
}

// ---------------------------------------------------------------------------
// Depósitos e fornecedores
// ---------------------------------------------------------------------------

export async function listWarehouses(orgId: string, db: Db = prisma) {
  return db.warehouse.findMany({ where: { organizationId: orgId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
}

export async function defaultWarehouseId(orgId: string, db: Db = prisma): Promise<string> {
  const w = await db.warehouse.findFirst({ where: { organizationId: orgId, active: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  if (!w) throw badRequest("Nenhum depósito ativo cadastrado.");
  return w.id;
}

export async function assertWarehouse(orgId: string, id: string, db: Db = prisma) {
  const w = await db.warehouse.findFirst({ where: { id, organizationId: orgId } });
  if (!w) throw notFound("Depósito");
  if (!w.active) throw badRequest("Depósito inativo.");
  return w;
}

export async function createWarehouse(ctx: Ctx, name: string) {
  assertCan(ctx, "inventory:write");
  const n = name.trim();
  if (n.length < 2) throw badRequest("Informe o nome do depósito.");
  const w = await prisma.warehouse.create({ data: { organizationId: ctx.orgId, name: n } });
  await audit(prisma, ctx, "deposito.criar", "Warehouse", w.id, { name: n });
  return w;
}

export async function listSuppliers(orgId: string, db: Db = prisma) {
  return db.supplier.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } });
}

export async function createSupplier(ctx: Ctx, input: { name: string; contact?: string | null; externalRef?: string | null }) {
  assertCan(ctx, "inventory:write");
  const name = input.name.trim();
  if (name.length < 2) throw badRequest("Informe o nome do fornecedor.");
  const s = await prisma.supplier.create({
    data: { organizationId: ctx.orgId, name, contact: input.contact || null, externalRef: input.externalRef || null },
  });
  await audit(prisma, ctx, "fornecedor.criar", "Supplier", s.id, { name });
  return s;
}

// ---------------------------------------------------------------------------
// Produtos
// ---------------------------------------------------------------------------

export const productInput = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "SKU obrigatório")
    .max(60)
    .regex(/^[A-Za-z0-9._\-/]+$/, "SKU deve conter apenas letras, números, ponto, hífen, barra ou sublinhado")
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2, "Nome obrigatório").max(160),
  baseName: z.string().trim().max(160).optional().nullable(),
  variant: z.string().trim().max(40).optional().nullable(),
  category: z.string().trim().min(1).max(80).default("Geral"),
  description: z.string().max(2000).default(""),
  priceCents: z.number().int().min(0, "Preço não pode ser negativo"),
  tracksStock: z.boolean().default(true),
  minQuantity: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
  initialQuantity: z.number().int().min(0).default(0),
  initialUnitCostCents: z.number().int().min(0).nullable().optional(),
  warehouseId: z.string().optional().nullable(),
});

export async function createProduct(ctx: Ctx, raw: z.input<typeof productInput>) {
  assertCan(ctx, "inventory:write");
  const input = productInput.parse(raw);
  if (!input.tracksStock && input.initialQuantity > 0) throw badRequest("Serviços/itens sem controle de estoque não têm quantidade.");
  const exists = await prisma.product.findUnique({ where: { organizationId_sku: { organizationId: ctx.orgId, sku: input.sku } } });
  if (exists) throw conflict(`O SKU ${input.sku} já existe nesta organização.`);

  const product = await prisma.$transaction(async (tx) => {
    const p = await tx.product.create({
      data: {
        organizationId: ctx.orgId,
        sku: input.sku,
        name: input.name,
        baseName: input.baseName || null,
        variant: input.variant || null,
        category: input.category,
        description: input.description,
        priceCents: input.priceCents,
        tracksStock: input.tracksStock,
        minQuantity: input.tracksStock ? input.minQuantity : 0,
        active: input.active,
        quantity: 0,
      },
    });
    if (input.tracksStock && input.initialQuantity > 0) {
      const wh = input.warehouseId ? (await assertWarehouse(ctx.orgId, input.warehouseId, tx)).id : await defaultWarehouseId(ctx.orgId, tx);
      await addLot(tx, ctx, {
        productId: p.id,
        warehouseId: wh,
        quantity: input.initialQuantity,
        unitCostCents: input.initialUnitCostCents ?? null,
        receivedAt: new Date(),
        sourceType: "ADJUSTMENT",
        reason: "Estoque inicial informado no cadastro",
        movementType: "ADJUSTMENT_IN",
      });
    }
    await audit(tx, ctx, "produto.criar", "Product", p.id, { sku: p.sku });
    return p;
  });
  await recomputeProductsSafe(ctx.orgId, [product.id]);
  return product;
}

export const productUpdateInput = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  baseName: z.string().trim().max(160).nullable().optional(),
  variant: z.string().trim().max(40).nullable().optional(),
  category: z.string().trim().min(1).max(80).optional(),
  description: z.string().max(2000).optional(),
  priceCents: z.number().int().min(0).optional(),
  minQuantity: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
});

export async function updateProduct(ctx: Ctx, id: string, raw: z.input<typeof productUpdateInput>) {
  assertCan(ctx, "inventory:write");
  const input = productUpdateInput.parse(raw);
  const p = await prisma.product.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!p) throw notFound("Produto");
  const updated = await prisma.product.update({ where: { id }, data: { ...input, minQuantity: p.tracksStock ? input.minQuantity : 0 } });
  await audit(prisma, ctx, "produto.editar", "Product", id, { campos: Object.keys(input) });
  await recomputeProductsSafe(ctx.orgId, [id]);
  return updated;
}

export async function getProduct(ctx: Ctx, id: string) {
  assertCan(ctx, "inventory:read");
  const p = await prisma.product.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!p) throw notFound("Produto");
  return p;
}

export async function listProducts(
  ctx: Ctx,
  f: { q?: string; category?: string; status?: string; active?: string; page?: number; pageSize?: number; sort?: string },
) {
  assertCan(ctx, "inventory:read");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, f.pageSize ?? 25));
  const where: Prisma.ProductWhereInput = { organizationId: ctx.orgId };
  if (f.q) {
    const q = f.q.trim();
    where.OR = [{ sku: { contains: q.toUpperCase(), mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { category: { contains: q, mode: "insensitive" } }];
  }
  if (f.category) where.category = f.category;
  if (f.active === "ativos") where.active = true;
  if (f.active === "inativos") where.active = false;
  let idFilter: string[] | null = null;
  if (f.status === "SEM_ESTOQUE") Object.assign(where, { tracksStock: true, quantity: { lte: 0 } });
  else if (f.status === "NAO_SE_APLICA") where.tracksStock = false;
  else if (f.status === "ESTOQUE_BAIXO" || f.status === "EM_ESTOQUE") {
    const rows =
      f.status === "ESTOQUE_BAIXO"
        ? await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE "organizationId"=${ctx.orgId} AND "tracksStock"=true AND quantity>0 AND quantity<="minQuantity" LIMIT 5000`
        : await prisma.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE "organizationId"=${ctx.orgId} AND "tracksStock"=true AND quantity>"minQuantity" LIMIT 100000`;
    idFilter = rows.map((r) => r.id);
    where.id = { in: idFilter };
  }
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    f.sort === "quantity" ? [{ quantity: "asc" }] : f.sort === "price" ? [{ priceCents: "desc" }] : f.sort === "name" ? [{ name: "asc" }] : [{ sku: "asc" }];
  const [total, items, categories] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.product.groupBy({ by: ["category"], where: { organizationId: ctx.orgId }, orderBy: { category: "asc" } }),
  ]);
  return {
    total,
    page,
    pageSize,
    items: items.map((p) => ({ ...p, stockStatus: stockStatus(p) })),
    categories: categories.map((c) => c.category),
  };
}

// ---------------------------------------------------------------------------
// Lotes, FIFO e movimentações (primitivas transacionais)
// ---------------------------------------------------------------------------

type AddLotInput = {
  productId: string;
  warehouseId: string;
  quantity: number;
  unitCostCents: number | null;
  receivedAt: Date | null;
  sourceType: "PURCHASE" | "LEGACY" | "ADJUSTMENT" | "RETURN" | "TRANSFER" | "IMPORT";
  sourceRef?: string | null;
  purchaseItemId?: string | null;
  reason: string;
  movementType: string;
  eventKey?: string | null;
  at?: Date;
};

/** Cria lote + movimentação de entrada e incrementa o saldo do produto (mesma transação). */
export async function addLot(tx: Tx, ctx: Ctx, i: AddLotInput) {
  if (!Number.isInteger(i.quantity) || i.quantity <= 0) throw badRequest("Quantidade de entrada deve ser positiva.");
  const lot = await tx.inventoryLot.create({
    data: {
      organizationId: ctx.orgId,
      productId: i.productId,
      warehouseId: i.warehouseId,
      purchaseItemId: i.purchaseItemId ?? null,
      receivedAt: i.receivedAt,
      quantityReceived: i.quantity,
      quantityRemaining: i.quantity,
      unitCostCents: i.unitCostCents,
      sourceType: i.sourceType,
      sourceRef: i.sourceRef ?? null,
      createdAt: i.at ?? new Date(),
    },
  });
  await tx.product.update({ where: { id: i.productId }, data: { quantity: { increment: i.quantity } } });
  await tx.inventoryMovement.create({
    data: {
      organizationId: ctx.orgId,
      productId: i.productId,
      lotId: lot.id,
      warehouseId: i.warehouseId,
      type: i.movementType,
      quantityDelta: i.quantity,
      reason: i.reason,
      actorId: ctx.userId,
      eventKey: i.eventKey ?? null,
      createdAt: i.at ?? i.receivedAt ?? new Date(),
    },
  });
  return lot;
}

export type FifoTake = { lotId: string; quantity: number; unitCostCents: number | null; warehouseId: string };

/**
 * Consome saldo dos lotes em ordem FIFO (legado sem data primeiro, depois mais antigo).
 * Cada decremento é condicional (quantityRemaining >= retirada), garantindo que concorrência
 * nunca produza saldo negativo. Lança erro se o saldo for insuficiente (a transação é desfeita).
 */
export async function consumeFifo(
  tx: Tx,
  ctx: Ctx,
  p: { productId: string; warehouseId: string | null; quantity: number; productLabel: string },
): Promise<FifoTake[]> {
  if (!Number.isInteger(p.quantity) || p.quantity <= 0) throw badRequest("Quantidade deve ser positiva.");
  const lots = await tx.inventoryLot.findMany({
    where: {
      organizationId: ctx.orgId,
      productId: p.productId,
      quantityRemaining: { gt: 0 },
      ...(p.warehouseId ? { warehouseId: p.warehouseId } : {}),
    },
    orderBy: [{ receivedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }, { id: "asc" }],
  });
  const available = lots.reduce((a, l) => a + l.quantityRemaining, 0);
  if (available < p.quantity) {
    throw new AppError(409, `Estoque insuficiente para ${p.productLabel}: disponível ${available}, solicitado ${p.quantity}.`, "ESTOQUE_INSUFICIENTE");
  }
  let need = p.quantity;
  const takes: FifoTake[] = [];
  for (const lot of lots) {
    if (need <= 0) break;
    const take = Math.min(need, lot.quantityRemaining);
    const r = await tx.inventoryLot.updateMany({
      where: { id: lot.id, quantityRemaining: { gte: take } },
      data: { quantityRemaining: { decrement: take } },
    });
    if (r.count !== 1) throw new AppError(409, "O estoque mudou durante a operação. Tente novamente.", "CONCORRENCIA");
    takes.push({ lotId: lot.id, quantity: take, unitCostCents: lot.unitCostCents, warehouseId: lot.warehouseId });
    need -= take;
  }
  const r = await tx.product.updateMany({
    where: { id: p.productId, quantity: { gte: p.quantity } },
    data: { quantity: { decrement: p.quantity } },
  });
  if (r.count !== 1) throw new AppError(409, `Estoque insuficiente para ${p.productLabel}.`, "ESTOQUE_INSUFICIENTE");
  return takes;
}

/** Devolve unidades a um lote original (reversão/devolução vendável). */
export async function restoreToLot(tx: Tx, lotId: string, productId: string, quantity: number) {
  if (quantity <= 0) return;
  await tx.inventoryLot.update({ where: { id: lotId }, data: { quantityRemaining: { increment: quantity } } });
  await tx.product.update({ where: { id: productId }, data: { quantity: { increment: quantity } } });
}

async function notifyIfLowStock(tx: Tx, orgId: string, productId: string) {
  const p = await tx.product.findUnique({ where: { id: productId } });
  if (p && p.tracksStock && p.active && p.quantity <= p.minQuantity) {
    await notify(tx, orgId, {
      type: "ESTOQUE_BAIXO",
      title: `${p.quantity <= 0 ? "Sem estoque" : "Estoque baixo"}: ${p.sku}`,
      body: `${p.name} — saldo ${p.quantity}, mínimo ${p.minQuantity}.`,
      entityType: "Product",
      entityId: p.id,
      href: `/inventario/sku/${p.id}`,
    });
  }
}
export { notifyIfLowStock };

// ---------------------------------------------------------------------------
// Ajustes e transferências
// ---------------------------------------------------------------------------

export const adjustInput = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, "Informe uma quantidade diferente de zero"),
  reason: z.string().trim().min(5, "Informe o motivo do ajuste (mín. 5 caracteres)").max(300),
  unitCostCents: z.number().int().min(0).nullable().optional(),
  requestId: z.string().max(80).optional(),
});

export async function adjustStock(ctx: Ctx, raw: z.input<typeof adjustInput>) {
  assertCan(ctx, "inventory:write", "Ajustes de estoque exigem perfil de gestor ou administrador. Solicite aprovação.");
  const input = adjustInput.parse(raw);
  const product = await prisma.product.findFirst({ where: { id: input.productId, organizationId: ctx.orgId } });
  if (!product) throw notFound("Produto");
  if (!product.tracksStock) throw badRequest("Este item não possui controle de estoque.");
  await assertWarehouse(ctx.orgId, input.warehouseId);
  const eventKey = input.requestId ? `adjust:${ctx.orgId}:${input.requestId}` : null;
  if (eventKey && (await prisma.inventoryMovement.findFirst({ where: { eventKey: { startsWith: eventKey } } }))) {
    return { duplicated: true };
  }
  await prisma.$transaction(async (tx) => {
    if (input.delta > 0) {
      await addLot(tx, ctx, {
        productId: product.id,
        warehouseId: input.warehouseId,
        quantity: input.delta,
        unitCostCents: input.unitCostCents ?? null,
        receivedAt: new Date(),
        sourceType: "ADJUSTMENT",
        reason: input.reason,
        movementType: "ADJUSTMENT_IN",
        eventKey,
      });
    } else {
      const takes = await consumeFifo(tx, ctx, {
        productId: product.id,
        warehouseId: input.warehouseId,
        quantity: -input.delta,
        productLabel: product.sku,
      }).catch((e) => {
        if (e instanceof AppError && e.code === "ESTOQUE_INSUFICIENTE") throw badRequest("O ajuste deixaria o estoque negativo. Operação bloqueada.");
        throw e;
      });
      let i = 0;
      for (const t of takes) {
        await tx.inventoryMovement.create({
          data: {
            organizationId: ctx.orgId,
            productId: product.id,
            lotId: t.lotId,
            warehouseId: t.warehouseId,
            type: "ADJUSTMENT_OUT",
            quantityDelta: -t.quantity,
            reason: input.reason,
            actorId: ctx.userId,
            eventKey: eventKey ? `${eventKey}:${i++}` : null,
          },
        });
      }
      await notifyIfLowStock(tx, ctx.orgId, product.id);
    }
    await audit(tx, ctx, "estoque.ajustar", "Product", product.id, { delta: input.delta, motivo: input.reason, deposito: input.warehouseId });
  });
  await recomputeProductsSafe(ctx.orgId, [product.id]);
  return { ok: true };
}

export const transferInput = z.object({
  productId: z.string().min(1),
  fromWarehouseId: z.string().min(1),
  toWarehouseId: z.string().min(1),
  quantity: z.number().int().positive(),
  reason: z.string().trim().min(3).max(300),
});

/**
 * Transferência entre depósitos: preserva rastreabilidade criando lotes de destino com a mesma
 * data de recebimento, custo e vínculo de compra do lote de origem. Não conta como venda.
 */
export async function transferStock(ctx: Ctx, raw: z.input<typeof transferInput>) {
  assertCan(ctx, "inventory:write");
  const input = transferInput.parse(raw);
  if (input.fromWarehouseId === input.toWarehouseId) throw badRequest("Depósitos de origem e destino devem ser diferentes.");
  const product = await prisma.product.findFirst({ where: { id: input.productId, organizationId: ctx.orgId } });
  if (!product || !product.tracksStock) throw notFound("Produto com controle de estoque");
  await assertWarehouse(ctx.orgId, input.fromWarehouseId);
  await assertWarehouse(ctx.orgId, input.toWarehouseId);
  await prisma.$transaction(async (tx) => {
    const takes = await consumeFifo(tx, ctx, {
      productId: product.id,
      warehouseId: input.fromWarehouseId,
      quantity: input.quantity,
      productLabel: product.sku,
    });
    // consumeFifo decrementou o saldo do produto; a transferência não altera o total.
    await tx.product.update({ where: { id: product.id }, data: { quantity: { increment: input.quantity } } });
    for (const t of takes) {
      const src = await tx.inventoryLot.update({ where: { id: t.lotId }, data: { quantityTransferredOut: { increment: t.quantity } } });
      await tx.inventoryMovement.create({
        data: {
          organizationId: ctx.orgId,
          productId: product.id,
          lotId: t.lotId,
          warehouseId: t.warehouseId,
          type: "TRANSFER_OUT",
          quantityDelta: -t.quantity,
          reason: input.reason,
          actorId: ctx.userId,
        },
      });
      const dest = await tx.inventoryLot.create({
        data: {
          organizationId: ctx.orgId,
          productId: product.id,
          warehouseId: input.toWarehouseId,
          purchaseItemId: src.purchaseItemId,
          receivedAt: src.receivedAt,
          quantityReceived: t.quantity,
          quantityRemaining: t.quantity,
          unitCostCents: src.unitCostCents,
          sourceType: "TRANSFER",
          sourceRef: src.id,
        },
      });
      await tx.inventoryMovement.create({
        data: {
          organizationId: ctx.orgId,
          productId: product.id,
          lotId: dest.id,
          warehouseId: input.toWarehouseId,
          type: "TRANSFER_IN",
          quantityDelta: t.quantity,
          reason: input.reason,
          actorId: ctx.userId,
        },
      });
    }
    await audit(tx, ctx, "estoque.transferir", "Product", product.id, { ...input });
  });
  await recomputeProductsSafe(ctx.orgId, [product.id]);
  return { ok: true };
}

export async function listMovements(
  ctx: Ctx,
  f: { productId?: string; type?: string; warehouseId?: string; q?: string; page?: number; pageSize?: number },
) {
  assertCan(ctx, "inventory:read");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, f.pageSize ?? 30));
  const where: Prisma.InventoryMovementWhereInput = { organizationId: ctx.orgId };
  if (f.productId) where.productId = f.productId;
  if (f.type) where.type = f.type;
  if (f.warehouseId) where.warehouseId = f.warehouseId;
  if (f.q) where.product = { OR: [{ sku: { contains: f.q.toUpperCase(), mode: "insensitive" } }, { name: { contains: f.q, mode: "insensitive" } }] };
  const [total, items] = await Promise.all([
    prisma.inventoryMovement.count({ where }),
    prisma.inventoryMovement.findMany({
      where,
      include: { product: { select: { sku: true, name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  const actorIds = [...new Set(items.map((m) => m.actorId).filter(Boolean))] as string[];
  const orderIds = [...new Set(items.map((m) => m.orderId).filter(Boolean))] as string[];
  const [users, warehouses, orders] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }),
    listWarehouses(ctx.orgId),
    prisma.order.findMany({ where: { id: { in: orderIds }, organizationId: ctx.orgId }, select: { id: true, number: true } }),
  ]);
  const uName = new Map(users.map((u) => [u.id, u.name]));
  const wName = new Map(warehouses.map((w) => [w.id, w.name]));
  const oNum = new Map(orders.map((o) => [o.id, o.number]));
  return {
    total,
    page,
    pageSize,
    items: items.map((m) => ({
      ...m,
      actorName: m.actorId ? uName.get(m.actorId) ?? "—" : "Sistema",
      warehouseName: m.warehouseId ? wName.get(m.warehouseId) ?? "—" : "—",
      orderNumber: m.orderId ? oNum.get(m.orderId) ?? null : null,
    })),
  };
}

/** Verificação de integridade: saldo do produto = soma dos lotes. Usada em testes e na tela de qualidade de dados. */
export async function reconcileProduct(productId: string, db: Db = prisma) {
  const p = await db.product.findUniqueOrThrow({ where: { id: productId } });
  const agg = await db.inventoryLot.aggregate({ where: { productId }, _sum: { quantityRemaining: true } });
  const lotsSum = agg._sum.quantityRemaining ?? 0;
  return { productQuantity: p.quantity, lotsSum, ok: !p.tracksStock || p.quantity === lotsSum };
}

/** Saldo por depósito a partir dos lotes (reconcilia com o saldo do produto). */
export async function productBalances(ctx: Ctx, productId: string) {
  assertCan(ctx, "inventory:read");
  const p = await prisma.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
  if (!p) throw notFound("Produto");
  const [warehouses, groups] = await Promise.all([
    listWarehouses(ctx.orgId),
    prisma.inventoryLot.groupBy({ by: ["warehouseId"], where: { organizationId: ctx.orgId, productId }, _sum: { quantityRemaining: true } }),
  ]);
  const m = new Map(groups.map((g) => [g.warehouseId, g._sum.quantityRemaining ?? 0]));
  return {
    product: { ...p, stockStatus: stockStatus(p) },
    balances: warehouses.map((w) => ({ warehouseId: w.id, name: w.name, active: w.active, quantity: m.get(w.id) ?? 0 })),
  };
}

/** Busca leve para seletores (não carrega o catálogo inteiro). */
export async function searchProductsLite(ctx: Ctx, q: string, opts: { stockOnly?: boolean; activeOnly?: boolean; take?: number } = {}) {
  assertCan(ctx, "inventory:read");
  const t = q.trim();
  return prisma.product.findMany({
    where: {
      organizationId: ctx.orgId,
      ...(opts.stockOnly ? { tracksStock: true } : {}),
      ...(opts.activeOnly !== false ? { active: true } : {}),
      ...(t ? { OR: [{ sku: { contains: t.toUpperCase(), mode: "insensitive" } }, { name: { contains: t, mode: "insensitive" } }] } : {}),
    },
    orderBy: { sku: "asc" },
    take: Math.min(50, opts.take ?? 20),
    select: { id: true, sku: true, name: true, priceCents: true, quantity: true, minQuantity: true, tracksStock: true, active: true, category: true },
  });
}
