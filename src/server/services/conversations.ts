import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { CONVERSATION_CHANNELS } from "@/lib/constants";
import { agentRespond } from "../agents/engine";
import { requestApproval } from "./approvals";
import { AGENTS, LAB_CHANNEL, type HoursSimulation } from "@/lib/agents";
import { computeTags, customerAggregates } from "./segments";
import { getSettings } from "./settings";

const TAB_FILTER: Record<string, Prisma.ConversationWhereInput> = {
  todos: {},
  ia: { status: "AI" },
  humano: { status: { in: ["WAITING_HUMAN", "HUMAN"] } },
  resolvidos: { status: "RESOLVED" },
};

export async function listConversations(ctx: Ctx, f: { tab?: string; q?: string }) {
  assertCan(ctx, "conversations:write");
  // conversas de teste do Laboratório dos agentes ficam fora do Atendimento
  const where: Prisma.ConversationWhereInput = { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, ...(TAB_FILTER[f.tab ?? "todos"] ?? {}) };
  const q = f.q?.trim();
  if (q)
    where.OR = [
      { subject: { contains: q, mode: "insensitive" } },
      { customer: { name: { contains: q, mode: "insensitive" } } },
      { contactName: { contains: q, mode: "insensitive" } },
      { contactEmail: { contains: q, mode: "insensitive" } },
      { contactPhone: { contains: q, mode: "insensitive" } },
      // o texto de qualquer mensagem da conversa (não só a última)
      { messages: { some: { content: { contains: q, mode: "insensitive" } } } },
    ];
  const [items, counts] = await Promise.all([
    prisma.conversation.findMany({ where, omit: { publicTokenHash: true }, include: { customer: { select: { id: true, name: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { updatedAt: "desc" }, take: 200 }),
    prisma.conversation.groupBy({ by: ["status"], where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL } }, _count: { _all: true } }),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x.status, x._count._all]));
  return {
    items,
    counts: { todos: Object.values(c).reduce((a, b) => a + b, 0), ia: c.AI ?? 0, humano: (c.WAITING_HUMAN ?? 0) + (c.HUMAN ?? 0), resolvidos: c.RESOLVED ?? 0 },
  };
}

const digitsOf = (s: string) => s.replace(/\D/g, "");

/** Cliente já cadastrado com o mesmo e-mail ou telefone (compara os 8 últimos dígitos, que cobrem DDD/+55 diferentes). */
export async function findCustomerByContact(orgId: string, email: string | null, phone: string | null) {
  if (email) {
    const byEmail = await prisma.customer.findFirst({ where: { organizationId: orgId, email: { equals: email, mode: "insensitive" } }, select: { id: true, name: true } });
    if (byEmail) return byEmail;
  }
  const tail = phone ? digitsOf(phone).slice(-8) : "";
  if (tail.length < 8) return null;
  const withPhone = await prisma.customer.findMany({ where: { organizationId: orgId, phone: { contains: tail.slice(-4) } }, select: { id: true, name: true, phone: true } });
  const hit = withPhone.find((x) => digitsOf(x.phone ?? "").endsWith(tail));
  return hit ? { id: hit.id, name: hit.name } : null;
}

export async function getConversation(ctx: Ctx, id: string) {
  assertCan(ctx, "conversations:write");
  const found = await prisma.conversation.findFirst({ where: { id, organizationId: ctx.orgId }, include: { customer: true, messages: { orderBy: { createdAt: "asc" } } } });
  if (!found) throw notFound("Conversa");
  const { publicTokenHash, ...c } = found; // o hash do token do visitante nunca vai para a tela
  const matchingCustomer = !c.customerId ? await findCustomerByContact(ctx.orgId, c.contactEmail, c.contactPhone) : null;
  const autoRegistered = !!c.customerId && c.messages.some((m) => m.authorType === "SYSTEM" && m.content.startsWith("Contato cadastrado automaticamente"));
  const userIds = [...new Set([c.assignedUserId, ...c.messages.map((m) => m.authorId)].filter(Boolean))] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const [orders, tickets] = c.customerId
    ? await Promise.all([
        prisma.order.findMany({ where: { organizationId: ctx.orgId, customerId: c.customerId, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, take: 5 }),
        prisma.supportTicket.findMany({ where: { organizationId: ctx.orgId, customerId: c.customerId, status: { not: "ENCERRADA" } } }),
      ])
    : [[], []];
  let stats: { orders: number; totalCents: number; lastPurchase: Date | null; tags: string[] } | null = null;
  if (c.customer) {
    const [aggs, settings] = await Promise.all([customerAggregates(ctx.orgId, [c.customer.id]), getSettings(ctx.orgId)]);
    const agg = aggs.get(c.customer.id);
    stats = { orders: agg?.orders ?? 0, totalCents: agg?.totalCents ?? 0, lastPurchase: agg?.lastPurchase ?? null, tags: computeTags(c.customer, agg, settings.crm) };
  }
  const parse = <T,>(raw: string, fallback: T): T => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    ...c,
    isPublicChat: !!publicTokenHash,
    matchingCustomer,
    autoRegistered,
    messages: c.messages.map((m) => ({ ...m, sourceRefs: parse<{ type: string; label: string; href?: string }[]>(m.sourceRefs, []), meta: parse<Record<string, unknown>>(m.meta, {}) })),
    userNames: Object.fromEntries(users.map((u) => [u.id, u.name])),
    orders,
    tickets,
    stats,
  };
}

export const newConversationInput = z.object({
  customerId: z.string().nullable().optional(),
  channel: z.enum(CONVERSATION_CHANNELS),
  subject: z.string().trim().max(120).optional(),
  firstMessage: z.string().trim().max(2000).optional(),
});

export async function createConversation(ctx: Ctx, raw: z.input<typeof newConversationInput>) {
  assertCan(ctx, "conversations:write");
  const i = newConversationInput.parse(raw);
  if (i.customerId) {
    const c = await prisma.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
    if (!c) throw notFound("Cliente");
  }
  const conv = await prisma.conversation.create({
    data: { organizationId: ctx.orgId, customerId: i.customerId ?? null, channel: i.channel, subject: i.subject || (i.firstMessage ? i.firstMessage.slice(0, 60) : "Nova conversa"), verifiedCustomer: !!i.customerId },
  });
  await audit(prisma, ctx, "conversa.criar", "Conversation", conv.id, { canal: i.channel });
  if (i.firstMessage) await postCustomerMessage(ctx.orgId, conv.id, i.firstMessage);
  return conv;
}

/**
 * Mensagem do cliente (simulada no MVP). Se a conversa estiver com a IA, o orquestrador responde.
 * Conversa resolvida que recebe nova mensagem é reaberta para a IA.
 */
export async function postCustomerMessage(orgId: string, conversationId: string, content: string, opts: { simulate?: HoursSimulation } = {}) {
  const text = content.trim();
  if (!text) throw badRequest("Mensagem vazia.");
  if (text.length > 2000) throw badRequest("Mensagem muito longa.");
  const conv = await prisma.conversation.findFirst({ where: { id: conversationId, organizationId: orgId } });
  if (!conv) throw notFound("Conversa");
  const customerMsg = await prisma.message.create({ data: { conversationId, authorType: "CUSTOMER", content: text } });
  let status = conv.status;
  if (status === "RESOLVED") {
    status = "AI";
    await prisma.conversation.update({ where: { id: conversationId }, data: { status: "AI", resolutionMode: null, resolvedAt: null } });
  }
  if (status !== "AI") {
    await prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    return { replied: false };
  }
  // os agentes decidem quem responde e como; as consultas continuam com a IA real
  const r = await agentRespond(orgId, conv, text, { simulate: conv.channel === LAB_CHANNEL ? opts.simulate : undefined });
  // tentativa de mudar as regras por mensagem: selo na mensagem do cliente (a IA ignorou)
  if (r.injection) await prisma.message.update({ where: { id: customerMsg.id }, data: { meta: JSON.stringify({ flags: ["INJECAO"] }) } });
  const draft = r.meta.draft === "PENDENTE";
  const aiMsg = await prisma.message.create({
    data: {
      conversationId,
      authorType: "AI",
      content: r.reply,
      sourceRefs: JSON.stringify(r.sources),
      meta: JSON.stringify({
        intent: r.intent,
        injection: r.injection,
        providerError: !!r.providerError,
        why: { reason: r.why.reason, missing: r.why.missing },
        ...r.meta,
        // pergunta sem resposta: aparece em Configurações → Base de conhecimento até alguém cadastrar ou ignorar
        ...(r.why.gap ? { gap: "ABERTA", question: text.slice(0, 300) } : {}),
      }),
    },
  });
  const aiCtx = { orgId, userId: null, role: null, actorType: "AI" as const, tz: "America/Sao_Paulo" };
  const who = r.meta.agent ? AGENTS[r.meta.agent].name : "IA";
  const isLab = conv.channel === LAB_CHANNEL;
  if (draft) {
    // rascunho: o cliente só vê depois que alguém aprovar (o chat do site esconde rascunhos)
    await requestApproval(aiCtx, {
      actionType: "RESPOSTA_RASCUNHO",
      payload: { conversationId, messageId: aiMsg.id, text: r.reply, agent: r.meta.agent ?? null, lab: isLab },
      reason: r.why.reason.includes("frase proibida") ? `A resposta de ${who} tinha uma frase proibida pela loja.` : `${who} está em modo rascunho: a resposta só vai ao cliente depois de aprovada.`,
      entityType: "Conversation",
      entityId: conversationId,
    });
  }
  if (r.meta.interest) {
    await notify(prisma, orgId, { type: "ATENDIMENTO", title: isLab ? "Interesse de compra (teste)" : "Interesse de compra", body: r.reply.slice(0, 160), entityType: "Conversation", entityId: conversationId, href: isLab ? `/agentes?tab=laboratorio&c=${conversationId}` : `/atendimento?c=${conversationId}` });
  }
  const data: Prisma.ConversationUpdateInput = draft ? {} : { firstResponseAt: conv.firstResponseAt ?? new Date() };
  if (r.handoff) {
    data.status = "WAITING_HUMAN";
    data.handoffReason = r.handoff;
    await prisma.message.create({ data: { conversationId, authorType: "SYSTEM", content: `Encaminhado para humano: ${r.handoff}` } });
    await notify(prisma, orgId, { type: "ATENDIMENTO", title: isLab ? "Conversa de teste aguardando humano" : "Conversa aguardando humano", body: r.handoff, entityType: "Conversation", entityId: conversationId, href: isLab ? `/agentes?tab=laboratorio&c=${conversationId}` : `/atendimento?c=${conversationId}` });
    await audit(prisma, aiCtx, "ia.encaminhar", "Conversation", conversationId, { motivo: r.handoff });
  }
  await prisma.conversation.update({ where: { id: conversationId }, data: { ...data, updatedAt: new Date() } });
  await audit(prisma, aiCtx, "ia.responder", "Conversation", conversationId, { intencao: r.intent, agente: r.meta.agent ?? null, rascunho: draft, fontes: r.sources.map((s) => s.type) });
  return { replied: true, handoff: r.handoff, draft };
}

export async function agentAction(ctx: Ctx, id: string, action: "assumir" | "devolver" | "encerrar" | "responder" | "vincular" | "cadastrar", payload: { content?: string; customerId?: string } = {}) {
  assertCan(ctx, "conversations:write");
  const c = await prisma.conversation.findFirst({ where: { id, organizationId: ctx.orgId }, include: { messages: { select: { authorType: true } } } });
  if (!c) throw notFound("Conversa");
  const name = ctx.userName ?? "Atendente";
  if (action === "assumir") {
    await prisma.conversation.update({ where: { id }, data: { status: "HUMAN", assignedUserId: ctx.userId } });
    await prisma.message.create({ data: { conversationId: id, authorType: "SYSTEM", content: `Atendimento assumido por ${name}.` } });
  } else if (action === "devolver") {
    if (c.status === "RESOLVED") throw badRequest("Conversa encerrada.");
    await prisma.conversation.update({ where: { id }, data: { status: "AI", assignedUserId: null } });
    await prisma.message.create({ data: { conversationId: id, authorType: "SYSTEM", content: `Conversa devolvida à IA por ${name}.` } });
  } else if (action === "encerrar") {
    if (c.status === "RESOLVED") return;
    const humanTouched = c.messages.some((m) => m.authorType === "AGENT") || !!c.handoffReason;
    await prisma.conversation.update({ where: { id }, data: { status: "RESOLVED", resolvedAt: new Date(), resolutionMode: humanTouched ? "HUMAN" : "AI_ONLY" } });
    await prisma.message.create({ data: { conversationId: id, authorType: "SYSTEM", content: `Conversa encerrada por ${name}.` } });
  } else if (action === "responder") {
    const text = (payload.content ?? "").trim();
    if (!text) throw badRequest("Escreva a resposta.");
    if (text.length > 4000) throw badRequest("Resposta muito longa.");
    await prisma.message.create({ data: { conversationId: id, authorType: "AGENT", authorId: ctx.userId, content: text } });
    await prisma.conversation.update({ where: { id }, data: { status: c.status === "RESOLVED" ? "HUMAN" : c.status === "AI" || c.status === "WAITING_HUMAN" ? "HUMAN" : c.status, assignedUserId: ctx.userId, firstResponseAt: c.firstResponseAt ?? new Date() } });
  } else if (action === "cadastrar") {
    // cria um cliente NOVO a partir do contato do chat do site; se o e-mail já existe, exige verificação e "vincular"
    if (c.customerId) throw badRequest("A conversa já tem cliente vinculado.");
    if (!c.contactName) throw badRequest("A conversa não tem dados de contato.");
    if (await findCustomerByContact(ctx.orgId, c.contactEmail, c.contactPhone))
      throw badRequest("Já existe um cliente com esse e-mail ou telefone. Confirme a identidade e use “Vincular e verificar”.");
    const cust = await prisma.customer.create({
      data: { organizationId: ctx.orgId, name: c.contactName, email: c.contactEmail, phone: c.contactPhone, preferredChannel: "EMAIL", marketingAllowed: false, notes: "Cadastrado a partir do chat do site." },
    });
    // cliente recém-criado não tem pedidos anteriores: vincular como verificado não expõe dados de terceiros
    await prisma.conversation.update({ where: { id }, data: { customerId: cust.id, verifiedCustomer: true } });
    await prisma.message.create({ data: { conversationId: id, authorType: "SYSTEM", content: `Contato cadastrado como cliente por ${name}.` } });
    await audit(prisma, ctx, "cliente.criar", "Customer", cust.id, { origem: "chat_site" });
  } else if (action === "vincular") {
    const cust = await prisma.customer.findFirst({ where: { id: payload.customerId ?? "", organizationId: ctx.orgId } });
    if (!cust) throw notFound("Cliente");
    await prisma.conversation.update({ where: { id }, data: { customerId: cust.id, verifiedCustomer: true } });
    await prisma.message.create({ data: { conversationId: id, authorType: "SYSTEM", content: `Cliente identificado e verificado por ${name}.` } });
  }
  await audit(prisma, ctx, `conversa.${action}`, "Conversation", id, {});
}

// ------------------------------------------------------------------ qualidade da IA

type MsgMeta = Record<string, unknown> & { review?: { status: "OK" | "EDITED"; by: string; byId: string | null; at: string; suggested?: string }; gap?: "ABERTA" | "RESOLVIDA" | "IGNORADA"; question?: string };
const readMeta = (raw: string): MsgMeta => {
  try {
    return JSON.parse(raw || "{}") as MsgMeta;
  } catch {
    return {};
  }
};

/** Equipe avalia uma resposta da IA: adequada (sem texto) ou corrigida (guarda como deveria ter sido; a mensagem enviada não muda). */
export async function reviewAiMessage(ctx: Ctx, conversationId: string, messageId: string, suggested: string | null) {
  assertCan(ctx, "conversations:write");
  const m = await prisma.message.findFirst({ where: { id: messageId, conversationId, authorType: "AI", conversation: { organizationId: ctx.orgId } } });
  if (!m) throw notFound("Resposta da IA");
  const meta = readMeta(m.meta);
  if (meta.review) throw badRequest("Esta resposta já foi avaliada.");
  const t = (suggested ?? "").trim();
  if (t.length > 2000) throw badRequest("Texto muito longo.");
  const edited = !!t && t !== m.content.trim();
  meta.review = { status: edited ? "EDITED" : "OK", by: ctx.userName ?? "Equipe", byId: ctx.userId, at: new Date().toISOString(), ...(edited ? { suggested: t } : {}) };
  await prisma.message.update({ where: { id: m.id }, data: { meta: JSON.stringify(meta) } });
  await audit(prisma, ctx, edited ? "ia.corrigir" : "ia.avaliar", "Message", m.id, { conversa: conversationId });
  return meta.review;
}

/** Perguntas que a IA não soube responder (ainda abertas). */
export async function listKnowledgeGaps(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.message.findMany({
    where: { authorType: "AI", meta: { contains: '"gap":"ABERTA"' }, conversation: { organizationId: ctx.orgId } },
    select: { id: true, conversationId: true, meta: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((r) => ({ id: r.id, conversationId: r.conversationId, question: readMeta(r.meta).question ?? "", at: r.createdAt }));
}

/** Pergunta sem resposta: resolvida (virou entrada na base) ou ignorada. */
export async function closeKnowledgeGap(ctx: Ctx, messageId: string, status: "RESOLVIDA" | "IGNORADA") {
  assertCan(ctx, "knowledge:write", "Somente gestores e administradores cuidam da base de conhecimento.");
  const m = await prisma.message.findFirst({ where: { id: messageId, authorType: "AI", conversation: { organizationId: ctx.orgId } } });
  if (!m) throw notFound("Pergunta");
  const meta = readMeta(m.meta);
  if (meta.gap !== "ABERTA") return;
  meta.gap = status;
  await prisma.message.update({ where: { id: m.id }, data: { meta: JSON.stringify(meta) } });
  await audit(prisma, ctx, status === "RESOLVIDA" ? "ia.lacuna_resolvida" : "ia.lacuna_ignorada", "Message", m.id, { pergunta: (meta.question ?? "").slice(0, 80) });
}

/** Respostas da IA avaliadas pela equipe no período: quantas foram adequadas sem correção. */
export async function aiReviewStats(orgId: string, from: Date, to: Date) {
  const rows = await prisma.message.findMany({
    where: { authorType: "AI", meta: { contains: '"review":' }, createdAt: { gte: from, lte: to }, conversation: { organizationId: orgId, channel: { not: LAB_CHANNEL } } },
    select: { meta: true },
  });
  const reviews = rows.map((r) => readMeta(r.meta).review).filter(Boolean);
  return { reviewed: reviews.length, ok: reviews.filter((x) => x!.status === "OK").length };
}
