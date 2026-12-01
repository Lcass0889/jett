/**
 * Estoque inteligente no sistema real: carrega vendas, compras, saldos e anotações do banco, roda o motor puro
 * (src/lib/smart-stock.ts) e executa as ações do lojista.
 *
 * Avisos:
 * - Na hora (sino de notificações), só o urgente: acabou algo que vende, ou vai faltar mesmo comprando hoje.
 *   Uma vez por produto em cada episódio; volta a avisar só depois de resolvido. Chamado depois de toda
 *   mudança de estoque (recomputeProductsSafe) e uma vez por dia pelo agendador.
 * - Nos primeiros 14 dias (modo aprendizado), nada sai na hora: tudo fica na aba "Avisos de estoque".
 * - Empacados: um resumo por semana (segunda-feira).
 *
 * O Jett nunca fala com fornecedor: "Já comprei" é uma anotação só do lojista, dentro do Jett.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { can } from "../auth/permissions";
import { audit, notify } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { getOrg, parseSettings } from "./settings";
import { ensureMetricsFresh } from "./intelligence";
import { adjustStock } from "./inventory";
import { createAndConfirmOrder } from "./sales";
import { addDays, dateKey, daysBetween, isDateKey, todayKey, type DateKey } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import {
  FEEDBACK_INFO,
  LEARNING_DAYS,
  OUT_KINDS,
  abcFromRevenue,
  brShort,
  computeSmartRows,
  median,
  smartGroups,
  type FeedbackReason,
  type OutKind,
  type SmartInput,
  type SmartMetric,
  type SmartRow,
  type SmartSettings,
  type SmartWatch,
} from "@/lib/smart-stock";

const DAY_MS = 86_400_000;

async function context(orgId: string) {
  const org = await getOrg(orgId);
  const tz = org.timezone;
  const ref: DateKey = org.parsed.referenceDate && isDateKey(org.parsed.referenceDate) ? org.parsed.referenceDate : todayKey(tz);
  let smart = org.parsed.smartStock;
  // primeira vez: começa o modo aprendizado (14 dias sem aviso na hora)
  if (!smart.startedOn) {
    smart = { ...smart, startedOn: ref };
    await writeSmartSettings(orgId, smart);
  }
  return { org, tz, ref, inv: org.parsed.inventory, smart };
}

/** Grava o bloco do estoque inteligente sem mexer no resto das configurações. */
async function writeSmartSettings(orgId: string, next: SmartSettings & { startedOn: string | null }) {
  const row = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { settings: true } });
  const current = parseSettings(row.settings);
  await prisma.organization.update({ where: { id: orgId }, data: { settings: JSON.stringify({ ...current, smartStock: next }) } });
}

export function learningUntil(startedOn: string | null, ref: DateKey): DateKey | null {
  if (!startedOn || !isDateKey(startedOn)) return null;
  const until = addDays(startedOn, LEARNING_DAYS);
  return until > ref ? until : null;
}

/** Carrega tudo o que o motor precisa (ids = null: todos os produtos com controle de estoque). */
async function loadInput(orgId: string, ids: string[] | null) {
  const c = await context(orgId);
  const { tz, ref, inv } = c;
  await ensureMetricsFresh(orgId);
  const productWhere: Prisma.ProductWhereInput = { organizationId: orgId, active: true, tracksStock: true, ...(ids ? { id: { in: ids } } : {}) };
  const products = await prisma.product.findMany({ where: productWhere, select: { id: true, sku: true, name: true, variant: true, category: true, priceCents: true, quantity: true, minQuantity: true }, orderBy: { name: "asc" } });
  const pids = products.map((p) => p.id);
  const refEnd = new Date(Date.parse(`${addDays(ref, 1)}T00:00:00Z`) + 3 * 3_600_000);
  const since = new Date(refEnd.getTime() - 400 * DAY_MS);
  const since90 = new Date(refEnd.getTime() - 90 * DAY_MS);
  const idFilter = ids ? Prisma.sql`AND oi."productId" IN (${Prisma.join(pids.length ? pids : [""])})` : Prisma.empty;

  const [metrics, days, revenue, outs, receipts, buys, purchases, watches] = await Promise.all([
    prisma.productMetric.findMany({ where: { organizationId: orgId, warehouseKey: "ALL", ...(ids ? { productId: { in: pids } } : {}) } }),
    prisma.$queryRaw<{ pid: string; d: string }[]>`
      SELECT oi."productId" AS pid, to_char((o."confirmedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o."organizationId" = ${orgId} AND o.status = 'CONFIRMED' AND o."confirmedAt" >= ${since} AND o."confirmedAt" < ${refEnd} ${idFilter}
      GROUP BY 1, 2`,
    // curva ABC: receita de 90 dias de toda a loja (a classe depende dos outros produtos)
    prisma.$queryRaw<{ pid: string; rev: bigint | number }[]>`
      SELECT oi."productId" AS pid, SUM(oi."totalCents") AS rev
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o."organizationId" = ${orgId} AND o.status = 'CONFIRMED' AND o."confirmedAt" >= ${since90} AND o."confirmedAt" < ${refEnd}
      GROUP BY 1`,
    prisma.inventoryMovement.groupBy({ by: ["productId"], where: { organizationId: orgId, quantityDelta: { lt: 0 }, productId: { in: products.filter((p) => p.quantity <= 0).map((p) => p.id) } }, _max: { createdAt: true } }),
    prisma.inventoryMovement.groupBy({ by: ["productId"], where: { organizationId: orgId, type: "PURCHASE_RECEIPT", productId: { in: pids } }, _max: { createdAt: true } }),
    prisma.purchaseItem.findMany({ where: { productId: { in: pids }, purchase: { organizationId: orgId, status: { not: "CANCELLED" } } }, select: { productId: true, unitCostCents: true, purchase: { select: { supplierId: true, orderedAt: true } } } }),
    prisma.purchase.findMany({ where: { organizationId: orgId, status: "RECEIVED", receivedAt: { not: null } }, select: { supplierId: true, orderedAt: true, receivedAt: true }, orderBy: { orderedAt: "desc" }, take: 2000 }),
    prisma.stockWatch.findMany({ where: { organizationId: orgId, productId: { in: pids } } }),
  ]);

  const saleDays = new Map<string, string[]>();
  for (const r of days) {
    if (r.d > ref) continue;
    const list = saleDays.get(r.pid) ?? [];
    list.push(r.d);
    saleDays.set(r.pid, list);
  }
  for (const l of saleDays.values()) l.sort();

  const lastBuy = new Map<string, { supplierId: string; unitCostCents: number; at: number }>();
  for (const b of buys) {
    const at = b.purchase.orderedAt.getTime();
    const cur = lastBuy.get(b.productId);
    if (!cur || at > cur.at) lastBuy.set(b.productId, { supplierId: b.purchase.supplierId, unitCostCents: b.unitCostCents, at });
  }
  const bySupplier = new Map<string, number[]>();
  for (const p of purchases) {
    const d = Math.max(0, daysBetween(dateKey(p.orderedAt, tz), dateKey(p.receivedAt!, tz)));
    bySupplier.set(p.supplierId, [...(bySupplier.get(p.supplierId) ?? []), d]);
  }
  const leadTimes = new Map<string, number>();
  for (const [sid, xs] of bySupplier) leadTimes.set(sid, Math.max(1, median(xs)!));

  const input: SmartInput = {
    ref,
    windowDays: inv.salesWindowDays,
    noSaleDays: inv.noSaleDays,
    settings: c.smart,
    products,
    metrics: new Map(
      metrics.map((m): [string, SmartMetric] => [
        m.productId,
        { balance: m.balance, unitsSoldWindow: m.unitsSoldWindow, daysWithoutSale: m.daysWithoutSale, neverSold: m.neverSold, stagnantCapitalCents: m.stagnantCapitalCents, capitalCents: m.capitalCents, oldestAgeDays: m.oldestAgeDays, flags: m.flags },
      ]),
    ),
    saleDays,
    abc: abcFromRevenue(new Map(revenue.map((r) => [r.pid, Number(r.rev)]))),
    lastOutDay: new Map(outs.filter((o) => o._max.createdAt).map((o) => [o.productId, dateKey(o._max.createdAt!, tz)])),
    lastReceiptDay: new Map(receipts.filter((o) => o._max.createdAt).map((o) => [o.productId, dateKey(o._max.createdAt!, tz)])),
    lastBuy,
    leadTimes,
    watches: new Map(
      watches.map((w): [string, SmartWatch] => [
        w.productId,
        {
          countedOn: w.countedAt ? dateKey(w.countedAt, tz) : null,
          notifiedStatus: w.notifiedStatus,
          snoozedUntil: w.snoozedUntil,
          muted: w.muted,
          ordered: w.orderedQty && w.orderedEta && w.orderedAt ? { qty: w.orderedQty, eta: w.orderedEta, at: dateKey(w.orderedAt, tz), by: w.orderedBy ?? "Equipe" } : null,
        },
      ]),
    ),
  };
  return { ...c, rows: computeSmartRows(input) };
}

// ------------------------------------------------------------------ leitura (tela)

/** Dados da aba "Avisos de estoque". O custo só vai para quem pode ver custos. */
export async function smartStockPage(ctx: Ctx) {
  assertCan(ctx, "inventory:read");
  // promoção que passou da data volta ao preço original antes de mostrar a tela (o cron diário também faz)
  const { expirePromotions, promotionsByProduct } = await import("./stock-promotions");
  await expirePromotions(ctx.orgId).catch((e) => console.error("[promoção] verificação falhou", e));
  const { rows, ref, smart, inv, org } = await loadInput(ctx.orgId, null);
  const promos = await promotionsByProduct(ctx.orgId);
  const g = smartGroups(rows);
  const costs = ctx.actorType === "SYSTEM" || ["ADMIN", "GESTOR"].includes(ctx.role ?? "");
  const strip = (r: SmartRow): SmartRow => (costs ? r : { ...r, unitCostCents: null, stuckCents: 0, capitalCents: 0 });
  // clientes que compram da mesma categoria e aceitaram novidades (para a sugestão de oferta)
  const cats = [...new Set(g.stuck.map((r) => r.product.category))];
  const buyers: Record<string, number> = {};
  for (const cat of cats) {
    buyers[cat] = await prisma.customer.count({
      where: { organizationId: ctx.orgId, active: true, marketingAllowed: true, email: { not: null }, orders: { some: { status: "CONFIRMED", items: { some: { product: { category: cat } } } } } },
    });
  }
  // produto que vende bem para o kit: da mesma categoria se vender pelo menos 2 por semana; senão, o mais vendido
  const sellers = rows.filter((r) => r.perDay > 0 && r.product.quantity > 0).sort((a, b) => b.perDay - a.perDay);
  const kit: Record<string, { name: string; perDay: number } | null> = {};
  for (const r of g.stuck) {
    const k = sellers.find((x) => x.product.id !== r.product.id && x.product.category === r.product.category && x.perDay >= 0.3) ?? sellers.find((x) => x.product.id !== r.product.id) ?? null;
    kit[r.product.id] = k ? { name: k.product.name, perDay: k.perDay } : null;
  }
  const map = (xs: SmartRow[]) => xs.map(strip);
  return {
    ref,
    learning: learningUntil(smart.startedOn, ref),
    settings: { safetyDays: smart.safetyDays, buyForDays: smart.buyForDays, defaultLeadDays: smart.defaultLeadDays },
    windowDays: inv.salesWindowDays,
    noSaleDays: inv.noSaleDays,
    tz: org.timezone,
    groups: {
      check: map(g.check),
      out: map(g.out),
      now: map(g.now),
      week: map(g.week),
      stuck: map(g.stuck),
      excess: map(g.excess),
      coming: map(g.coming),
      quiet: map(g.quiet),
      healthy: g.healthy,
      lostPerDayCents: g.lostPerDayCents,
      stuckCents: costs ? g.stuckCents : 0,
      count: g.count,
    },
    buyers,
    kit,
    promos,
  };
}
export type SmartStockPage = Awaited<ReturnType<typeof smartStockPage>>;

/** Número da aba (o que precisa de atenção). */
export async function smartStockCount(orgId: string) {
  try {
    return smartGroups((await loadInput(orgId, null)).rows).count;
  } catch (e) {
    console.error("[estoque inteligente] contagem falhou", e);
    return 0;
  }
}

/** Resumo para o painel inicial. */
export async function smartStockSummary(ctx: Ctx) {
  assertCan(ctx, "inventory:read");
  const g = smartGroups((await loadInput(ctx.orgId, null)).rows);
  const costs = can(ctx.role, "inventory:costs");
  const pick = (r: SmartRow) => ({ id: r.product.id, name: r.product.name, status: r.status, rangeText: r.rangeText, why: r.why, perDay: r.perDay, lostPerDayCents: r.lostPerDayCents, leadDays: r.leadDays, minQuantity: r.product.minQuantity, balance: r.product.quantity });
  return {
    check: g.check.slice(0, 3).map(pick),
    out: g.out.slice(0, 3).map(pick),
    now: g.now.slice(0, 3).map(pick),
    weekList: g.week.slice(0, 3).map(pick),
    week: g.week.length,
    stuck: g.stuck.length,
    stuckCents: costs ? g.stuckCents : 0,
    count: g.count,
  };
}

// ------------------------------------------------------------------ ações

async function product(ctx: Ctx, productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
  if (!p) throw notFound("Produto");
  if (!p.tracksStock) throw badRequest("Este item não tem controle de estoque.");
  return p;
}

type WatchData = Partial<Omit<Prisma.StockWatchUncheckedCreateInput, "id" | "organizationId" | "productId" | "updatedAt">>;

async function watch(orgId: string, productId: string, data: WatchData) {
  await prisma.stockWatch.upsert({ where: { organizationId_productId: { organizationId: orgId, productId } }, update: data, create: { organizationId: orgId, productId, ...data } });
}

/** Saldo por depósito (para baixar do que tem mais). */
async function balancesByWarehouse(orgId: string, productId: string) {
  const lots = await prisma.inventoryLot.groupBy({ by: ["warehouseId"], where: { organizationId: orgId, productId, quantityRemaining: { gt: 0 } }, _sum: { quantityRemaining: true } });
  return lots.map((l) => ({ warehouseId: l.warehouseId, qty: l._sum.quantityRemaining ?? 0 })).sort((a, b) => b.qty - a.qty);
}

async function takeOut(ctx: Ctx, productId: string, qty: number, reason: string) {
  let left = qty;
  for (const w of await balancesByWarehouse(ctx.orgId, productId)) {
    if (left <= 0) break;
    const take = Math.min(left, w.qty);
    await adjustStock(ctx, { productId, warehouseId: w.warehouseId, delta: -take, reason });
    left -= take;
  }
  if (left > 0) throw badRequest("Não há saldo suficiente nos depósitos para essa baixa.");
}

/**
 * Contagem às cegas: a pessoa diz quantos tem, sem ver o número do sistema.
 * A diferença vira ajuste com motivo e o produto fica "conferido hoje".
 */
export async function countProduct(ctx: Ctx, productId: string, counted: number, reason: string) {
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador ajusta o estoque.");
  if (!Number.isInteger(counted) || counted < 0 || counted > 1_000_000) throw badRequest("Informe quantas unidades você contou (0 ou mais).");
  const p = await product(ctx, productId);
  const before = p.quantity;
  const delta = counted - before;
  const why = `Contagem: ${(reason || "diferença na conferência").slice(0, 200)}`;
  if (delta > 0) {
    const wh = (await balancesByWarehouse(ctx.orgId, productId))[0]?.warehouseId ?? (await prisma.warehouse.findFirst({ where: { organizationId: ctx.orgId, active: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] }))?.id;
    if (!wh) throw badRequest("Nenhum depósito cadastrado.");
    await adjustStock(ctx, { productId, warehouseId: wh, delta, reason: why, unitCostCents: null });
  } else if (delta < 0) await takeOut(ctx, productId, -delta, why);
  await watch(ctx.orgId, productId, { countedAt: new Date() });
  await audit(prisma, ctx, "estoque.contagem", "Product", productId, { contado: counted, sistema: before, motivo: counted !== before ? reason : null });
  return counted === before ? `Conferido: ${counted} un., igual ao sistema. O saldo agora é confiável.` : `Conferido: ${counted} un. (o sistema tinha ${before}). Saldo corrigido${reason ? ` com o motivo “${reason}”` : ""}.`;
}

/** "Vendi": a venda que não passou pela loja virtual, ou a saída sem venda com motivo. */
export async function quickOut(ctx: Ctx, productId: string, qty: number, kind: OutKind) {
  if (!Number.isInteger(qty) || qty <= 0 || qty > 100_000) throw badRequest("Informe a quantidade.");
  const k = OUT_KINDS[kind];
  if (!k) throw badRequest("Escolha o que aconteceu.");
  const p = await product(ctx, productId);
  if (qty > p.quantity) throw badRequest(`O sistema mostra só ${p.quantity} un. de ${p.name}. Se tem mais na prateleira, faça uma contagem antes.`);
  if (k.sale) {
    assertCan(ctx, "orders:write", "Seu perfil não registra vendas.");
    const wh = (await balancesByWarehouse(ctx.orgId, productId)).find((w) => w.qty >= qty);
    if (!wh) throw badRequest("Nenhum depósito sozinho tem essa quantidade. Registre a venda pela tela de Vendas, escolhendo o depósito.");
    const r = await createAndConfirmOrder(ctx, { customerId: null, channel: k.channel!, warehouseId: wh.warehouseId, paymentMethod: "OUTRO", receiptTracking: "UNKNOWN", items: [{ productId, quantity: qty }], notes: `${k.label} (registro rápido do estoque)` }, { confirm: true, receiveNow: false });
    return `${k.label}: ${qty} un. de ${p.name} registrada (venda #${r.order.number}).`;
  }
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador registra saída sem venda.");
  await takeOut(ctx, productId, qty, `Saída sem venda: ${k.label.toLowerCase()}`);
  return `${k.label}: ${qty} un. de ${p.name} baixada${qty === 1 ? "" : "s"} do estoque.`;
}

/** "Já comprei": anotação só do lojista, para o aviso parar até a chegada prevista. Ninguém de fora recebe nada. */
export async function markOrdered(ctx: Ctx, productId: string, qty: number, etaDays: number) {
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador anota compra.");
  if (!Number.isInteger(qty) || qty <= 0 || qty > 1_000_000) throw badRequest("Informe uma quantidade maior que zero.");
  if (!Number.isInteger(etaDays) || etaDays < 0 || etaDays > 120) throw badRequest("Informe em quantos dias a compra deve chegar (até 120).");
  const p = await product(ctx, productId);
  const { ref } = await context(ctx.orgId);
  const eta = addDays(ref, etaDays);
  await watch(ctx.orgId, productId, { orderedQty: qty, orderedEta: eta, orderedAt: new Date(), orderedBy: ctx.userName ?? "Equipe" });
  await audit(prisma, ctx, "estoque.compra_anotada", "Product", productId, { quantidade: qty, chegada: eta });
  return `Anotado: ${qty} un. de ${p.name} a caminho. O aviso volta se não chegar até ${brShort(addDays(eta, 3))}.`;
}

export async function clearOrdered(ctx: Ctx, productId: string) {
  assertCan(ctx, "inventory:write");
  await product(ctx, productId);
  await watch(ctx.orgId, productId, { orderedQty: null, orderedEta: null, orderedAt: null, orderedBy: null });
  return "Pronto: o aviso volta a valer para este produto.";
}

export async function snooze(ctx: Ctx, productId: string, days: number) {
  assertCan(ctx, "inventory:read");
  if (![7, 30].includes(days)) throw badRequest("Adiamento inválido.");
  const p = await product(ctx, productId);
  const { ref } = await context(ctx.orgId);
  await watch(ctx.orgId, productId, { snoozedUntil: addDays(ref, days) });
  await audit(prisma, ctx, "estoque.adiar_aviso", "Product", productId, { dias: days });
  return `Aviso de ${p.name} adiado por ${days} dias.`;
}

export async function setMuted(ctx: Ctx, productId: string, muted: boolean) {
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador silencia avisos.");
  const p = await product(ctx, productId);
  await watch(ctx.orgId, productId, { muted, snoozedUntil: null });
  await audit(prisma, ctx, muted ? "estoque.silenciar_aviso" : "estoque.reativar_aviso", "Product", productId, {});
  return muted ? `${p.name} não gera mais avisos.` : `O aviso voltou para ${p.name}.`;
}

/** "Isso está errado": muda o comportamento na hora e fica na auditoria para a equipe Jett calibrar os avisos. */
export async function markWrong(ctx: Ctx, productId: string, reason: FeedbackReason) {
  assertCan(ctx, "inventory:read");
  const info = FEEDBACK_INFO[reason];
  if (!info) throw badRequest("Escolha o que está errado.");
  await product(ctx, productId);
  const { ref } = await context(ctx.orgId);
  if (reason === "NAO_VENDO_MAIS" || reason === "ENCOMENDA") await watch(ctx.orgId, productId, { muted: true, snoozedUntil: null });
  if (reason === "EPOCA_FRACA") await watch(ctx.orgId, productId, { snoozedUntil: addDays(ref, 30) });
  if (reason === "CONTA_ERRADA") await watch(ctx.orgId, productId, { snoozedUntil: addDays(ref, 7) });
  await audit(prisma, ctx, "estoque.aviso_errado", "Product", productId, { motivo: reason });
  return reason === "SALDO_ERRADO" ? null : `Anotado: ${info.effect} Dá para desfazer em “Adiados e silenciados”.`;
}

export async function updateSmartSettings(ctx: Ctx, patch: Partial<SmartSettings>) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador altera o estoque inteligente.");
  const { smart } = await context(ctx.orgId);
  const ok = (v: unknown, allowed: number[]) => v === undefined || (typeof v === "number" && allowed.includes(v));
  if (!ok(patch.safetyDays, [3, 7, 14]) || !ok(patch.buyForDays, [15, 30, 45, 60]) || !ok(patch.defaultLeadDays, [3, 7, 15, 30])) throw badRequest("Valor inválido.");
  const next = { ...smart, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
  await writeSmartSettings(ctx.orgId, next);
  await audit(prisma, ctx, "estoque.ajustes", "Organization", ctx.orgId, { folga: next.safetyDays, cobre: next.buyForDays, chegadaPadrao: next.defaultLeadDays });
  return "Ajuste salvo. Os avisos já usam o novo valor.";
}

/** Encerra o modo aprendizado antes dos 14 dias (a loja já conhece o próprio ritmo). */
export async function endLearning(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador altera o estoque inteligente.");
  const { smart, ref } = await context(ctx.orgId);
  await writeSmartSettings(ctx.orgId, { ...smart, startedOn: addDays(ref, -LEARNING_DAYS) });
  await audit(prisma, ctx, "estoque.fim_aprendizado", "Organization", ctx.orgId, {});
  await checkUrgentSafe(ctx.orgId, null);
  return "Modo aprendizado encerrado: o aviso urgente passa a sair na hora.";
}

// ------------------------------------------------------------------ inventário para o contador

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (c: number | null) => (c == null ? "sem custo" : (c / 100).toFixed(2).replace(".", ","));

/** Quantidade e custo de cada produto na data de referência (em 31/12, o inventário de fim de ano). */
export async function inventorySnapshotCsv(ctx: Ctx) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const rows = await prisma.productMetric.findMany({ where: { organizationId: ctx.orgId, warehouseKey: "ALL", balance: { gt: 0 } }, orderBy: { productName: "asc" } });
  const variants = new Map((await prisma.product.findMany({ where: { organizationId: ctx.orgId, id: { in: rows.map((r) => r.productId) } }, select: { id: true, variant: true } })).map((p) => [p.id, p.variant ?? ""]));
  const lines = [["SKU", "Produto", "Variação", "Quantidade", "Custo unitário (R$)", "Valor total a custo (R$)", "Unidades sem custo"].join(";")];
  let qty = 0;
  let total = 0;
  for (const r of rows) {
    const known = r.balance - r.unknownCostUnits;
    qty += r.balance;
    total += r.capitalCents;
    lines.push([r.sku, r.productName, variants.get(r.productId) ?? "", r.balance, known > 0 ? money(Math.round(r.capitalCents / known)) : "sem custo", money(r.capitalCents), r.unknownCostUnits || ""].map(csvCell).join(";"));
  }
  lines.push(["", "TOTAL", "", qty, "", money(total), ""].map(csvCell).join(";"));
  await audit(prisma, ctx, "estoque.inventario_contador", "Organization", ctx.orgId, { produtos: rows.length, total });
  return "﻿" + lines.join("\n");
}

// ------------------------------------------------------------------ avisos

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/**
 * Aviso na hora: só os urgentes ainda não avisados neste episódio. Limpa o episódio de quem deixou de ser urgente.
 * ids = null: todos os produtos (agendador diário).
 */
export async function checkUrgent(orgId: string, ids: string[] | null) {
  const { rows, smart, ref } = await loadInput(orgId, ids);
  const g = smartGroups(rows);
  const urgentIds = new Set(g.urgent.map((r) => r.product.id));
  // episódio encerrado: o produto deixou de ser urgente (ou foi silenciado/adiado), então pode avisar de novo no futuro
  for (const r of rows) if (r.notifiedStatus && !urgentIds.has(r.product.id)) await watch(orgId, r.product.id, { notifiedStatus: null });
  if (learningUntil(smart.startedOn, ref)) return 0;
  // Automações › "Aviso antes do estoque acabar" desligada: não avisa (o episódio fica livre para quando ligar)
  const auto = await import("../automations/run");
  if (!(await auto.stockAutomationOn(orgId, "ESTOQUE_ACABANDO"))) return 0;
  for (const r of g.fresh) {
    await notify(prisma, orgId, {
      type: "ESTOQUE_ACABANDO",
      title: r.status === "ACABOU" ? `Acabou: ${r.product.name}` : `Vai faltar: ${r.product.name}`,
      body: `${r.why} Sugestão de compra: ${r.suggestQty} un.`,
      entityType: "Product",
      entityId: r.product.id,
      href: `/inventario?tab=avisos&p=${r.product.id}`,
    });
    await watch(orgId, r.product.id, { notifiedStatus: r.status });
  }
  if (g.fresh.length)
    await auto
      .stockUrgentSent(orgId, g.fresh.map((r) => ({ name: r.product.name, productId: r.product.id, text: `${r.status === "ACABOU" ? `Acabou: ${r.product.name}` : `Vai faltar: ${r.product.name}`}. ${r.why} Sugestão de compra: ${r.suggestQty} un.` })))
      .catch((e) => console.error("[estoque inteligente] aviso por e-mail não saiu", e));
  return g.fresh.length;
}

/** Nunca derruba quem chamou (venda, ajuste, loja virtual): falha só fica no log. */
export async function checkUrgentSafe(orgId: string, ids: string[] | null) {
  try {
    return await checkUrgent(orgId, ids);
  } catch (e) {
    console.error("[estoque inteligente] aviso não verificado", e);
    return 0;
  }
}

/** Resumo semanal dos empacados no sino e por e-mail (segunda-feira, ou na hora pelo botão), fora do modo aprendizado. */
export async function weeklyStuckNotice(orgId: string, opts: { force?: boolean } = {}) {
  const { rows, smart, ref } = await loadInput(orgId, null);
  if (learningUntil(smart.startedOn, ref)) return false;
  if (!opts.force && new Date(`${ref}T12:00:00Z`).getUTCDay() !== 1) return false;
  const auto = await import("../automations/run");
  if (!(await auto.stockAutomationOn(orgId, "ESTOQUE_PARADO"))) return false;
  const g = smartGroups(rows);
  if (!g.stuck.length) return false;
  await auto
    .stuckListSent(orgId, g.stuck.map((r) => ({ name: r.product.name, productId: r.product.id, why: r.why, action: r.actions[0] ?? null, cents: r.stuckCents })), g.stuckCents, !!opts.force)
    .catch((e) => console.error("[estoque inteligente] lista de empacados não saiu", e));
  const first = g.stuck[0];
  await notify(prisma, orgId, {
    type: "ESTOQUE_PARADO",
    title: `${g.stuck.length} produto${g.stuck.length === 1 ? "" : "s"} empacado${g.stuck.length === 1 ? "" : "s"}${g.stuckCents ? `: ${formatBRL(g.stuckCents)} parados a custo` : ""}`,
    body: `${first.product.name}: ${lower(first.why)}`,
    href: "/inventario?tab=avisos&ver=empacados",
  });
  return true;
}

/** Agendador diário: confere todas as lojas ativas. */
export async function runSmartStockCron() {
  const orgs = await prisma.organization.findMany({ select: { id: true, timezone: true } });
  let urgent = 0;
  let stuck = 0;
  // promoções de produto parado que terminaram: preço original de volta (no Jett e na loja virtual)
  const { expirePromotions } = await import("./stock-promotions");
  const promosEnded = await expirePromotions().catch((e) => (console.error("[promoção] fim automático falhou", e), 0));
  for (const o of orgs) {
    try {
      const n = await prisma.product.count({ where: { organizationId: o.id, active: true, tracksStock: true } });
      if (!n) continue;
      urgent += await checkUrgent(o.id, null);
      if (await weeklyStuckNotice(o.id)) stuck++;
    } catch (e) {
      console.error("[estoque inteligente] loja não verificada", o.id, e);
    }
  }
  return { orgs: orgs.length, urgent, stuck, promosEnded };
}

