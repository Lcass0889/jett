/** Indicadores do Dashboard e relatórios — sempre calculados a partir do banco (nada fixo). */
import { prisma } from "../db";
import { LAB_CHANNEL } from "@/lib/agents";
import { assertCan, type Ctx } from "../context";
import { can } from "../auth/permissions";
import { addDays, daysBetween, startOfDay, endOfDay, dateKey, type DateKey } from "@/lib/dates";
import { countLowStock } from "./inventory";
import { getReferenceDate } from "./settings";
import { ensureMetricsFresh } from "./intelligence";
import { agingBuckets, computeInventoryCards, type LotMetricRow } from "@/lib/stock-engine";
import { PRIORITY_GROUP_LABEL } from "@/lib/constants";
import { smartStockSummary } from "./smart-stock";

export type Period = { from: DateKey; to: DateKey };
export function periodFromPreset(today: DateKey, preset: string): Period {
  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : preset === "hoje" ? 1 : 30;
  return { from: addDays(today, -days + 1), to: today };
}

/**
 * Métricas (definições no código, seção 5.1):
 * - taxa de resolução automática = conversas resolvidas exclusivamente pela IA / total de conversas resolvidas no período;
 * - clientes ativos = clientes com venda confirmada ou interação registrada no período;
 * - estoque baixo = produtos ativos com controle de estoque e quantidade ≤ mínimo (inclui sem estoque).
 */
export async function commercialKpis(ctx: Ctx, period: Period, channel: string | null) {
  assertCan(ctx, "reports:read");
  const from = startOfDay(period.from, ctx.tz);
  const to = endOfDay(period.to, ctx.tz);
  const orderWhere = { organizationId: ctx.orgId, status: "CONFIRMED", confirmedAt: { gte: from, lte: to }, ...(channel ? { channel } : {}) };
  const [orders, returns, convs, resolved, aiOnly, waitingHuman, lowStock] = await Promise.all([
    prisma.order.findMany({ where: orderWhere, select: { id: true, totalCents: true, channel: true, confirmedAt: true, customerId: true } }),
    prisma.returnRecord.groupBy({ by: ["orderId"], where: { organizationId: ctx.orgId }, _sum: { revenueCents: true } }),
    prisma.conversation.findMany({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, createdAt: { gte: from, lte: to } }, select: { createdAt: true, customerId: true } }),
    prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: "RESOLVED", resolvedAt: { gte: from, lte: to } } }),
    prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: "RESOLVED", resolutionMode: "AI_ONLY", resolvedAt: { gte: from, lte: to } } }),
    prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: "WAITING_HUMAN" } }),
    countLowStock(ctx.orgId),
  ]);
  const ret = new Map(returns.map((r) => [r.orderId, r._sum.revenueCents ?? 0]));
  const net = (o: { id: string; totalCents: number }) => o.totalCents - (ret.get(o.id) ?? 0);
  const revenue = orders.reduce((a, o) => a + net(o), 0);
  const active = new Set<string>();
  orders.forEach((o) => o.customerId && active.add(o.customerId));
  convs.forEach((c) => c.customerId && active.add(c.customerId));
  const days = daysBetween(period.from, period.to) + 1;
  const byDay = new Map<string, { vendas: number; valor: number; atendimentos: number }>();
  for (let i = 0; i < days; i++) byDay.set(addDays(period.from, i), { vendas: 0, valor: 0, atendimentos: 0 });
  for (const o of orders) {
    const d = byDay.get(dateKey(o.confirmedAt!, ctx.tz));
    if (d) {
      d.vendas++;
      d.valor += net(o) / 100;
    }
  }
  for (const c of convs) {
    const d = byDay.get(dateKey(c.createdAt, ctx.tz));
    if (d) d.atendimentos++;
  }
  const byChannel = new Map<string, { count: number; cents: number }>();
  for (const o of orders) {
    const v = byChannel.get(o.channel) ?? { count: 0, cents: 0 };
    v.count++;
    v.cents += net(o);
    byChannel.set(o.channel, v);
  }
  const top = await prisma.orderItem.groupBy({
    by: ["productId", "skuSnapshot", "nameSnapshot"],
    where: { order: orderWhere },
    _sum: { quantity: true, returnedQuantity: true, totalCents: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: 5,
  });
  const emails = await prisma.emailDraft.groupBy({ by: ["state"], where: { organizationId: ctx.orgId }, _count: { _all: true } });
  return {
    ordersCount: orders.length,
    revenue,
    avgTicket: orders.length ? Math.round(revenue / orders.length) : null,
    conversations: convs.length,
    resolvedCount: resolved,
    aiOnly,
    autoResolutionRate: resolved ? aiOnly / resolved : null,
    waitingHuman,
    activeCustomers: active.size,
    lowStock,
    series: [...byDay.entries()].map(([date, v]) => ({ date, label: `${date.slice(8, 10)}/${date.slice(5, 7)}`, ...v })),
    byChannel: [...byChannel.entries()].map(([channel, v]) => ({ channel, ...v })).sort((a, b) => b.cents - a.cents),
    topProducts: top.map((t) => ({ productId: t.productId, sku: t.skuSnapshot, name: t.nameSnapshot, qty: (t._sum.quantity ?? 0) - (t._sum.returnedQuantity ?? 0), cents: t._sum.totalCents ?? 0 })),
    emailsByState: Object.fromEntries(emails.map((e) => [e.state, e._count._all])),
  };
}

/** Cards e gráficos do inventário com filtros (depósito, categoria, fornecedor). Somente equipe com acesso a custos. */
export async function inventoryOverview(ctx: Ctx, f: { warehouseId?: string; category?: string; supplierId?: string }) {
  assertCan(ctx, "inventory:costs");
  await ensureMetricsFresh(ctx.orgId);
  const ref = await getReferenceDate(ctx.orgId);
  const where = { organizationId: ctx.orgId, ...(f.warehouseId ? { warehouseId: f.warehouseId } : {}), ...(f.category ? { category: f.category } : {}), ...(f.supplierId ? { supplierId: f.supplierId } : {}) };
  // agregações no banco para cards (sem carregar o catálogo inteiro)
  const sum = async (extra: object, field: "capitalCents" | "paidCapitalCents") => (await prisma.lotMetric.aggregate({ where: { ...where, ...extra }, _sum: { [field]: true } as never }))._sum as Record<string, number | null>;
  const stagnantWhere = { OR: [{ flags: { contains: "|PARADO_IDADE|" } }, { flags: { contains: "|PARADO_SEM_VENDA|" } }] };
  const [capital, unknownCost, stagnant, stagnantLots, paidStagnant, riskSkus] = await Promise.all([
    sum({}, "capitalCents"),
    prisma.lotMetric.aggregate({ where: { ...where, capitalCents: null }, _count: { _all: true }, _sum: { quantityRemaining: true } }),
    sum(stagnantWhere, "capitalCents"),
    prisma.lotMetric.count({ where: { ...where, ...stagnantWhere } }),
    sum(stagnantWhere, "paidCapitalCents"),
    prisma.lotMetric.findMany({ where: { ...where, OR: [{ flags: { contains: "|GIRO_APOS_VENCIMENTO|" } }, { flags: { contains: "|PARCELA_VENCIDA|" } }] }, select: { productId: true }, distinct: ["productId"] }),
  ]);
  // parcelas em aberto: agregadas no banco por parcela (não por lote, para não duplicar)
  const refEnd = endOfDay(ref, ctx.tz);
  // PostgreSQL: nomes entre aspas (o Prisma cria tabelas e colunas com maiúsculas) e parâmetros numerados ($1, $2…)
  const args: (string | Date)[] = [refEnd, ctx.orgId];
  const p$ = (v: string) => `$${args.push(v)}`;
  const cond: string[] = [`i."organizationId" = $2`];
  if (f.warehouseId) cond.push(`p."warehouseId" = ${p$(f.warehouseId)}`);
  if (f.supplierId) cond.push(`p."supplierId" = ${p$(f.supplierId)}`);
  if (f.category) cond.push(`EXISTS (SELECT 1 FROM "PurchaseItem" pi JOIN "Product" pr ON pr.id = pi."productId" WHERE pi."purchaseId" = p.id AND pr.category = ${p$(f.category)})`);
  const openRows = await prisma.$queryRawUnsafe<{ dueDate: Date; open: number | bigint | string }[]>(
    `SELECT i."dueDate" AS "dueDate", i."amountCents" - COALESCE((SELECT SUM(sp."amountCents") FROM "SupplierPayment" sp WHERE sp."installmentId" = i.id AND sp."paidAt" <= $1), 0) AS open
     FROM "SupplierInstallment" i JOIN "Purchase" p ON p.id = i."purchaseId"
     WHERE ${cond.join(" AND ")}`,
    ...args,
  );
  let dueOpen = 0;
  let overdueOpen = 0;
  const upcoming = new Map<string, number>();
  for (const r of openRows) {
    const open = Number(r.open);
    if (open <= 0) continue;
    const k = dateKey(new Date(r.dueDate), ctx.tz);
    if (k < ref) overdueOpen += open;
    else dueOpen += open;
    if (k <= addDays(ref, 60)) upcoming.set(k < ref ? "Vencidas" : k, (upcoming.get(k < ref ? "Vencidas" : k) ?? 0) + open);
  }
  // envelhecimento: agregação por faixa no banco
  const bargs: string[] = [ctx.orgId];
  const b$ = (v: string) => `$${bargs.push(v)}`;
  const bucketRows = await prisma.$queryRawUnsafe<{ bucket: string; units: number | bigint | string; value: number | bigint | string; unknownUnits: number | bigint | string }[]>(
    `SELECT CASE WHEN "ageDays" IS NULL THEN 'Sem data' WHEN "ageDays" <= 30 THEN '0–30' WHEN "ageDays" <= 60 THEN '31–60' WHEN "ageDays" <= 90 THEN '61–90' ELSE '> 90' END AS bucket,
            SUM("quantityRemaining") AS units, SUM(COALESCE("capitalCents",0)) AS value, SUM(CASE WHEN "capitalCents" IS NULL THEN "quantityRemaining" ELSE 0 END) AS "unknownUnits"
     FROM "LotMetric" WHERE "organizationId" = $1 ${f.warehouseId ? `AND "warehouseId" = ${b$(f.warehouseId)}` : ""} ${f.category ? `AND category = ${b$(f.category)}` : ""} ${f.supplierId ? `AND "supplierId" = ${b$(f.supplierId)}` : ""} GROUP BY 1`,
    ...bargs,
  );
  const aging = ["0–30", "31–60", "61–90", "> 90", "Sem data"].map((label) => {
    const r = bucketRows.find((b) => b.bucket === label);
    return { label, units: Number(r?.units ?? 0), valueCents: Number(r?.value ?? 0), unknownCostUnits: Number(r?.unknownUnits ?? 0) };
  });
  const ranking = await prisma.lotMetric.findMany({ where: { ...where, ...stagnantWhere }, orderBy: { capitalCents: "desc" }, take: 8 });
  const lowTurnSkus = await prisma.productMetric.count({ where: { organizationId: ctx.orgId, warehouseKey: f.warehouseId ?? "ALL", balance: { gt: 0 }, OR: [{ flags: { contains: "|PARADO_SEM_VENDA|" } }, { flags: { contains: "|PARADO_IDADE|" } }], ...(f.category ? { category: f.category } : {}) } });
  return {
    ref,
    cards: {
      capitalTotal: capital.capitalCents ?? 0,
      unknownCostLots: unknownCost._count._all,
      unknownCostUnits: unknownCost._sum.quantityRemaining ?? 0,
      stagnantCapital: stagnant.capitalCents ?? 0,
      stagnantLots,
      paidStagnantCapital: paidStagnant.paidCapitalCents ?? 0,
      dueOpen,
      overdueOpen,
      riskSkus: riskSkus.length,
      lowTurnSkus,
    },
    aging,
    upcoming: [...upcoming.entries()].map(([date, cents]) => ({ date, cents })).sort((a, b) => (a.date === "Vencidas" ? -1 : b.date === "Vencidas" ? 1 : a.date.localeCompare(b.date))),
    ranking,
  };
}

export type TodayItem = { tone: "danger" | "warning" | "info"; title: string; short: string; href: string };

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const brl = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

/**
 * Abertura do painel: o dia de hoje (vendas e conversas novas) e "Para hoje",
 * com pessoas e produtos pelo nome. Ordem: loja virtual com falha, cliente esperando, perguntas sem resposta,
 * saldo para conferir, falta de estoque, dinheiro parado, comprar esta semana, empacados, retornos atrasados.
 */
export async function todayBoard(ctx: Ctx, ref: DateKey, openGaps: number) {
  const from = startOfDay(ref, ctx.tz);
  const to = endOfDay(ref, ctx.tz);
  const costs = can(ctx.role, "inventory:costs");
  if (costs) await ensureMetricsFresh(ctx.orgId);
  const [orders, convs, waiting, smart, lots, overdue, stores] = await Promise.all([
    prisma.order.aggregate({ where: { organizationId: ctx.orgId, status: "CONFIRMED", confirmedAt: { gte: from, lte: to } }, _count: { _all: true }, _sum: { totalCents: true } }),
    prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, createdAt: { gte: from, lte: to } } }),
    prisma.conversation.findMany({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: "WAITING_HUMAN" }, orderBy: { updatedAt: "asc" }, take: 5, select: { id: true, subject: true, handoffReason: true, customer: { select: { name: true } } } }),
    // estoque inteligente: o que acabou, o que comprar agora e o saldo para conferir (pelo ritmo de venda, não só pelo mínimo)
    can(ctx.role, "inventory:read") ? smartStockSummary(ctx).catch(() => null) : null,
    costs ? prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, priorityGroup: { lte: 3 } }, orderBy: [{ priorityGroup: "asc" }, { capitalCents: "desc" }], take: 4 }) : [],
    prisma.followUpTask.count({ where: { organizationId: ctx.orgId, status: "ABERTA", dueAt: { lt: new Date() } } }),
    // loja virtual com falha de sincronização (quem pode mexer na integração resolve)
    can(ctx.role, "settings:write") ? prisma.storeConnection.findMany({ where: { organizationId: ctx.orgId, status: { not: "PAUSADA" } }, select: { status: true, lastError: true, errorCount: true, lastSyncAt: true, createdAt: true, importedAt: true } }) : [],
  ]);
  const names = new Map((await prisma.product.findMany({ where: { id: { in: lots.map((l) => l.productId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const items: TodayItem[] = [];
  for (const st of stores) {
    const silentHours = Math.floor((Date.now() - (st.lastSyncAt ?? st.createdAt).getTime()) / 3_600_000);
    if (st.status === "ERRO") items.push({ tone: "danger", title: "Loja virtual parou de sincronizar", short: st.lastError ?? "conecte de novo", href: "/configuracoes?tab=loja" });
    else if (st.errorCount > 0) items.push({ tone: "danger", title: "Loja virtual com falha", short: `${st.lastError ?? "erro de comunicação"} · tente de novo`, href: "/agentes?tab=automacoes&a=SYNC_FALHA" });
    else if (st.importedAt && silentHours >= 30) items.push({ tone: "danger", title: "Loja virtual sem responder", short: `sem sincronizar há ${silentHours} horas · tente de novo`, href: "/configuracoes?tab=loja" });
  }
  for (const c of waiting) items.push({ tone: "info", title: `${c.customer?.name ?? "Cliente"} espera resposta`, short: c.subject ?? c.handoffReason ?? "", href: `/atendimento?c=${c.id}` });
  if (openGaps) items.push({ tone: "info", title: plural(openGaps, "pergunta ficou", "perguntas ficaram") + " sem resposta da IA", short: "cadastre a resposta na base", href: "/configuracoes?tab=conhecimento" });
  for (const p of smart?.check ?? []) items.push({ tone: "warning", title: `Confira ${p.name} na prateleira`, short: "o saldo pode não bater", href: `/inventario?tab=avisos&p=${p.id}` });
  for (const p of smart?.out ?? [])
    items.push({ tone: "danger", title: `${p.name} acabou`, short: p.perDay > 0 ? `cerca de ${brl(p.lostPerDayCents)} por dia sem vender` : `mínimo de ${p.minQuantity} un.`, href: `/inventario?tab=avisos&p=${p.id}` });
  for (const p of smart?.now ?? [])
    items.push({ tone: "danger", title: `${p.name} vai acabar`, short: p.rangeText && p.perDay > 0 ? `${p.rangeText}; compras levam ${plural(p.leadDays, "dia", "dias")}` : `restam ${p.balance} un.`, href: `/inventario?tab=avisos&p=${p.id}` });
  for (const l of lots)
    items.push({ tone: "warning", title: names.get(l.productId) ?? l.sku, short: l.priorityGroup === 1 ? `${brl(l.capitalCents ?? 0)} pagos e parados há ${l.ageDays ?? "?"} dias` : PRIORITY_GROUP_LABEL[l.priorityGroup!].toLowerCase(), href: `/inventario/sku/${l.productId}?lote=${l.lotId}` });
  for (const p of smart?.weekList ?? []) items.push({ tone: "warning", title: `${p.name} está acabando`, short: p.rangeText ?? "comprar esta semana", href: `/inventario?tab=avisos&p=${p.id}` });
  if (smart && smart.week > smart.weekList.length)
    items.push({ tone: "warning", title: `Mais ${plural(smart.week - smart.weekList.length, "produto", "produtos")} para comprar esta semana`, short: "ainda dá tempo", href: "/inventario?tab=avisos" });
  if (smart?.stuck) items.push({ tone: "warning", title: plural(smart.stuck, "produto empacado", "produtos empacados"), short: smart.stuckCents ? `${brl(smart.stuckCents)} parados no estoque` : "sem vender no tempo combinado", href: "/inventario?tab=avisos&ver=empacados" });
  if (overdue) items.push({ tone: "warning", title: plural(overdue, "retorno a cliente atrasado", "retornos a clientes atrasados"), short: "tarefas de pós-venda", href: "/crm?tab=tarefas" });
  return { ordersToday: orders._count._all, centsToday: orders._sum.totalCents ?? 0, convsToday: convs, items };
}

export async function recentActivity(ctx: Ctx, take = 50) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.auditEvent.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: "desc" }, take });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId).filter(Boolean))] as string[] } }, select: { id: true, name: true } });
  const n = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, actorName: r.actorType === "AI" ? "IA Jett" : r.actorType === "SYSTEM" ? "Sistema" : r.actorType === "CUSTOMER" ? "Cliente" : r.actorId ? n.get(r.actorId) ?? "—" : "—" }));
}

/** Envelhecimento calculado em memória (usado pelo mockup/testes); servidor usa a agregação SQL acima. */
export function agingFromRows(rows: LotMetricRow[]) {
  return agingBuckets(rows);
}
export { computeInventoryCards };

/** Métricas de validação (seção 14): denominadores explícitos; N/D quando não há amostra. */
export async function validationMetrics(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  const org = ctx.orgId;
  const [resolved, aiOnly, total, forwarded, sat, recipients, attributed, pilot, usage, activeUsers] = await Promise.all([
    prisma.conversation.count({ where: { organizationId: org, channel: { not: LAB_CHANNEL }, status: "RESOLVED" } }),
    prisma.conversation.count({ where: { organizationId: org, channel: { not: LAB_CHANNEL }, status: "RESOLVED", resolutionMode: "AI_ONLY" } }),
    prisma.conversation.count({ where: { organizationId: org, channel: { not: LAB_CHANNEL } } }),
    prisma.conversation.count({ where: { organizationId: org, channel: { not: LAB_CHANNEL }, handoffReason: { not: null } } }),
    prisma.satisfactionResponse.aggregate({ where: { organizationId: org }, _avg: { score: true }, _count: { _all: true } }),
    prisma.campaignRecipient.count({ where: { organizationId: org, dispatchState: "ENVIADO" } }),
    prisma.campaignRecipient.count({ where: { organizationId: org, dispatchState: "ENVIADO", attributedOrderId: { not: null } } }),
    prisma.pilotMeasurement.findMany({ where: { organizationId: org }, orderBy: { createdAt: "desc" } }),
    prisma.auditEvent.groupBy({ by: ["action"], where: { organizationId: org }, _count: { _all: true } }),
    prisma.auditEvent.findMany({ where: { organizationId: org, actorType: "USER", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, select: { actorId: true }, distinct: ["actorId"] }),
  ]);
  const byModule: Record<string, number> = {};
  for (const u of usage) {
    const m = u.action.split(".")[0];
    byModule[m] = (byModule[m] ?? 0) + u._count._all;
  }
  const stagnant = can(ctx.role, "inventory:costs") ? (await inventoryOverview(ctx, {})).cards : null;
  return {
    resolved,
    aiOnly,
    total,
    forwarded,
    satisfaction: { avg: sat._avg.score, count: sat._count._all },
    campaign: { recipients, attributed },
    pilot: pilot.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
    byModule,
    activeUsers: activeUsers.length,
    stagnant,
  };
}

export async function addPilotMeasurement(ctx: Ctx, i: { taskName: string; condition: "ANTES" | "DEPOIS"; durationSec: number; errors?: number }) {
  assertCan(ctx, "pilot:write");
  if (!i.taskName.trim() || !Number.isFinite(i.durationSec) || i.durationSec <= 0) throw new (await import("../errors")).AppError(400, "Informe a tarefa e a duração em segundos.");
  const p = await prisma.pilotMeasurement.create({ data: { organizationId: ctx.orgId, taskName: i.taskName.trim().slice(0, 120), condition: i.condition, durationSec: Math.round(i.durationSec), errors: Math.max(0, Math.round(i.errors ?? 0)), source: "PILOTO", createdById: ctx.userId } });
  const { audit } = await import("../audit/audit");
  await audit(prisma, ctx, "piloto.medicao", "PilotMeasurement", p.id, { tarefa: p.taskName, condicao: p.condition, duracao: p.durationSec });
  return p;
}
