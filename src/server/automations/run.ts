/**
 * As oito automações da loja. Chamadas pelo agendador (a cada 10 min, `runAutomationsTick`), pela loja virtual
 * (falha, carrinho, pedido esperando pagamento) e pelo estoque inteligente (avisos). Todas registram o que
 * fizeram no histórico, com trava contra repetição.
 */
import { prisma } from "../db";
import { assertCan, systemCtx, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { badRequest } from "../errors";
import { getOrg } from "../services/settings";
import { isLocked, getSubscription } from "../billing/service";
import { LAB_CHANNEL } from "@/lib/agents";
import { STUCK_ACTION_INFO } from "@/lib/smart-stock";
import { addDays, dateKey, daysBetween, todayKey, type DateKey } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { AUTO_META, type AutoId } from "@/lib/automations";
import { addRun, alreadyRan, automationConfig, automationConfigs, brDate, deliver, firstName, isOn, mailManagers, openSyncIssues, textVars } from "./core";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
let hourForTests: number | null = null;
/** Testes: fixa a hora local (ex.: 10 = horário comercial). null volta ao relógio. */
export function setAutomationHourForTests(h: number | null) {
  hourForTests = h;
}
const localHour = (tz: string, at = new Date()) => hourForTests ?? Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(at));
/** Mensagens para clientes só saem em horário comercial da loja (8h às 21h). Fora disso, esperam o próximo horário. */
const customerHours = (tz: string) => {
  const h = localHour(tz);
  return h >= 8 && h < 21;
};

// ------------------------------------------------------------------ 1. falha com a loja virtual

/** Chamado pela integração quando algo não passou (já sem repetir o mesmo erro na mesma hora). Nunca lança erro. */
export async function syncFailureSafe(orgId: string, what: string, msg: string, authFailed: boolean) {
  try {
    const cfg = await automationConfig(orgId, "SYNC_FALHA");
    if (!isOn(cfg)) {
      if (authFailed) await notify(prisma, orgId, { type: "LOJA", title: "A loja virtual parou de sincronizar", body: msg, href: "/configuracoes?tab=loja" });
      return;
    }
    const title = authFailed ? "A loja removeu ou trocou o acesso do Jett" : `${what}: ${msg}`;
    const run = await addRun(orgId, { key: "SYNC_FALHA", outcome: "ALERTA", detail: title, href: "/agentes?tab=automacoes&a=SYNC_FALHA", refKey: `sync:${what}:${msg}:${new Date().toISOString().slice(0, 13)}` });
    if (!run) return;
    await notify(prisma, orgId, { type: "LOJA", title: "Loja virtual: algo não passou para o Jett", body: title, href: "/agentes?tab=automacoes&a=SYNC_FALHA" });
    await mailManagers(orgId, "Jett: falha com a loja virtual", `Algo não passou entre a loja virtual e o Jett:\n\n${title}\n\nEnquanto não resolver, a loja e o Jett podem mostrar estoque ou pedidos diferentes. Abra Agentes › Automações e clique em “Tentar de novo”.${authFailed ? "\n\nComo o acesso caiu, é preciso conectar a loja de novo em Configurações › Loja virtual." : ""}`);
  } catch (e) {
    console.error("[automação] aviso de falha não registrado", e);
  }
}

/** Sincronização completa deu certo: as falhas abertas se resolvem sozinhas. */
export async function resolveSyncIssues(orgId: string, by: string) {
  const open = await openSyncIssues(orgId);
  if (!open.length) return 0;
  await prisma.automationRun.updateMany({ where: { id: { in: open.map((i) => i.id) } }, data: { resolvedAt: new Date(), resolvedBy: by } });
  await addRun(orgId, { key: "SYNC_FALHA", outcome: "RESOLVIDO", detail: `${plural(open.length, "falha resolvida", "falhas resolvidas")}: ${by}.` });
  return open.length;
}

/** "Tentar de novo": sincroniza agora e, se tudo passou, fecha as falhas abertas. */
export async function retrySync(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador mexe na integração.");
  const { syncNow } = await import("../stores/engine");
  await syncNow(ctx);
  const row = await prisma.storeConnection.findUnique({ where: { organizationId: ctx.orgId } });
  if (!row) throw badRequest("Nenhuma loja virtual conectada.");
  if (row.status === "ERRO" || row.errorCount > 0) throw badRequest(`Ainda não passou: ${row.lastError ?? "a loja continua com erro"}. Tente de novo em alguns minutos.`);
  const n = await resolveSyncIssues(ctx.orgId, `resolvido por ${ctx.userName ?? "alguém da equipe"} com “Tentar de novo”`);
  await audit(prisma, ctx, "loja.tentar_de_novo", "StoreConnection", row.id, { resolvidas: n });
  return n ? "Sincronização feita de novo: tudo certo agora." : "Sincronização feita: nada pendente.";
}

/** Loja que parou de responder (sem sincronizar há mais horas que o escolhido). */
async function checkSilentStore(orgId: string) {
  const cfg = await automationConfig(orgId, "SYNC_FALHA");
  if (!isOn(cfg)) return;
  const row = await prisma.storeConnection.findUnique({ where: { organizationId: orgId } });
  if (!row || row.status !== "CONECTADA" || !row.importedAt) return;
  const last = row.lastSyncAt ?? row.importedAt;
  const hours = Math.floor((Date.now() - last.getTime()) / HOUR);
  if (hours < cfg.param) return;
  await syncFailureSafe(orgId, "Loja sem responder", `a loja virtual não sincroniza há ${hours} horas`, false);
}

// ------------------------------------------------------------------ 2. resumo do dia

export type DigestItem = { text: string; href?: string; tone?: "danger" | "warning" };
export type DigestSection = { title: string; items: DigestItem[]; empty: string };

/** Parcelas de clientes ainda em aberto (recebimentos abatem as parcelas mais antigas primeiro). */
export async function openReceivables(orgId: string, dueUntil: Date, dueFrom?: Date) {
  const orders = await prisma.order.findMany({
    where: { organizationId: orgId, status: "CONFIRMED", receivables: { some: { dueDate: { lte: dueUntil, ...(dueFrom ? { gte: dueFrom } : {}) } } } },
    include: { receivables: { orderBy: { dueDate: "asc" } }, receipts: { select: { amountCents: true } }, customer: { select: { id: true, name: true, email: true } } },
    take: 500,
  });
  const out: { receivableId: string; orderId: string; number: number; customer: { id: string; name: string; email: string | null } | null; dueDate: Date; amountCents: number }[] = [];
  for (const o of orders) {
    let received = o.receipts.reduce((t, r) => t + r.amountCents, 0);
    for (const r of o.receivables) {
      const covered = Math.max(0, Math.min(received, r.amountCents));
      received -= covered;
      if (covered < r.amountCents && r.dueDate <= dueUntil && (!dueFrom || r.dueDate >= dueFrom)) out.push({ receivableId: r.id, orderId: o.id, number: o.number, customer: o.customer, dueDate: r.dueDate, amountCents: r.amountCents - covered });
    }
  }
  return out.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

export async function dailyDigest(orgId: string) {
  const org = await getOrg(orgId);
  const tz = org.timezone;
  const ref = todayKey(tz);
  const yesterday = addDays(ref, -1);
  const store = org.parsed.company.displayName || org.name;
  const end3 = new Date(Date.now() + 3 * DAY);
  const [sold, recv, bills, smart, waiting, approvals, issues, managers] = await Promise.all([
    prisma.order.findMany({ where: { organizationId: orgId, status: "CONFIRMED", confirmedAt: { gte: new Date(Date.now() - 2 * DAY) } }, select: { totalCents: true, confirmedAt: true } }),
    openReceivables(orgId, end3),
    prisma.supplierInstallment.findMany({ where: { organizationId: orgId, dueDate: { lte: end3 } }, include: { payments: { select: { amountCents: true } }, purchase: { select: { reference: true, supplierId: true, status: true } } }, orderBy: { dueDate: "asc" }, take: 200 }),
    (async () => {
      const { smartStockPage } = await import("../services/smart-stock");
      return smartStockPage(systemCtx(orgId, tz)).catch(() => null);
    })(),
    prisma.conversation.count({ where: { organizationId: orgId, channel: { not: LAB_CHANNEL }, status: "WAITING_HUMAN" } }),
    prisma.approvalRequest.count({ where: { organizationId: orgId, state: "PENDENTE" } }),
    openSyncIssues(orgId),
    prisma.membership.findMany({ where: { organizationId: orgId, role: { in: ["ADMIN", "GESTOR"] }, active: true, user: { active: true } }, include: { user: { select: { email: true } } } }),
  ]);
  const soldY = sold.filter((o) => dateKey(o.confirmedAt!, tz) === yesterday);
  const when = (d: Date) => {
    const n = daysBetween(ref, dateKey(d, tz));
    return n < 0 ? `venceu há ${plural(-n, "dia", "dias")}` : n === 0 ? "vence hoje" : n === 1 ? "vence amanhã" : `vence em ${n} dias`;
  };
  const suppliers = new Map((await prisma.supplier.findMany({ where: { organizationId: orgId, id: { in: [...new Set(bills.map((b) => b.purchase.supplierId))] } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  const openBills = bills
    .filter((b) => b.purchase.status !== "CANCELLED")
    .map((b) => ({ b, open: b.amountCents - b.payments.reduce((t, p) => t + p.amountCents, 0) }))
    .filter((x) => x.open > 0 && x.b.dueDate >= new Date(Date.now() - 30 * DAY));
  const g = smart?.groups;
  const sections: DigestSection[] = [
    { title: "Vendas de ontem", items: soldY.length ? [{ text: `${plural(soldY.length, "venda", "vendas")}, ${formatBRL(soldY.reduce((t, o) => t + o.totalCents, 0))} no total.`, href: "/vendas" }] : [], empty: "Nenhuma venda confirmada ontem." },
    {
      title: "A receber de clientes",
      items: recv.filter((r) => r.dueDate >= new Date(Date.now() - 30 * DAY)).slice(0, 12).map((r) => ({ text: `${r.customer?.name ?? "Cliente"}: ${formatBRL(r.amountCents)} do pedido #${r.number}, ${when(r.dueDate)}.`, href: `/vendas/${r.orderId}`, tone: dateKey(r.dueDate, tz) < ref ? ("danger" as const) : undefined })),
      empty: "Nada vence nos próximos 3 dias.",
    },
    {
      title: "Contas de fornecedor",
      items: openBills.slice(0, 12).map(({ b, open }) => ({ text: `${suppliers.get(b.purchase.supplierId) ?? "Fornecedor"}: ${formatBRL(open)}${b.purchase.reference ? ` da compra ${b.purchase.reference}` : ""}, ${when(b.dueDate)}.`, href: "/inventario?tab=prazos", tone: dateKey(b.dueDate, tz) <= ref ? ("danger" as const) : ("warning" as const) })),
      empty: "Nenhuma conta vence nos próximos 3 dias.",
    },
    {
      title: "Estoque",
      items: g
        ? [
            ...[...g.out, ...g.now].slice(0, 8).map((r) => ({ text: `${r.status === "ACABOU" ? `${r.product.name} está em falta` : `${r.product.name}: restam ${r.product.quantity} un., ${r.rangeText ?? "no mínimo"}`}. Sugestão de compra: ${r.suggestQty} un.`, href: `/inventario?tab=avisos&p=${r.product.id}`, tone: "danger" as const })),
            ...g.week.slice(0, 5).map((r) => ({ text: `${r.product.name}: ${r.rangeText ?? "acabando"}. Dá para comprar esta semana.`, href: `/inventario?tab=avisos&p=${r.product.id}`, tone: "warning" as const })),
            ...(g.check.length ? [{ text: `${plural(g.check.length, "produto", "produtos")} para conferir na prateleira antes de comprar ou promover.`, href: "/inventario?tab=avisos&ver=conferir", tone: "warning" as const }] : []),
            ...(g.stuck.length ? [{ text: `${plural(g.stuck.length, "produto empacado", "produtos empacados")}${g.stuckCents ? `, ${formatBRL(g.stuckCents)} parados no estoque` : ""}.`, href: "/inventario?tab=avisos&ver=empacados" }] : []),
            ...(g.healthy ? [{ text: `${plural(g.healthy, "produto em dia", "produtos em dia")}.` }] : []),
          ]
        : [],
      empty: "Nada para repor e nada empacado.",
    },
    {
      title: "Esperando a equipe",
      items: [
        ...(waiting ? [{ text: `${waiting === 1 ? "1 cliente espera" : `${waiting} clientes esperam`} resposta no atendimento.`, href: "/atendimento?tab=humano" }] : []),
        ...(approvals ? [{ text: `${approvals === 1 ? "1 aprovação" : `${approvals} aprovações`} para decidir.`, href: "/configuracoes?tab=aprovacoes" }] : []),
        ...issues.map((i) => ({ text: `Loja virtual: ${i.detail}`, href: "/agentes?tab=automacoes&a=SYNC_FALHA", tone: "danger" as const })),
      ],
      empty: "Ninguém esperando.",
    },
  ];
  const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date());
  return { subject: `Resumo de ${longDate}: ${store}`, to: [...new Set(managers.map((m) => m.user.email))], sections };
}

const digestText = (d: Awaited<ReturnType<typeof dailyDigest>>) =>
  d.sections.map((s) => `${s.title.toUpperCase()}\n${s.items.length ? s.items.map((i) => `• ${i.text}`).join("\n") : s.empty}`).join("\n\n");

async function sendDigest(orgId: string, manual: string | null) {
  const d = await dailyDigest(orgId);
  const sent = await mailManagers(orgId, d.subject, `Bom dia! Este é o resumo do Jett para hoje.\n\n${digestText(d)}\n\nOs números são calculados pelo Jett.`);
  const points = d.sections.reduce((t, s) => t + s.items.length, 0);
  return { sent, points, d, manual };
}

/** Uma vez por dia, a partir do horário escolhido. */
async function dailyDigestTick(orgId: string, tz: string) {
  const cfg = await automationConfig(orgId, "RESUMO_DIARIO");
  if (!isOn(cfg) || localHour(tz) < cfg.param) return;
  const ref = `resumo:${todayKey(tz)}`;
  if (await alreadyRan(orgId, ref)) return;
  // reserva antes de enviar (o agendador pode rodar duas vezes ao mesmo tempo)
  const run = await addRun(orgId, { key: "RESUMO_DIARIO", outcome: "ENVIADO", detail: "Enviando o resumo do dia…", refKey: ref });
  if (!run) return;
  const r = await sendDigest(orgId, null);
  await prisma.automationRun.update({ where: { id: run.id }, data: { detail: r.sent.to.length ? `Resumo do dia enviado para ${r.sent.names.join(", ")} com ${plural(r.points, "ponto", "pontos")} de atenção.` : "Ninguém da gestão para receber o resumo.", outcome: r.sent.to.length ? "ENVIADO" : "IGNORADO" } });
}

/** Botão "Enviar resumo agora". */
export async function sendDigestNow(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador envia o resumo.");
  const r = await sendDigest(ctx.orgId, ctx.userName ?? "Equipe");
  await addRun(ctx.orgId, { key: "RESUMO_DIARIO", outcome: "ENVIADO", detail: `Resumo enviado agora por ${ctx.userName ?? "alguém da equipe"} para ${r.sent.names.join(", ") || "ninguém"} (${plural(r.points, "ponto", "pontos")} de atenção).` });
  return r.sent.to.length ? `Resumo enviado para ${r.sent.to.length === 1 ? "1 pessoa" : `${r.sent.to.length} pessoas`} da gestão.` : "Ninguém da gestão para receber o resumo.";
}

// ------------------------------------------------------------------ 3 e 4. estoque

/** Chamado pelo estoque inteligente depois de avisar no sino: registra e manda e-mail para a gestão. */
export async function stockUrgentSent(orgId: string, lines: { name: string; text: string; productId: string }[]) {
  if (!lines.length) return;
  await addRun(orgId, { key: "ESTOQUE_ACABANDO", outcome: "ALERTA", detail: `${lines.length === 1 ? `${lines[0].name}: aviso` : `${lines.length} produtos com aviso`} no sino e por e-mail para a gestão: ${lines.map((l) => l.name).join(", ")}.`, href: lines.length === 1 ? `/inventario?tab=avisos&p=${lines[0].productId}` : "/inventario?tab=avisos" });
  await mailManagers(orgId, lines.length === 1 ? `Jett: ${lines[0].text.split(".")[0]}` : `Jett: ${lines.length} produtos precisam de compra`, `${lines.map((l) => `• ${l.text}`).join("\n")}\n\nQuem decide e faz a compra é você; o Jett não fala com fornecedores. Detalhes em Estoque › Avisos de estoque.`);
}

/** Lista dos empacados com uma sugestão para cada um (segunda-feira, ou no botão). */
export async function stuckListSent(orgId: string, rows: { name: string; productId: string; why: string; action: string | null; cents: number }[], totalCents: number, manual: boolean) {
  const lines = rows.slice(0, 15).map((r) => `• ${r.name}: ${r.why.charAt(0).toLowerCase()}${r.why.slice(1)}${r.action ? ` Sugestão: ${STUCK_ACTION_INFO[r.action as keyof typeof STUCK_ACTION_INFO]?.label.toLowerCase() ?? r.action}.` : ""}`);
  await addRun(orgId, { key: "ESTOQUE_PARADO", outcome: "ALERTA", detail: `Lista ${manual ? "enviada agora" : "da semana"}: ${plural(rows.length, "produto empacado", "produtos empacados")}${totalCents ? `, ${formatBRL(totalCents)} parados` : ""}. Cada um foi com uma sugestão do que fazer.`, href: "/inventario?tab=avisos&ver=empacados" });
  await mailManagers(orgId, `Jett: ${plural(rows.length, "produto empacado", "produtos empacados")}${totalCents ? ` (${formatBRL(totalCents)} parados)` : ""}`, `${lines.join("\n")}${rows.length > 15 ? `\n… e mais ${rows.length - 15}.` : ""}\n\nPromoção e oferta a clientes passam por Aprovações; nada muda sozinho.`);
}

export async function stockAutomationOn(orgId: string, key: "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO") {
  try {
    return isOn(await automationConfig(orgId, key));
  } catch {
    return true;
  }
}

/** Botão "Conferir o estoque agora". */
export async function checkStockNow(ctx: Ctx, key: "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO") {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador confere agora.");
  const { checkUrgent, weeklyStuckNotice } = await import("../services/smart-stock");
  if (key === "ESTOQUE_ACABANDO") {
    const n = await checkUrgent(ctx.orgId, null);
    if (!n) await addRun(ctx.orgId, { key, outcome: "IGNORADO", detail: "Conferido agora: nada novo e urgente. Quem já foi avisado não recebe de novo." });
    return n ? `Aviso enviado: ${plural(n, "produto", "produtos")}. Não serão avisados de novo até a situação mudar.` : "Nada novo e urgente agora. Quem já foi avisado não recebe de novo.";
  }
  const sent = await weeklyStuckNotice(ctx.orgId, { force: true });
  if (!sent) await addRun(ctx.orgId, { key, outcome: "IGNORADO", detail: "Conferido agora: nenhum produto empacado." });
  return sent ? "Lista de empacados enviada para a gestão." : "Nenhum produto empacado agora.";
}

// ------------------------------------------------------------------ 5. Pix ou boleto não pago

async function pixTick(orgId: string, tz: string) {
  const cfg = await automationConfig(orgId, "PIX_PENDENTE");
  if (!isOn(cfg) || !customerHours(tz)) return;
  const rows = await prisma.storePendingOrder.findMany({
    where: { organizationId: orgId, customerId: { not: null }, createdAt: { lte: new Date(Date.now() - cfg.param * HOUR), gte: new Date(Date.now() - 3 * DAY) } },
    take: 30,
  });
  for (const p of rows) {
    const ref = `pix:${p.connectionId}:${p.externalId}`;
    if (await alreadyRan(orgId, ref)) continue;
    if (await prisma.storeOrderLink.count({ where: { connectionId: p.connectionId, externalId: p.externalId } })) continue; // já pago e importado
    const cust = await prisma.customer.findFirst({ where: { id: p.customerId!, organizationId: orgId }, select: { id: true, name: true } });
    if (!cust) continue;
    const vars = await textVars(orgId, { nome: firstName(cust.name), pedido: `#${p.number ?? p.externalId}`, valor: p.totalCents != null ? formatBRL(p.totalCents) : "", ...(p.payUrl ? { link: p.payUrl } : {}) });
    const r = await deliver(orgId, tz, cfg, { key: "PIX_PENDENTE", step: 0, customerId: cust.id, vars, marketing: false, emailType: "ATUALIZACAO_PEDIDO", eventKey: ref });
    await addRun(orgId, { key: "PIX_PENDENTE", outcome: r.outcome, detail: `Pedido #${p.number ?? p.externalId} de ${cust.name}${p.totalCents != null ? ` (${formatBRL(p.totalCents)})` : ""} esperando pagamento há mais de ${plural(cfg.param, "hora", "horas")}. Lembrete: ${r.note}.`, href: r.emailDraftId ? `/mailx/${r.emailDraftId}` : null, customerId: cust.id, emailDraftId: r.emailDraftId, refKey: ref });
  }
}

// ------------------------------------------------------------------ 6. carrinho abandonado

/**
 * Chamado pela integração quando um carrinho vira oportunidade. Programa a 1ª mensagem para depois do tempo
 * escolhido (contado de quando o cliente mexeu no carrinho). Devolve a frase para o histórico da loja.
 */
export async function cartDetected(orgId: string, c: { connectionId: string; cartId: string; customerId: string; customerName: string; productName: string; totalCents: number; recoveryUrl: string | null; at: Date }) {
  const cfg = await automationConfig(orgId, "CARRINHO");
  const ref = `cart:${c.connectionId}:${c.cartId}`;
  if (!isOn(cfg)) {
    await addRun(orgId, { key: "CARRINHO", outcome: "IGNORADO", detail: `${c.customerName} deixou ${c.productName} no carrinho. Automação desligada: ficou só a oportunidade.`, customerId: c.customerId, refKey: `${ref}:off` });
    return "Virou oportunidade (lembrete de carrinho desligado em Automações).";
  }
  const cust = await prisma.customer.findFirst({ where: { id: c.customerId, organizationId: orgId }, select: { marketingAllowed: true, email: true } });
  if (!cust?.email || !cust.marketingAllowed) {
    await addRun(orgId, { key: "CARRINHO", outcome: "IGNORADO", detail: `${c.customerName} deixou ${c.productName} no carrinho, mas não aceitou receber novidades. Ficou só a oportunidade.`, customerId: c.customerId, refKey: `${ref}:sem-permissao` });
    return "Virou oportunidade. Sem e-mail: o cliente não aceitou receber novidades.";
  }
  const dueAt = new Date(Math.max(Date.now(), c.at.getTime() + cfg.param * HOUR));
  await prisma.automationJob.upsert({
    where: { organizationId_refKey: { organizationId: orgId, refKey: `${ref}:0` } },
    create: { organizationId: orgId, key: "CARRINHO", step: 0, customerId: c.customerId, dueAt, refKey: `${ref}:0`, payload: JSON.stringify({ produto: c.productName, totalCents: c.totalCents, link: c.recoveryUrl, since: c.at.toISOString(), ref }) },
    update: {},
  });
  return `Virou oportunidade. O lembrete sai ${cfg.mode === "REGRA" ? "sozinho" : "para Aprovações"} depois de ${plural(cfg.param, "hora", "horas")}, se a pessoa não comprar antes.`;
}

// ------------------------------------------------------------------ 7. boas-vindas

/** Primeira compra confirmada nos últimos 2 dias, de quem aceitou novidades: começa a série. */
async function welcomeTick(orgId: string, tz: string) {
  const cfg = await automationConfig(orgId, "BOAS_VINDAS");
  if (!isOn(cfg) || !customerHours(tz)) return;
  const recent = await prisma.order.findMany({ where: { organizationId: orgId, status: "CONFIRMED", customerId: { not: null }, confirmedAt: { gte: new Date(Date.now() - 2 * DAY) } }, select: { customerId: true }, distinct: ["customerId"], take: 100 });
  for (const { customerId } of recent) {
    const ref = `boas:${customerId}`;
    if (await alreadyRan(orgId, ref)) continue;
    const [count, cust] = await Promise.all([
      prisma.order.count({ where: { organizationId: orgId, customerId, status: "CONFIRMED" } }),
      prisma.customer.findFirst({ where: { id: customerId!, organizationId: orgId }, select: { id: true, name: true, email: true, marketingAllowed: true } }),
    ]);
    if (count !== 1 || !cust?.email || !cust.marketingAllowed) continue;
    const vars = await textVars(orgId, { nome: firstName(cust.name) });
    const r = await deliver(orgId, tz, cfg, { key: "BOAS_VINDAS", step: 0, customerId: cust.id, vars, marketing: true, eventKey: `${ref}:0` });
    let detail = `Primeira compra de ${cust.name}. 1ª mensagem: ${r.note}.`;
    if (r.outcome === "ENVIADO") {
      for (const [step, days] of [[1, 3], [2, 7]] as const)
        await prisma.automationJob.upsert({ where: { organizationId_refKey: { organizationId: orgId, refKey: `${ref}:${step}` } }, create: { organizationId: orgId, key: "BOAS_VINDAS", step, customerId: cust.id, dueAt: new Date(Date.now() + days * DAY), refKey: `${ref}:${step}`, payload: "{}" }, update: {} });
      detail += " As outras duas saem daqui a 3 e 7 dias.";
    }
    await addRun(orgId, { key: "BOAS_VINDAS", outcome: r.outcome, detail, href: r.emailDraftId ? `/mailx/${r.emailDraftId}` : null, customerId: cust.id, emailDraftId: r.emailDraftId, refKey: ref });
  }
}

// ------------------------------------------------------------------ 8. parcela a receber

async function installmentTick(orgId: string, tz: string) {
  const cfg = await automationConfig(orgId, "PARCELA");
  if (!isOn(cfg) || !customerHours(tz)) return;
  const ref = todayKey(tz);
  // só parcelas vencidas há pouco (até 13 dias) ou que vencem dentro do aviso: a loja não recebe uma enxurrada de lembretes antigos
  const rows = await openReceivables(orgId, new Date(Date.now() + (cfg.param + 1) * DAY), new Date(Date.now() - 14 * DAY));
  for (const r of rows) {
    if (!r.customer?.email) continue;
    const days = daysBetween(ref, dateKey(r.dueDate, tz)); // >0 falta; <0 venceu
    const step = days >= 0 && days <= cfg.param ? 0 : days <= -1 && days > -7 ? 1 : days <= -7 && days > -14 ? 2 : -1;
    if (step < 0) continue;
    const key = `parcela:${r.receivableId}:${step}`;
    if (await alreadyRan(orgId, key)) continue;
    const vars = await textVars(orgId, { nome: firstName(r.customer.name), valor: formatBRL(r.amountCents), vencimento: brDate(dateKey(r.dueDate, tz)), pedido: `#${r.number}` });
    const res = await deliver(orgId, tz, cfg, { key: "PARCELA", step, customerId: r.customer.id, vars, marketing: false, orderId: r.orderId, eventKey: key });
    const what = step === 0 ? (days === 0 ? "vence hoje" : `vence em ${brDate(dateKey(r.dueDate, tz))}`) : `venceu em ${brDate(dateKey(r.dueDate, tz))}`;
    await addRun(orgId, { key: "PARCELA", outcome: res.outcome, detail: `Parcela de ${formatBRL(r.amountCents)} de ${r.customer.name} (pedido #${r.number}) ${what}. ${step === 0 ? "Aviso" : "Lembrete de atraso"}: ${res.note}.`, href: res.emailDraftId ? `/mailx/${res.emailDraftId}` : `/vendas/${r.orderId}`, customerId: r.customer.id, emailDraftId: res.emailDraftId, refKey: key });
  }
}

// ------------------------------------------------------------------ mensagens programadas (carrinho, boas-vindas)

async function jobsTick(orgId: string, tz: string) {
  if (!customerHours(tz)) return;
  const jobs = await prisma.automationJob.findMany({ where: { organizationId: orgId, status: "PENDENTE", dueAt: { lte: new Date() } }, orderBy: { dueAt: "asc" }, take: 30 });
  if (!jobs.length) return;
  const configs = await automationConfigs(orgId);
  for (const j of jobs) {
    const flip = await prisma.automationJob.updateMany({ where: { id: j.id, status: "PENDENTE" }, data: { status: "FEITO" } });
    if (flip.count !== 1) continue;
    const key = j.key as AutoId;
    const cfg = configs[key];
    const p = JSON.parse(j.payload || "{}") as { produto?: string; totalCents?: number; link?: string | null; since?: string; ref?: string };
    const cust = await prisma.customer.findFirst({ where: { id: j.customerId, organizationId: orgId }, select: { id: true, name: true } });
    if (!cust) continue;
    if (!isOn(cfg)) {
      await addRun(orgId, { key, outcome: "IGNORADO", detail: `${AUTO_META[key].name} foi desligada: a ${j.step + 1}ª mensagem para ${cust.name} não saiu.`, customerId: cust.id, refKey: j.refKey });
      continue;
    }
    if (key === "CARRINHO") {
      // comprou depois de abandonar o carrinho: não manda lembrete
      const bought = await prisma.order.count({ where: { organizationId: orgId, customerId: cust.id, status: "CONFIRMED", confirmedAt: { gte: p.since ? new Date(p.since) : j.createdAt } } });
      if (bought) {
        await addRun(orgId, { key, outcome: "IGNORADO", detail: `${cust.name} comprou antes da ${j.step + 1}ª mensagem: lembrete cancelado.`, customerId: cust.id, refKey: j.refKey });
        continue;
      }
    }
    const vars = await textVars(orgId, { nome: firstName(cust.name), ...(p.produto ? { produto: p.produto } : {}), ...(p.totalCents != null ? { valor: formatBRL(p.totalCents) } : {}), ...(p.link ? { link: p.link } : {}) });
    const r = await deliver(orgId, tz, cfg, { key, step: j.step, customerId: cust.id, vars, marketing: true, eventKey: j.refKey });
    let detail = key === "CARRINHO" ? `${cust.name} deixou ${p.produto ?? "produtos"}${p.totalCents ? ` (${formatBRL(p.totalCents)})` : ""} no carrinho. ${j.step + 1}ª mensagem: ${r.note}.` : `Boas-vindas de ${cust.name}: ${j.step + 1}ª mensagem ${r.note}.`;
    if (key === "CARRINHO" && j.step === 0 && r.outcome === "ENVIADO" && p.ref) {
      await prisma.automationJob.upsert({ where: { organizationId_refKey: { organizationId: orgId, refKey: `${p.ref}:1` } }, create: { organizationId: orgId, key, step: 1, customerId: cust.id, dueAt: new Date(Date.now() + DAY), refKey: `${p.ref}:1`, payload: j.payload }, update: {} });
      detail += " A 2ª sai 24 horas depois, se não comprar antes.";
    }
    await addRun(orgId, { key, outcome: r.outcome, detail, href: r.emailDraftId ? `/mailx/${r.emailDraftId}` : null, customerId: cust.id, emailDraftId: r.emailDraftId, refKey: j.refKey });
  }
}

// ------------------------------------------------------------------ agendador

/** Tudo o que uma loja tem para fazer nesta rodada. */
export async function runOrgAutomations(orgId: string, tz: string, processScheduled?: (ctx: Ctx) => Promise<unknown[]>) {
  const mails = processScheduled ? (await processScheduled(systemCtx(orgId, tz))).length : 0;
  await checkSilentStore(orgId);
  await jobsTick(orgId, tz);
  await pixTick(orgId, tz);
  await welcomeTick(orgId, tz);
  await installmentTick(orgId, tz);
  await dailyDigestTick(orgId, tz);
  return mails;
}

/**
 * Uma rodada (a cada 10 min pelo agendador do Supabase; uma vez por dia pela Vercel, como reserva).
 * Ordem: lojas virtuais (no máximo uma vez por hora), e-mails agendados, e as automações de cada loja.
 */
export async function runAutomationsTick(budgetMs = 50_000) {
  const began = Date.now();
  const left = () => budgetMs - (Date.now() - began);
  const { runStoreCron } = await import("../stores/engine");
  const { processScheduled } = await import("../services/mailx");
  const stores = await runStoreCron(8_000, { minAgeMs: 55 * 60_000, budgetMs: Math.floor(budgetMs * 0.4) }).catch((e) => (console.error("[automação] lojas", e), { stores: 0, synced: 0 }));
  const orgs = await prisma.organization.findMany({ select: { id: true, timezone: true } });
  let done = 0;
  let mails = 0;
  for (const o of orgs) {
    if (left() < 3_000) break;
    try {
      if (isLocked((await getSubscription(o.id)).status)) continue;
      mails += await runOrgAutomations(o.id, o.timezone, processScheduled);
      done++;
    } catch (e) {
      console.error("[automação] loja não processada", o.id, e);
    }
  }
  return { orgs: orgs.length, processed: done, scheduledMails: mails, stores };
}

export type { DateKey };
