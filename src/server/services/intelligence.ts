/**
 * Serviço do Inventário Inteligente: carrega dados do banco em lotes, executa o motor determinístico
 * (src/lib/stock-engine.ts) e grava snapshots LotMetric/ProductMetric para consultas paginadas no banco.
 *
 * - Após mutações: recálculo por produto (recomputeProductsSafe).
 * - Ao ler: se a data de referência ou os parâmetros mudaram, recálculo completo (ensureMetricsFresh).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { addDays, dateKey, type DateKey } from "@/lib/dates";
import { computeStockMetrics, type EngineInput, type LotMetricRow, type ProductMetricRow } from "@/lib/stock-engine";
import { getOrg, writeMetricsState, type InventorySettings } from "./settings";
import { todayKey, isDateKey } from "@/lib/dates";

const CHUNK = 500;

function chunk<T>(xs: T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

export function paramsHash(s: InventorySettings) {
  return [s.salesWindowDays, s.stagnantAgeDays, s.noSaleDays, s.excessCoverageDays, s.highValueLotCents, s.dueSoonDays].join("|");
}

async function refAndSettings(orgId: string) {
  const org = await getOrg(orgId);
  const ref: DateKey = org.parsed.referenceDate && isDateKey(org.parsed.referenceDate) ? org.parsed.referenceDate : todayKey(org.timezone);
  return { org, ref, settings: org.parsed.inventory, tz: org.timezone };
}

/** Monta a entrada do motor para um conjunto de produtos (consultas agregadas por lote, sem N+1). */
export async function loadEngineInput(orgId: string, productIds: string[] | null, ref: DateKey, settings: InventorySettings, tz: string): Promise<EngineInput> {
  const products = [];
  const lots = [];
  if (productIds === null) {
    // recálculo completo: consultas por organização (sem listas IN gigantes)
    products.push(
      ...(await prisma.product.findMany({
        where: { organizationId: orgId, tracksStock: true },
        select: { id: true, sku: true, name: true, category: true, active: true, tracksStock: true, minQuantity: true, priceCents: true },
      })),
    );
    lots.push(...(await prisma.inventoryLot.findMany({ where: { organizationId: orgId } })));
  }
  for (const ids of productIds === null ? [] : chunk(productIds)) {
    products.push(
      ...(await prisma.product.findMany({
        where: { organizationId: orgId, id: { in: ids } },
        select: { id: true, sku: true, name: true, category: true, active: true, tracksStock: true, minQuantity: true, priceCents: true },
      })),
    );
    lots.push(...(await prisma.inventoryLot.findMany({ where: { organizationId: orgId, productId: { in: ids } } })));
  }
  const lotIds = lots.map((l) => l.id);
  const purchaseItemIds = [...new Set(lots.map((l) => l.purchaseItemId).filter(Boolean))] as string[];

  const full = productIds === null;
  const purchaseItems = [];
  if (!full) for (const ids of chunk(purchaseItemIds)) purchaseItems.push(...(await prisma.purchaseItem.findMany({ where: { id: { in: ids } }, select: { id: true, purchaseId: true } })));
  const purchaseIds = [...new Set(purchaseItems.map((p) => p.purchaseId))];
  const purchases = [];
  const purchaseInclude = { supplier: { select: { id: true, name: true } }, items: true, installments: { include: { payments: true } } } as const;
  if (full) purchases.push(...(await prisma.purchase.findMany({ where: { organizationId: orgId }, include: purchaseInclude })));
  else for (const ids of chunk(purchaseIds)) purchases.push(...(await prisma.purchase.findMany({ where: { id: { in: ids } }, include: purchaseInclude })));
  const purchaseByItem = new Map<string, (typeof purchases)[number]>();
  for (const p of purchases) for (const it of p.items) purchaseByItem.set(it.id, p);

  const allocations = [];
  if (full) allocations.push(...(await prisma.saleLotAllocation.findMany({ where: { organizationId: orgId }, include: { orderItem: { select: { orderId: true } } } })));
  else for (const ids of chunk(lotIds)) allocations.push(...(await prisma.saleLotAllocation.findMany({ where: { lotId: { in: ids } }, include: { orderItem: { select: { orderId: true } } } })));
  const orderIds = [...new Set(allocations.map((a) => a.orderItem.orderId))];
  const orders = new Map<string, { netTotalCents: number; receivedCents: number; tracking: "TRACKED" | "UNKNOWN" }>();
  const refEnd = new Date(Date.parse(`${addDays(ref, 1)}T03:00:00Z`)); // fim do dia de referência (UTC−3)
  for (const ids of full ? [null] : chunk(orderIds)) {
    const idf = ids ? { id: { in: ids } } : { organizationId: orgId, status: { not: "DRAFT" } };
    const of = ids ? { orderId: { in: ids } } : { organizationId: orgId };
    const os = await prisma.order.findMany({ where: idf, select: { id: true, totalCents: true, receiptTracking: true } });
    const rec = await prisma.customerReceipt.groupBy({ by: ["orderId"], where: { ...of, receivedAt: { lt: refEnd } }, _sum: { amountCents: true } });
    const ret = await prisma.returnRecord.groupBy({ by: ["orderId"], where: of, _sum: { revenueCents: true } });
    const recMap = new Map(rec.map((r) => [r.orderId, r._sum.amountCents ?? 0]));
    const retMap = new Map(ret.map((r) => [r.orderId, r._sum.revenueCents ?? 0]));
    for (const o of os) orders.set(o.id, { netTotalCents: o.totalCents - (retMap.get(o.id) ?? 0), receivedCents: recMap.get(o.id) ?? 0, tracking: o.receiptTracking === "UNKNOWN" ? "UNKNOWN" : "TRACKED" });
  }

  const windowStart = addDays(ref, -settings.salesWindowDays);
  const movements = [];
  const since = new Date(Date.parse(`${windowStart}T03:00:00Z`));
  if (full) movements.push(...(await prisma.inventoryMovement.findMany({ where: { organizationId: orgId, lotId: { not: null }, createdAt: { gte: since } }, select: { lotId: true, createdAt: true, quantityDelta: true } })));
  else for (const ids of chunk(lotIds)) movements.push(...(await prisma.inventoryMovement.findMany({ where: { lotId: { in: ids }, createdAt: { gte: since } }, select: { lotId: true, createdAt: true, quantityDelta: true } })));

  const warehouses = await prisma.warehouse.findMany({ where: { organizationId: orgId }, select: { id: true, name: true } });
  const wName = new Map(warehouses.map((w) => [w.id, w.name]));

  return {
    ref,
    settings,
    products,
    lots: lots.map((l) => {
      const p = l.purchaseItemId ? purchaseByItem.get(l.purchaseItemId) : undefined;
      return {
        id: l.id,
        productId: l.productId,
        warehouseId: l.warehouseId,
        warehouseName: wName.get(l.warehouseId) ?? "—",
        receivedAt: l.receivedAt ? dateKey(l.receivedAt, tz) : null,
        createdAt: dateKey(l.createdAt, tz),
        quantityReceived: l.quantityReceived,
        quantityRemaining: l.quantityRemaining,
        quantityTransferredOut: l.quantityTransferredOut,
        unitCostCents: l.unitCostCents,
        sourceType: l.sourceType,
        purchaseId: p?.id ?? null,
        purchaseItemId: l.purchaseItemId,
        supplierId: p?.supplier.id ?? null,
        supplierName: p?.supplier.name ?? null,
      };
    }),
    purchases: purchases.map((p) => ({
      id: p.id,
      items: p.items.map((i) => ({ id: i.id, quantity: i.quantity, unitCostCents: i.unitCostCents })),
      installments: p.installments.map((i) => ({
        id: i.id,
        purchaseItemId: i.purchaseItemId,
        dueDate: dateKey(i.dueDate, tz),
        amountCents: i.amountCents,
        payments: i.payments.map((x) => ({ paidAt: dateKey(x.paidAt, tz), amountCents: x.amountCents })),
      })),
    })),
    allocations: allocations.map((a) => ({
      lotId: a.lotId,
      orderId: a.orderItem.orderId,
      quantity: a.quantity,
      returnedQuantity: a.returnedQuantity,
      netRevenueCents: a.netRevenueCents,
      returnedRevenueCents: a.returnedRevenueCents,
      unitCostCents: a.unitCostCents,
      soldAt: dateKey(a.soldAt, tz),
      reversed: !!a.reversedAt,
    })),
    orders,
    movements: movements.filter((m) => m.lotId).map((m) => ({ lotId: m.lotId!, date: dateKey(m.createdAt, tz), delta: m.quantityDelta })),
  };
}

const keyToDateOrNull = (k: DateKey | null) => (k ? new Date(`${k}T15:00:00Z`) : null);

function lotRowData(orgId: string, r: LotMetricRow): Prisma.LotMetricCreateManyInput {
  return {
    organizationId: orgId,
    lotId: r.lotId,
    productId: r.productId,
    sku: r.sku,
    productName: r.productName,
    category: r.category,
    warehouseId: r.warehouseId,
    warehouseName: r.warehouseName,
    supplierId: r.supplierId,
    supplierName: r.supplierName,
    purchaseId: r.purchaseId,
    sourceType: r.sourceType,
    receivedAt: keyToDateOrNull(r.receivedAt),
    ageDays: r.ageDays,
    quantityRemaining: r.quantityRemaining,
    quantityReceived: r.quantityReceived,
    unitCostCents: r.unitCostCents,
    capitalCents: r.capitalCents,
    originalCostCents: r.originalCostCents,
    paidFractionBp: r.paidFractionBp,
    paidCapitalCents: r.paidCapitalCents,
    supplierStatus: r.supplierStatus,
    outstandingCents: r.outstandingCents,
    overdueCents: r.overdueCents,
    nextDueDate: keyToDateOrNull(r.nextDueDate),
    soldQuantity: r.soldQuantity,
    commercialCents: r.commercialCents,
    commercialBp: r.commercialBp,
    financialCents: r.financialCents,
    financialBp: r.financialBp,
    financialStatus: r.financialStatus,
    depletionDays: r.depletionDays,
    depletionDate: keyToDateOrNull(r.depletionDate),
    dueRisk: r.dueRisk,
    cashRisk: r.cashRisk,
    flags: `|${r.flags.join("|")}|`,
    priorityGroup: r.priorityGroup,
    priorityReason: r.priorityReason ? `${r.priorityReason}${r.cashRiskNote ? `\n${r.cashRiskNote}` : ""}` : r.cashRiskNote || null,
    missingFields: r.missingFields.join(", "),
  };
}

function productRowData(orgId: string, r: ProductMetricRow): Prisma.ProductMetricCreateManyInput {
  return {
    organizationId: orgId,
    productId: r.productId,
    warehouseKey: r.warehouseKey,
    sku: r.sku,
    productName: r.productName,
    category: r.category,
    supplierNames: r.supplierNames,
    active: r.active,
    balance: r.balance,
    capitalCents: r.capitalCents,
    unknownCostUnits: r.unknownCostUnits,
    lotsCount: r.lotsCount,
    oldestAgeDays: r.oldestAgeDays,
    avgAgeDays: r.avgAgeDays,
    unknownAgeUnits: r.unknownAgeUnits,
    lastSaleAt: keyToDateOrNull(r.lastSaleAt),
    daysWithoutSale: r.daysWithoutSale,
    neverSold: r.neverSold,
    unitsSoldWindow: r.unitsSoldWindow,
    velocity: r.velocity,
    coverageDays: r.coverageDays,
    depletionDate: keyToDateOrNull(r.depletionDate),
    turnover: r.turnover,
    cogsWindowCents: r.cogsWindowCents,
    historyComplete: r.historyComplete,
    nextDueDate: keyToDateOrNull(r.nextDueDate),
    supplierStatus: r.supplierStatus,
    outstandingCents: r.outstandingCents,
    paidCapitalCents: r.paidCapitalCents,
    commercialBp: r.commercialBp,
    financialStatus: r.financialStatus,
    stagnantCapitalCents: r.stagnantCapitalCents,
    riskLevel: r.riskLevel,
    riskReasons: r.riskReasons,
    flags: `|${r.flags.join("|")}|`,
    priorityGroup: r.priorityGroup,
  };
}

/** Inserção em lote (PostgreSQL aceita milhares de linhas por instrução; blocos de 1000 limitam a memória). */
async function bulkInsert(tx: Prisma.TransactionClient, table: "LotMetric" | "ProductMetric", rows: Record<string, unknown>[]) {
  for (const c of chunk(rows, 1000)) {
    if (table === "LotMetric") await tx.lotMetric.createMany({ data: c as Prisma.LotMetricCreateManyInput[] });
    else await tx.productMetric.createMany({ data: c as Prisma.ProductMetricCreateManyInput[] });
  }
}

let idSeq = 0;
const newId = () => `m${Date.now().toString(36)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Recálculo completo: carrega por organização, calcula em memória e regrava os snapshots numa transação. */
export async function recomputeAll(orgId: string) {
  const { ref, settings, tz } = await refAndSettings(orgId);
  const input = await loadEngineInput(orgId, null, ref, settings, tz);
  const { lots, products } = computeStockMetrics(input);
  await prisma.$transaction(
    async (tx) => {
      await tx.lotMetric.deleteMany({ where: { organizationId: orgId } });
      await tx.productMetric.deleteMany({ where: { organizationId: orgId } });
      const now = new Date();
      await bulkInsert(tx, "LotMetric", lots.map((r) => ({ id: newId(), computedAt: now, ...lotRowData(orgId, r) })));
      await bulkInsert(tx, "ProductMetric", products.map((r) => ({ id: newId(), computedAt: now, ...productRowData(orgId, r) })));
    },
    { timeout: 600_000, maxWait: 60_000 },
  );
  return { lots: lots.length, products: products.length };
}

export async function recomputeProducts(orgId: string, productIds: string[]) {
  if (!productIds.length) return { lots: 0, products: 0 };
  const { ref, settings, tz } = await refAndSettings(orgId);
  let nLots = 0;
  let nProducts = 0;
  // processa em blocos para limitar memória em catálogos grandes
  for (const ids of chunk([...new Set(productIds)], 2000)) {
    const input = await loadEngineInput(orgId, ids, ref, settings, tz);
    const { lots, products } = computeStockMetrics(input);
    await prisma.$transaction(async (tx) => {
      for (const c of chunk(ids)) {
        await tx.lotMetric.deleteMany({ where: { organizationId: orgId, productId: { in: c } } });
        await tx.productMetric.deleteMany({ where: { organizationId: orgId, productId: { in: c } } });
      }
      for (const c of chunk(lots)) await tx.lotMetric.createMany({ data: c.map((r) => lotRowData(orgId, r)) });
      for (const c of chunk(products)) await tx.productMetric.createMany({ data: c.map((r) => productRowData(orgId, r)) });
    });
    nLots += lots.length;
    nProducts += products.length;
  }
  return { lots: nLots, products: nProducts };
}

/** Variante que nunca interrompe a operação de negócio já confirmada; falhas são registradas no log. */
export async function recomputeProductsSafe(orgId: string, productIds: string[]) {
  try {
    await ensureMetricsFresh(orgId);
    await recomputeProducts(orgId, productIds);
  } catch (e) {
    console.error("[inteligencia] falha ao recalcular produtos", e);
  }
  // Todo caminho que muda estoque passa por aqui: avisa a loja virtual conectada (nunca lança erro).
  const { queueStorePushSafe } = await import("../stores/engine");
  await queueStorePushSafe(orgId, productIds);
  // estoque inteligente: aviso na hora só para o urgente, uma vez por produto (nunca lança erro)
  const { checkUrgentSafe } = await import("./smart-stock");
  await checkUrgentSafe(orgId, productIds);
}

const running = new Map<string, Promise<unknown>>();
const ASYNC_THRESHOLD = 5_000; // acima disso, o recálculo diário roda em segundo plano

/**
 * Recalcula todos os produtos quando a data de referência ou os parâmetros mudaram.
 * Catálogos pequenos: síncrono. Catálogos grandes com snapshot existente: dispara em segundo plano e
 * retorna imediatamente (a interface informa "recalculando"); `force` sempre aguarda.
 */
export async function ensureMetricsFresh(orgId: string, force = false): Promise<{ recomputed: boolean; ref: DateKey; recomputing?: boolean; ms?: number; products?: number; lots?: number }> {
  const { org, ref, settings } = await refAndSettings(orgId);
  const hash = paramsHash(settings);
  const m = org.parsed.metrics;
  if (!force && m.refKey === ref && m.paramsHash === hash) return { recomputed: false, ref };
  const inflight = running.get(orgId);
  if (inflight) {
    if (force) await inflight;
    else return { recomputed: false, ref, recomputing: true };
  }
  const job = (async () => {
    const started = Date.now();
    const r = await recomputeAll(orgId);
    await writeMetricsState(orgId, { refKey: ref, paramsHash: hash, computedAt: new Date().toISOString() });
    return { recomputed: true, ref, ms: Date.now() - started, products: r.products, lots: r.lots };
  })().finally(() => running.delete(orgId));
  running.set(orgId, job);
  if (!force && m.computedAt) {
    const count = await prisma.product.count({ where: { organizationId: orgId, tracksStock: true } });
    if (count > ASYNC_THRESHOLD) {
      job.catch((e) => console.error("[inteligencia] recálculo em segundo plano falhou", e));
      return { recomputed: false, ref, recomputing: true };
    }
  }
  return job;
}

export function isRecomputing(orgId: string) {
  return running.has(orgId);
}
