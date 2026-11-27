/** Leituras derivadas do estado do mockup: motor de estoque, KPIs do dashboard e séries para gráficos. */
import { computeStockMetrics, computeInventoryCards, agingBuckets, type EngineInput, type InstallmentOpen } from "@/lib/stock-engine";
import { addDays, daysBetween, dateKey, type DateKey } from "@/lib/dates";
import type { MockState } from "./types";
import { orderNetTotal, today } from "./logic";

const cache = new WeakMap<MockState, ReturnType<typeof computeInventory>>();

export function inventory(s: MockState) {
  let v = cache.get(s);
  if (!v) cache.set(s, (v = computeInventory(s)));
  return v;
}

function computeInventory(s: MockState) {
  const ref = today(s);
  const wName = new Map(s.warehouses.map((w) => [w.id, w.name]));
  const supplierOfPurchase = new Map(s.purchases.map((p) => [p.id, s.suppliers.find((x) => x.id === p.supplierId)]));
  const tz = s.org.timezone;
  const input: EngineInput = {
    ref,
    settings: { ...s.settings.inventory },
    products: s.products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, category: p.category, active: p.active, tracksStock: p.tracksStock, minQuantity: p.minQuantity, priceCents: p.priceCents })),
    lots: s.lots.map((l) => {
      const sup = l.purchaseId ? supplierOfPurchase.get(l.purchaseId) : undefined;
      return { ...l, warehouseName: wName.get(l.warehouseId) ?? "—", supplierId: sup?.id ?? null, supplierName: sup?.name ?? null };
    }),
    purchases: s.purchases.filter((p) => p.receivedAt).map((p) => ({ id: p.id, items: p.items, installments: p.installments })),
    allocations: s.orders.flatMap((o) =>
      o.status === "DRAFT"
        ? []
        : o.items.flatMap((it) =>
            it.allocations.map((a) => ({
              lotId: a.lotId,
              orderId: o.id,
              quantity: a.quantity,
              returnedQuantity: a.returnedQuantity,
              netRevenueCents: a.netRevenueCents,
              returnedRevenueCents: a.returnedRevenueCents,
              unitCostCents: a.unitCostCents,
              soldAt: dateKey(new Date(o.confirmedAt!), tz),
              reversed: a.reversed,
            })),
          ),
    ),
    orders: new Map(
      s.orders.map((o) => [
        o.id,
        { netTotalCents: orderNetTotal(o), receivedCents: o.receipts.filter((r) => r.at <= ref).reduce((a, r) => a + r.amountCents, 0), tracking: o.receiptTracking },
      ]),
    ),
    movements: s.movements.filter((m) => m.lotId).map((m) => ({ lotId: m.lotId!, date: dateKey(new Date(m.at), tz), delta: m.quantityDelta })),
  };
  const res = computeStockMetrics(input);
  const installments: InstallmentOpen[] = s.purchases.flatMap((p) =>
    p.installments.map((i) => ({
      id: i.id,
      purchaseId: p.id,
      supplierName: s.suppliers.find((x) => x.id === p.supplierId)?.name ?? "—",
      dueDate: i.dueDate,
      amountCents: i.amountCents,
      paidCents: i.payments.filter((x) => x.paidAt <= ref).reduce((a, x) => a + x.amountCents, 0),
      reference: p.reference,
    })),
  );
  const cards = computeInventoryCards(res.lots, installments, res.products, ref);
  return { ref, ...res, installments, cards, aging: agingBuckets(res.lots) };
}

export type Period = { from: DateKey; to: DateKey };
export function periodFromPreset(s: MockState, preset: string): Period {
  const to = today(s);
  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : preset === "hoje" ? 1 : 30;
  return { from: addDays(to, -days + 1), to };
}

/** KPIs comerciais e de atendimento a partir dos registros (nunca números fixos). */
export function dashboard(s: MockState, period: Period, channel: string | null) {
  const tz = s.org.timezone;
  const inP = (iso: string | null) => {
    if (!iso) return false;
    const k = dateKey(new Date(iso), tz);
    return k >= period.from && k <= period.to;
  };
  const confirmed = s.orders.filter((o) => o.status === "CONFIRMED" && inP(o.confirmedAt) && (!channel || o.channel === channel));
  const revenue = confirmed.reduce((a, o) => a + orderNetTotal(o), 0);
  const convs = s.conversations.filter((c) => inP(c.createdAt));
  const resolved = s.conversations.filter((c) => c.status === "RESOLVED" && inP(c.updatedAt));
  const aiOnly = resolved.filter((c) => c.resolutionMode === "AI_ONLY").length;
  const activeCustomers = new Set<string>();
  for (const o of confirmed) if (o.customerId) activeCustomers.add(o.customerId);
  for (const c of convs) if (c.customerId) activeCustomers.add(c.customerId);
  const lowStock = s.products.filter((p) => p.active && p.tracksStock && p.quantity <= p.minQuantity).length;
  const days = daysBetween(period.from, period.to) + 1;
  const series = Array.from({ length: days }, (_, i) => {
    const d = addDays(period.from, i);
    const dayOrders = confirmed.filter((o) => dateKey(new Date(o.confirmedAt!), tz) === d);
    return {
      date: d,
      label: `${d.slice(8, 10)}/${d.slice(5, 7)}`,
      vendas: dayOrders.length,
      valor: dayOrders.reduce((a, o) => a + orderNetTotal(o), 0) / 100,
      atendimentos: s.conversations.filter((c) => dateKey(new Date(c.createdAt), tz) === d).length,
    };
  });
  const byChannel = new Map<string, { count: number; cents: number }>();
  for (const o of confirmed) {
    const v = byChannel.get(o.channel) ?? { count: 0, cents: 0 };
    v.count++;
    v.cents += orderNetTotal(o);
    byChannel.set(o.channel, v);
  }
  const topProducts = new Map<string, { sku: string; name: string; qty: number; cents: number }>();
  for (const o of confirmed)
    for (const it of o.items) {
      const v = topProducts.get(it.productId) ?? { sku: it.sku, name: it.name, qty: 0, cents: 0 };
      v.qty += it.quantity - it.returnedQuantity;
      v.cents += it.totalCents;
      topProducts.set(it.productId, v);
    }
  return {
    ordersCount: confirmed.length,
    revenue,
    avgTicket: confirmed.length ? Math.round(revenue / confirmed.length) : null,
    conversations: convs.length,
    resolvedCount: resolved.length,
    aiOnly,
    autoResolutionRate: resolved.length ? aiOnly / resolved.length : null,
    waitingHuman: s.conversations.filter((c) => c.status === "WAITING_HUMAN").length,
    activeCustomers: activeCustomers.size,
    lowStock,
    series,
    byChannel: [...byChannel.entries()].map(([k, v]) => ({ channel: k, ...v })).sort((a, b) => b.cents - a.cents),
    topProducts: [...topProducts.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
    emailsByState: s.emails.reduce<Record<string, number>>((acc, e) => ((acc[e.state] = (acc[e.state] ?? 0) + 1), acc), {}),
  };
}
