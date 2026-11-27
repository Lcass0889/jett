/**
 * Consultas do Inventário Inteligente sobre os snapshots (LotMetric/ProductMetric):
 * filtros combináveis, ordenação e paginação no banco; exportação CSV filtrada; detalhe por SKU.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { notFound } from "../errors";
import { ensureMetricsFresh } from "./intelligence";
import { getReferenceDate, getSettings } from "./settings";

export type StockFilters = {
  view?: "sku" | "lote";
  q?: string;
  warehouseId?: string;
  category?: string;
  supplierId?: string;
  flag?: string; // ex.: PAGO_PARADO, PARADO_IDADE, DADOS_FALTANTES
  minAge?: number;
  dueBefore?: string; // AAAA-MM-DD
  onlyStagnant?: boolean;
  sort?: string;
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

// colunas anuláveis aceitam "nulls: last"; as demais exigem ordenação simples (exigência do Prisma)
const LOT_NULLABLE = new Set(["capitalCents", "ageDays", "nextDueDate", "depletionDays", "paidCapitalCents", "priorityGroup"]);
const PRODUCT_NULLABLE = new Set(["oldestAgeDays", "daysWithoutSale", "coverageDays", "nextDueDate", "priorityGroup", "turnover"]);
const order = (key: string, dir: "asc" | "desc", nullable: Set<string>) => (nullable.has(key) ? { [key]: { sort: dir, nulls: "last" as const } } : { [key]: dir });

const LOT_SORT: Record<string, keyof Prisma.LotMetricOrderByWithRelationInput> = {
  sku: "sku",
  capital: "capitalCents",
  idade: "ageDays",
  saldo: "quantityRemaining",
  vencimento: "nextDueDate",
  esgotar: "depletionDays",
  pago: "paidCapitalCents",
  prioridade: "priorityGroup",
};
const PRODUCT_SORT: Record<string, keyof Prisma.ProductMetricOrderByWithRelationInput> = {
  sku: "sku",
  capital: "capitalCents",
  idade: "oldestAgeDays",
  saldo: "balance",
  semvenda: "daysWithoutSale",
  velocidade: "velocity",
  cobertura: "coverageDays",
  vencimento: "nextDueDate",
  parado: "stagnantCapitalCents",
  prioridade: "priorityGroup",
  giro: "turnover",
};

function lotWhere(ctx: Ctx, f: StockFilters): Prisma.LotMetricWhereInput {
  const and: Prisma.LotMetricWhereInput[] = [{ organizationId: ctx.orgId }];
  if (f.q) and.push({ OR: [{ sku: { contains: f.q.toUpperCase(), mode: "insensitive" } }, { productName: { contains: f.q, mode: "insensitive" } }] });
  if (f.warehouseId) and.push({ warehouseId: f.warehouseId });
  if (f.category) and.push({ category: f.category });
  if (f.supplierId) and.push({ supplierId: f.supplierId });
  if (f.flag) and.push({ flags: { contains: `|${f.flag}|` } });
  if (f.minAge != null) and.push({ ageDays: { gte: f.minAge } });
  if (f.dueBefore) and.push({ nextDueDate: { lte: new Date(`${f.dueBefore}T23:59:59Z`) } });
  if (f.onlyStagnant) and.push({ OR: [{ flags: { contains: "|PARADO_IDADE|" } }, { flags: { contains: "|PARADO_SEM_VENDA|" } }] });
  return { AND: and };
}

function productWhere(ctx: Ctx, f: StockFilters): Prisma.ProductMetricWhereInput {
  const and: Prisma.ProductMetricWhereInput[] = [{ organizationId: ctx.orgId, warehouseKey: f.warehouseId || "ALL" }];
  if (f.q) and.push({ OR: [{ sku: { contains: f.q.toUpperCase(), mode: "insensitive" } }, { productName: { contains: f.q, mode: "insensitive" } }] });
  if (f.category) and.push({ category: f.category });
  if (f.flag) and.push({ flags: { contains: `|${f.flag}|` } });
  if (f.minAge != null) and.push({ oldestAgeDays: { gte: f.minAge } });
  if (f.dueBefore) and.push({ nextDueDate: { lte: new Date(`${f.dueBefore}T23:59:59Z`) } });
  if (f.onlyStagnant) and.push({ stagnantCapitalCents: { gt: 0 } });
  return { AND: and };
}

type LotPage = { view: "lote"; total: number; page: number; pageSize: number; items: Prisma.LotMetricGetPayload<object>[] };
type SkuPage = { view: "sku"; total: number; page: number; pageSize: number; items: Prisma.ProductMetricGetPayload<object>[] };
export async function listStock(ctx: Ctx, f: StockFilters & { view: "lote" }): Promise<LotPage>;
export async function listStock(ctx: Ctx, f: StockFilters): Promise<LotPage | SkuPage>;
export async function listStock(ctx: Ctx, f: StockFilters): Promise<LotPage | SkuPage> {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, f.pageSize ?? 25));
  const dir = f.dir === "asc" ? "asc" : "desc";
  if (f.view === "lote") {
    const where = lotWhere(ctx, f);
    const sortKey = LOT_SORT[f.sort ?? "capital"] ?? "capitalCents";
    const [total, items] = await Promise.all([
      prisma.lotMetric.count({ where }),
      prisma.lotMetric.findMany({ where, orderBy: [order(sortKey as string, dir, LOT_NULLABLE), { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { view: "lote" as const, total, page, pageSize, items };
  }
  const where = productWhere(ctx, f);
  if (f.supplierId) {
    const ids = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, supplierId: f.supplierId }, select: { productId: true }, distinct: ["productId"] });
    (where.AND as Prisma.ProductMetricWhereInput[]).push({ productId: { in: ids.map((i) => i.productId) } });
  }
  const sortKey = PRODUCT_SORT[f.sort ?? "capital"] ?? "capitalCents";
  const [total, items] = await Promise.all([
    prisma.productMetric.count({ where }),
    prisma.productMetric.findMany({ where, orderBy: [order(sortKey as string, dir, PRODUCT_NULLABLE), { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { view: "sku" as const, total, page, pageSize, items };
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Exportação CSV filtrada (separador ;) — até 50.000 linhas por arquivo. */
export async function exportStockCsv(ctx: Ctx, f: StockFilters) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const lines: string[] = [];
  if (f.view === "lote") {
    lines.push(["SKU", "Produto", "Categoria", "Depósito", "Fornecedor", "Recebido em", "Idade (dias)", "Saldo", "Custo unit.", "Capital", "Pago atribuído", "Situação fornecedor", "Em aberto", "Próx. vencimento", "Recup. comercial (%)", "Recup. financeira", "Dias p/ esgotar", "Prazo×giro", "Classificações", "Dados faltantes"].join(";"));
    const rows = await prisma.lotMetric.findMany({ where: lotWhere(ctx, f), orderBy: { capitalCents: "desc" }, take: 50_000 });
    for (const r of rows)
      lines.push([r.sku, r.productName, r.category, r.warehouseName, r.supplierName, r.receivedAt, r.ageDays, r.quantityRemaining, money(r.unitCostCents), money(r.capitalCents), money(r.paidCapitalCents), r.supplierStatus, money(r.outstandingCents), r.nextDueDate, r.commercialBp == null ? "" : (r.commercialBp / 100).toFixed(1).replace(".", ","), r.financialStatus, r.depletionDays ?? "sem previsão", r.dueRisk, r.flags.split("|").filter(Boolean).join(","), r.missingFields].map(csvCell).join(";"));
  } else {
    lines.push(["SKU", "Produto", "Categoria", "Escopo", "Fornecedores", "Saldo", "Capital", "Idade mais antiga", "Dias sem venda", "Vendas/dia", "Dias p/ esgotar", "Giro", "Próx. vencimento", "Situação fornecedor", "Recup. comercial (%)", "Recup. financeira", "Risco", "Motivos"].join(";"));
    const whName = new Map((await prisma.warehouse.findMany({ where: { organizationId: ctx.orgId }, select: { id: true, name: true } })).map((w) => [w.id, w.name]));
    const where = productWhere(ctx, f);
    if (f.supplierId) {
      const ids = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, supplierId: f.supplierId }, select: { productId: true }, distinct: ["productId"] });
      (where.AND as Prisma.ProductMetricWhereInput[]).push({ productId: { in: ids.map((i) => i.productId) } });
    }
    const rows = await prisma.productMetric.findMany({ where, orderBy: { capitalCents: "desc" }, take: 50_000 });
    for (const r of rows)
      lines.push([r.sku, r.productName, r.category, r.warehouseKey === "ALL" ? "Todos os depósitos" : whName.get(r.warehouseKey) ?? r.warehouseKey, r.supplierNames, r.balance, money(r.capitalCents), r.oldestAgeDays, r.daysWithoutSale, r.velocity.toFixed(2).replace(".", ","), r.coverageDays == null ? "sem previsão" : Math.ceil(r.coverageDays), r.turnover == null ? "N/D" : r.turnover.toFixed(2).replace(".", ","), r.nextDueDate, r.supplierStatus, r.commercialBp == null ? "" : (r.commercialBp / 100).toFixed(1).replace(".", ","), r.financialStatus, r.riskLevel, r.riskReasons].map(csvCell).join(";"));
  }
  return "﻿" + lines.join("\n");
}

export async function lotMetricsPriority(ctx: Ctx, f: StockFilters = {}) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const and = (lotWhere(ctx, f).AND as Prisma.LotMetricWhereInput[]).concat([{ priorityGroup: { not: null } }]);
  return prisma.lotMetric.findMany({ where: { AND: and }, orderBy: [{ priorityGroup: "asc" }, { capitalCents: { sort: "desc", nulls: "last" } }], take: 50 });
}

/** Itens com reposição sugerida (prioridade 6, nível de produto). */
export async function replenishmentQueue(ctx: Ctx) {
  assertCan(ctx, "inventory:read");
  await ensureMetricsFresh(ctx.orgId);
  return prisma.productMetric.findMany({ where: { organizationId: ctx.orgId, warehouseKey: "ALL", flags: { contains: "|REPOSICAO|" } }, orderBy: { coverageDays: "asc" }, take: 30 });
}

/** Detalhe explicável por SKU: métricas, lotes, compras/parcelas/pagamentos, vendas com alocações e movimentações. */
export async function skuDetail(ctx: Ctx, productId: string) {
  assertCan(ctx, "inventory:read");
  const product = await prisma.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
  if (!product) throw notFound("Produto");
  const costs = ctx.role === "ADMIN" || ctx.role === "GESTOR";
  await ensureMetricsFresh(ctx.orgId);
  const [metrics, lotMetrics, lots, movements, warehouses, settings, ref] = await Promise.all([
    prisma.productMetric.findMany({ where: { organizationId: ctx.orgId, productId } }),
    costs ? prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, productId }, orderBy: { receivedAt: { sort: "asc", nulls: "first" } } }) : [],
    prisma.inventoryLot.findMany({ where: { organizationId: ctx.orgId, productId }, orderBy: { receivedAt: { sort: "asc", nulls: "first" } } }),
    prisma.inventoryMovement.findMany({ where: { organizationId: ctx.orgId, productId }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.warehouse.findMany({ where: { organizationId: ctx.orgId } }),
    getSettings(ctx.orgId),
    getReferenceDate(ctx.orgId),
  ]);
  const itemIds = [...new Set(lots.map((l) => l.purchaseItemId).filter(Boolean))] as string[];
  const purchases = costs
    ? await prisma.purchase.findMany({ where: { items: { some: { id: { in: itemIds } } } }, include: { supplier: true, items: true, installments: { include: { payments: { orderBy: { paidAt: "asc" } } }, orderBy: { number: "asc" } } } })
    : [];
  const sales = await prisma.orderItem.findMany({
    where: { productId, order: { organizationId: ctx.orgId, status: { in: ["CONFIRMED", "CANCELLED"] } } },
    include: { order: { include: { customer: { select: { name: true } }, receipts: { select: { amountCents: true } } } }, allocations: true },
    orderBy: { order: { confirmedAt: "desc" } },
    take: 100,
  });
  return {
    product,
    metrics,
    lotMetrics,
    lots: lots.map((l) => ({ ...l, unitCostCents: costs ? l.unitCostCents : null })),
    movements,
    warehouses,
    purchases,
    sales: sales.map((s) => ({ ...s, allocations: s.allocations.map((a) => ({ ...a, unitCostCents: costs ? a.unitCostCents : null })) })),
    settings: settings.inventory,
    ref,
    costs,
  };
}

export async function stockFilterOptions(ctx: Ctx) {
  const [warehouses, suppliers, categories] = await Promise.all([
    prisma.warehouse.findMany({ where: { organizationId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.supplier.findMany({ where: { organizationId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.product.groupBy({ by: ["category"], where: { organizationId: ctx.orgId }, orderBy: { category: "asc" } }),
  ]);
  return { warehouses, suppliers, categories: categories.map((c) => c.category) };
}

export async function listInstallments(ctx: Ctx, f: { supplierId?: string; status?: string } = {}) {
  assertCan(ctx, "inventory:costs");
  const ref = await getReferenceDate(ctx.orgId);
  const rows = await prisma.supplierInstallment.findMany({
    where: { organizationId: ctx.orgId, ...(f.supplierId ? { purchase: { supplierId: f.supplierId } } : {}) },
    include: { payments: { orderBy: { paidAt: "asc" } }, purchase: { include: { supplier: true } } },
    orderBy: { dueDate: "asc" },
  });
  const out = rows.map((i) => {
    const paid = i.payments.reduce((a, p) => a + p.amountCents, 0);
    const open = i.amountCents - paid;
    const due = i.dueDate.toISOString().slice(0, 10);
    const status = open <= 0 ? "PAGO" : due < ref ? "VENCIDO" : paid > 0 ? "PARCIAL" : "A_VENCER";
    return { ...i, paidCents: paid, openCents: Math.max(0, open), status };
  });
  return f.status ? out.filter((r) => r.status === f.status) : out;
}

/** Lotes (aba Compras e lotes): saldo por lote de recebimento, com origem e compra. */
export async function listLots(ctx: Ctx, f: { q?: string; warehouseId?: string; sourceType?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "inventory:costs");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, f.pageSize ?? 15);
  const where: Prisma.InventoryLotWhereInput = { organizationId: ctx.orgId };
  if (f.warehouseId) where.warehouseId = f.warehouseId;
  if (f.sourceType) where.sourceType = f.sourceType;
  if (f.q) where.OR = [{ product: { sku: { contains: f.q.toUpperCase(), mode: "insensitive" } } }, { product: { name: { contains: f.q, mode: "insensitive" } } }, { purchaseItem: { purchase: { reference: { contains: f.q, mode: "insensitive" } } } }];
  const [total, items, warehouses] = await Promise.all([
    prisma.inventoryLot.count({ where }),
    prisma.inventoryLot.findMany({
      where,
      include: { product: { select: { sku: true, name: true } }, purchaseItem: { select: { purchase: { select: { id: true, reference: true } } } } },
      orderBy: [{ receivedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.warehouse.findMany({ where: { organizationId: ctx.orgId }, select: { id: true, name: true } }),
  ]);
  const wName = new Map(warehouses.map((w) => [w.id, w.name]));
  return { total, page, pageSize, items: items.map((l) => ({ ...l, warehouseName: wName.get(l.warehouseId) ?? "—", purchase: l.purchaseItem?.purchase ?? null })) };
}

/** Lotes em estoque com parcelas em aberto (prazo × giro e risco de caixa). */
export async function listDueLots(ctx: Ctx, f: StockFilters = {}) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const and = (lotWhere(ctx, { ...f, flag: undefined, onlyStagnant: false, minAge: undefined, dueBefore: undefined }).AND as Prisma.LotMetricWhereInput[]).concat([{ outstandingCents: { gt: 0 } }]);
  return prisma.lotMetric.findMany({ where: { AND: and }, orderBy: [{ nextDueDate: { sort: "asc", nulls: "last" } }], take: 200 });
}

/** Complementos da visão geral: ranking por valor parado (SKU), histórico incompleto e alertas de qualidade. */
export async function overviewExtras(ctx: Ctx, f: { warehouseId?: string; category?: string; supplierId?: string }) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const pw: Prisma.ProductMetricWhereInput = { organizationId: ctx.orgId, warehouseKey: f.warehouseId || "ALL", ...(f.category ? { category: f.category } : {}) };
  if (f.supplierId) {
    const ids = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, supplierId: f.supplierId }, select: { productId: true }, distinct: ["productId"] });
    pw.productId = { in: ids.map((i) => i.productId) };
  }
  const lw: Prisma.LotMetricWhereInput = { organizationId: ctx.orgId, ...(f.warehouseId ? { warehouseId: f.warehouseId } : {}), ...(f.category ? { category: f.category } : {}), ...(f.supplierId ? { supplierId: f.supplierId } : {}) };
  const [ranking, incomplete, quality, lotsCount] = await Promise.all([
    prisma.productMetric.findMany({ where: { ...pw, stagnantCapitalCents: { gt: 0 } }, orderBy: { stagnantCapitalCents: "desc" }, take: 8 }),
    prisma.productMetric.count({ where: { ...pw, historyComplete: false } }),
    prisma.lotMetric.findMany({ where: { ...lw, flags: { contains: "|DADOS_FALTANTES|" } }, orderBy: { quantityRemaining: "desc" }, take: 20, select: { lotId: true, productId: true, sku: true, warehouseName: true, missingFields: true } }),
    prisma.lotMetric.count({ where: lw }),
  ]);
  return { ranking, incomplete, quality, lotsCount };
}

/** Contadores das abas (consultas agregadas, sem carregar o catálogo). */
export async function inventoryTabCounts(ctx: Ctx, costs: boolean) {
  const low = await prisma.$queryRaw<{ n: bigint | number }[]>`SELECT COUNT(*) AS n FROM "Product" WHERE "organizationId" = ${ctx.orgId} AND active = true AND "tracksStock" = true AND quantity <= "minQuantity"`;
  if (!costs) return { lowStock: Number(low[0]?.n ?? 0), queue: 0, overdue: 0 };
  await ensureMetricsFresh(ctx.orgId);
  const ref = await getReferenceDate(ctx.orgId);
  const [queue, inst] = await Promise.all([
    prisma.lotMetric.count({ where: { organizationId: ctx.orgId, priorityGroup: { not: null } } }),
    prisma.supplierInstallment.findMany({ where: { organizationId: ctx.orgId, dueDate: { lt: new Date(`${ref}T03:00:00Z`) } }, select: { amountCents: true, payments: { select: { amountCents: true } } } }),
  ]);
  const overdue = inst.filter((i) => i.amountCents - i.payments.reduce((a, p) => a + p.amountCents, 0) > 0).length;
  return { lowStock: Number(low[0]?.n ?? 0), queue, overdue };
}
