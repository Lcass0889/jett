/**
 * Leituras da Central de agentes: prontidão, qualidade, sugestão de modo, resumo da semana,
 * interesses de compra, respostas recentes e correções. Sempre dentro da organização da sessão.
 */
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { badRequest, notFound } from "../errors";
import { audit } from "../audit/audit";
import { can } from "../auth/permissions";
import { getRules, getSettings } from "../services/settings";
import { listKnowledgeGaps } from "../services/conversations";
import { normalize } from "@/lib/ai-intents";
import { AGENT_IDS, AGENTS, LAB_CHANNEL, withinHours, type AgentId, type AgentMessageMeta, type AgentMode, type AgentsSettings } from "@/lib/agents";
import { getAgents, handoffKeywords } from "./config";

const DAY = 86_400_000;
type Meta = AgentMessageMeta & { intent?: string; review?: { status: "OK" | "EDITED"; suggested?: string; at?: string }; why?: { reason?: string } };
const readMeta = (raw: string): Meta => {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};

export type Quality = { sent: number; drafts: number; evaluated: number; ok: number; corrections7d: number; okRate: number | null };
export type ReadyItem = { label: string; ok: boolean; detail?: string; fix?: { label: string; href: string } };
export type Suggestion = { kind: "PROMOVER" | "RECUAR" | "TESTAR" | "OK" | "FALTA"; text: string; to?: AgentMode };

/** Tudo o que as telas dos agentes precisam, numa leitura. */
export async function agentsPageData(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  const [settings, keywords, org, orgSettings, rules] = await Promise.all([getAgents(ctx.orgId), handoffKeywords(ctx.orgId), prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { timezone: true } }), getSettings(ctx.orgId), getRules(ctx.orgId)]);
  const msgs = await prisma.message.findMany({
    where: { authorType: "AI", meta: { contains: '"agent":"' }, conversation: { organizationId: ctx.orgId } },
    orderBy: { createdAt: "desc" },
    take: 2000,
    select: { id: true, conversationId: true, content: true, meta: true, createdAt: true, conversation: { select: { channel: true, subject: true, contactName: true, customer: { select: { name: true } } } } },
  });
  const rows = msgs.map((m) => ({ ...m, m: readMeta(m.meta) }));

  // qualidade por agente: avaliadas = adequada/corrigida pela equipe, rascunho aprovado (com ou sem edição) ou rejeitado
  const stats = Object.fromEntries(AGENT_IDS.map((id) => [id, { sent: 0, drafts: 0, evaluated: 0, ok: 0, corrections7d: 0, okRate: null }])) as Record<AgentId, Quality>;
  const recent = (d?: string | Date) => !!d && Date.now() - new Date(d).getTime() < 7 * DAY;
  for (const r of rows) {
    const id = r.m.agent;
    if (!id || !stats[id]) continue;
    const st = stats[id];
    if (r.m.draft === "PENDENTE") st.drafts += 1;
    else if (r.m.draft !== "REJEITADA") st.sent += 1;
    if (r.m.draft === "REJEITADA") {
      st.evaluated += 1;
      if (recent(r.createdAt)) st.corrections7d += 1;
    } else if (r.m.review) {
      st.evaluated += 1;
      if (r.m.review.status === "OK") st.ok += 1;
      else if (recent(r.m.review.at ?? r.createdAt)) st.corrections7d += 1;
    }
  }
  for (const id of AGENT_IDS) stats[id].okRate = stats[id].evaluated ? stats[id].ok / stats[id].evaluated : null;
  stats.FORNECEDORES.drafts = await prisma.approvalRequest.count({ where: { organizationId: ctx.orgId, actionType: "RASCUNHO_FORNECEDOR", state: "PENDENTE" } });

  // pergunta do cliente antes de cada resposta (só para as que aparecem na tela)
  const questionOf = async (r: (typeof rows)[number]) =>
    (await prisma.message.findFirst({ where: { conversationId: r.conversationId, authorType: "CUSTOMER", createdAt: { lte: r.createdAt } }, orderBy: { createdAt: "desc" }, select: { content: true } }))?.content ?? "";
  const who = (r: (typeof rows)[number]) => r.conversation.customer?.name ?? r.conversation.contactName ?? r.conversation.subject ?? "Cliente";

  const recentByAgent: Record<string, unknown[]> = {};
  for (const id of AGENT_IDS) {
    const list = rows.filter((r) => r.m.agent === id).slice(0, 5);
    recentByAgent[id] = await Promise.all(
      list.map(async (r) => ({ id: r.id, conversationId: r.conversationId, lab: r.conversation.channel === LAB_CHANNEL, who: who(r), at: r.createdAt, intent: r.m.intent ?? null, content: r.content, question: await questionOf(r), draft: r.m.draft ?? null, review: r.m.review?.status ?? (r.m.original ? "EDITED" : null) })),
    );
  }
  const examplesAnswers = new Set(AGENT_IDS.flatMap((id) => settings.config[id].examples.map((e) => normalize(e.answer))));
  const correctionRows = rows.filter((r) => (r.m.original || r.m.review?.status === "EDITED") && !examplesAnswers.has(normalize(r.m.original ? r.content : (r.m.review?.suggested ?? "")))).slice(0, 20);
  const corrections = await Promise.all(correctionRows.map(async (r) => ({ id: r.id, agent: r.m.agent as AgentId, question: await questionOf(r), answer: r.m.original ? r.content : (r.m.review?.suggested ?? "") })));

  const interestRows = rows.filter((r) => r.m.interest);
  const products = await prisma.product.findMany({ where: { organizationId: ctx.orgId, id: { in: [...new Set(interestRows.map((r) => r.m.interest!.productId))] } }, select: { id: true, name: true, priceCents: true, sku: true } });
  const interests = interestRows.slice(0, 50).map((r) => ({ messageId: r.id, conversationId: r.conversationId, lab: r.conversation.channel === LAB_CHANNEL, who: who(r), at: r.m.interest!.at, state: r.m.interest!.state, product: products.find((p) => p.id === r.m.interest!.productId) ?? null }));

  const readinessAll = Object.fromEntries(await Promise.all(AGENT_IDS.map(async (id) => [id, await readiness(ctx, settings, id, rules, orgSettings.company.businessHours)] as const))) as Record<AgentId, ReadyItem[]>;
  const suggestions = Object.fromEntries(AGENT_IDS.map((id) => [id, suggestion(settings, id, stats[id], readinessAll[id])])) as Record<AgentId, Suggestion>;

  return {
    settings,
    tz: org.timezone,
    insideNow: withinHours(settings, org.timezone),
    stats,
    readiness: readinessAll,
    suggestions,
    week: await weekSummary(ctx.orgId),
    interests,
    recent: recentByAgent,
    corrections,
    supplierDrafts: (await prisma.approvalRequest.findMany({ where: { organizationId: ctx.orgId, actionType: "RASCUNHO_FORNECEDOR" }, orderBy: { createdAt: "desc" }, take: 5 })).map((a) => ({ id: a.id, state: a.state, reason: a.reason, at: a.createdAt, payload: JSON.parse(a.payload) as Record<string, unknown> })),
    handoffKeywords: keywords,
    exchangeDays: rules["policy.exchangeDays"] ?? "7",
    perms: { edit: can(ctx.role, "settings:write"), rules: can(ctx.role, "rules:write"), approvals: can(ctx.role, "approvals:review") },
  };
}
export type AgentsPageData = Awaited<ReturnType<typeof agentsPageData>>;

/** O que cada agente precisa saber para atender bem (cadastros da loja). */
async function readiness(ctx: Ctx, a: AgentsSettings, id: AgentId, rules: Record<string, string>, businessHours: string): Promise<ReadyItem[]> {
  const org = ctx.orgId;
  const kbPay = async () => {
    const kb = await prisma.knowledgeEntry.findMany({ where: { organizationId: org, active: true }, select: { title: true, content: true, keywords: true } });
    return kb.some((k) => /\b(pix|cartao|boleto|pagamento)\b/.test(normalize(`${k.title} ${k.content} ${k.keywords}`)));
  };
  const cfgKnow = { label: "Cadastrar", href: "/configuracoes?tab=conhecimento" };
  const cfgRules = { label: "Ajustar", href: "/configuracoes?tab=regras" };
  switch (id) {
    case "ATENDIMENTO": {
      const [active, pay, gaps] = await Promise.all([prisma.product.count({ where: { organizationId: org, active: true } }), kbPay(), listKnowledgeGaps(ctx).then((g) => g.length)]);
      return [
        { label: "Catálogo com preço e estoque", ok: active > 0, detail: `${active} produtos ativos`, fix: { label: "Abrir estoque", href: "/inventario?tab=produtos" } },
        { label: "Prazo de entrega", ok: !!rules["policy.deliveryDays"]?.trim(), detail: rules["policy.deliveryDays"], fix: cfgRules },
        { label: "Formas de pagamento", ok: pay, fix: cfgKnow },
        { label: "Horário de atendimento", ok: !!businessHours.trim(), detail: businessHours, fix: { label: "Ajustar", href: "/configuracoes?tab=empresa" } },
        { label: "Perguntas que ficaram sem resposta", ok: gaps === 0, detail: gaps ? `${gaps} esperando resposta da loja` : "nenhuma", fix: cfgKnow },
      ];
    }
    case "VENDAS": {
      const lim = a.config[a.routing.DESCONTO].limits;
      const [priced, pay] = await Promise.all([prisma.product.count({ where: { organizationId: org, active: true, priceCents: { gt: 0 } } }), kbPay()]);
      return [
        { label: "Produtos com preço", ok: priced > 0, detail: `${priced} produtos`, fix: { label: "Abrir estoque", href: "/inventario?tab=produtos" } },
        { label: "Regra de desconto que pode oferecer", ok: lim.discountPct > 0, detail: lim.discountPct > 0 ? `${lim.discountPct}% ${lim.discountCondition}` : "nenhuma: todo pedido de desconto vai para aprovação", fix: { label: "Definir", href: `/agentes?agente=${a.routing.DESCONTO}&secao=limites` } },
        { label: "Formas de pagamento", ok: pay, fix: cfgKnow },
      ];
    }
    case "POS_VENDA": {
      const withEmail = await prisma.customer.count({ where: { organizationId: org, email: { not: null } } });
      return [
        { label: "Política de troca", ok: Number(rules["policy.exchangeDays"]) > 0, detail: `${rules["policy.exchangeDays"]} dias`, fix: cfgRules },
        { label: "Consulta de pedido liberada", ok: rules["ai.answerOrderStatus"] !== "false", fix: cfgRules },
        { label: "Clientes com e-mail (para confirmar a identidade)", ok: withEmail > 0, detail: `${withEmail} clientes`, fix: { label: "Abrir clientes", href: "/crm" } },
      ];
    }
    case "FORNECEDORES": {
      const [suppliers, tracked, withMin] = await Promise.all([
        prisma.supplier.count({ where: { organizationId: org } }),
        prisma.product.count({ where: { organizationId: org, active: true, tracksStock: true } }),
        prisma.product.count({ where: { organizationId: org, active: true, tracksStock: true, minQuantity: { gt: 0 } } }),
      ]);
      return [
        { label: "Fornecedores cadastrados", ok: suppliers > 0, detail: `${suppliers} fornecedor(es)`, fix: { label: "Abrir compras", href: "/inventario?tab=compras" } },
        { label: "Estoque mínimo nos produtos", ok: tracked > 0 && withMin === tracked, detail: `${withMin} de ${tracked} produtos com mínimo`, fix: { label: "Abrir estoque", href: "/inventario?tab=produtos" } },
      ];
    }
  }
}

const MIN_SAMPLE = 5;
const PROMOTE_AT = 10;

/** Sugestão de modo com base no que falta cadastrar e nas avaliações. */
function suggestion(a: AgentsSettings, id: AgentId, q: Quality, ready: ReadyItem[]): Suggestion {
  if (id === "FORNECEDORES") return { kind: "OK", text: "Trabalha sempre em rascunho: você aprova cada pedido ao fornecedor." };
  const mode = a.config[id].mode;
  const missing = ready.filter((r) => !r.ok);
  const pct = (x: number | null) => `${Math.round((x ?? 0) * 100)}%`;
  if (mode === "AUTO") {
    if (q.corrections7d >= 3 || (q.okRate !== null && q.evaluated >= MIN_SAMPLE && q.okRate < 0.7))
      return { kind: "RECUAR", to: "RASCUNHO", text: `${q.corrections7d >= 3 ? `${q.corrections7d} respostas corrigidas ou rejeitadas nos últimos 7 dias` : `Só ${pct(q.okRate)} aprovadas sem edição`}. Volte para rascunho enquanto ajusta${missing.length ? `, e cadastre: ${missing[0].label.toLowerCase()}` : ""}.` };
    if (missing.length) return { kind: "FALTA", text: `Responde sozinho, mas falta cadastrar: ${missing.map((m) => m.label.toLowerCase()).join(", ")}. Nesses assuntos ele vai dizer que não sabe.` };
    return { kind: "OK", text: q.evaluated >= MIN_SAMPLE ? `Indo bem: ${pct(q.okRate)} das respostas avaliadas aprovadas sem edição.` : "Responde sozinho. Avalie algumas respostas no Atendimento ou no laboratório para acompanhar a qualidade." };
  }
  if (mode === "RASCUNHO") {
    if (q.evaluated < PROMOTE_AT) return { kind: "TESTAR", text: `Aprove ou corrija mais respostas para a Central saber se ele está pronto (${q.evaluated} de ${PROMOTE_AT}).` };
    if ((q.okRate ?? 0) >= 0.9 && !missing.length) return { kind: "PROMOVER", to: "AUTO", text: `${pct(q.okRate)} das últimas ${q.evaluated} respostas aprovadas sem edição e nada faltando no cadastro. Pode passar para automático.` };
    return { kind: "TESTAR", text: missing.length ? `Antes de soltar no automático, cadastre: ${missing.map((m) => m.label.toLowerCase()).join(", ")}.` : `${pct(q.okRate)} aprovadas sem edição; espere chegar a 90% antes do automático.` };
  }
  return { kind: "OK", text: "Não responde clientes: avisa que uma pessoa vai continuar." };
}

/** Resumo da semana: conversas reais de clientes (o Laboratório fica de fora). */
async function weekSummary(orgId: string) {
  const since = new Date(Date.now() - 7 * DAY);
  const convs = await prisma.conversation.findMany({
    where: { organizationId: orgId, channel: { not: LAB_CHANNEL }, createdAt: { gte: since }, messages: { some: { authorType: "AI" } } },
    select: { status: true, handoffReason: true },
  });
  const handed = (c: { status: string; handoffReason: string | null }) => !!c.handoffReason || c.status === "WAITING_HUMAN" || c.status === "HUMAN";
  const pendentes = await prisma.approvalRequest.count({ where: { organizationId: orgId, state: "PENDENTE", OR: [{ actionType: { in: ["RESPOSTA_RASCUNHO", "RASCUNHO_FORNECEDOR"] } }, { requestedByType: "AI" }] } });
  return { total: convs.length, semPessoa: convs.filter((c) => !handed(c)).length, comEquipe: convs.filter(handed).length, pendentes };
}

/** Equipe confirma (ou não) a venda de um interesse registrado pelo agente de Vendas. */
export async function setInterestState(ctx: Ctx, messageId: string, state: "ABERTA" | "VENDIDA" | "NAO_CONVERTEU") {
  assertCan(ctx, "conversations:write");
  const m = await prisma.message.findFirst({ where: { id: messageId, authorType: "AI", conversation: { organizationId: ctx.orgId } } });
  if (!m) throw notFound("Interesse de compra");
  const meta = readMeta(m.meta);
  if (!meta.interest) throw badRequest("Esta resposta não registrou interesse de compra.");
  meta.interest = { ...meta.interest, state };
  await prisma.message.update({ where: { id: m.id }, data: { meta: JSON.stringify(meta) } });
  await audit(prisma, ctx, "agente.interesse", "Message", m.id, { estado: state, agente: AGENTS.VENDAS.name });
}
