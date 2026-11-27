/**
 * Direitos do titular (LGPD art. 18): pedidos de privacidade, exportação dos dados de um cliente e anonimização.
 * - Pedidos chegam pelo formulário público (/privacidade/<loja>) ou são registrados pela equipe.
 * - Exportar: gestores e administradores; o arquivo contém só dados do titular (sem custos ou dados internos de outros).
 * - Anonimizar: somente administradores, irreversível. Pedidos e valores de vendas são mantidos para obrigações legais
 *   (fiscais/contábeis), mas desvinculados de nome, e-mail, telefone e conteúdo de mensagens.
 */
import { z } from "zod";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, notFound } from "../errors";
import { hit } from "../rate-limit";
import { nextNumber } from "./sales";
import { privacyInfo } from "./public-chat";

export const PRIVACY_TYPES = ["ACESSO", "CORRECAO", "EXCLUSAO", "REVOGAR_MARKETING", "OUTRO"] as const;
const RESPONSE_DAYS = 15;
const REDACTED = "[removido a pedido do titular]";

// ---------------------------------------------------------------- pedido público

export const publicRequestInput = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  phone: z.string().trim().max(30).regex(/^[\d\s()+-]*$/, "Telefone inválido").optional().or(z.literal("")),
  type: z.enum(PRIVACY_TYPES),
  details: z.string().trim().max(2000).optional().or(z.literal("")),
  website: z.string().max(200).optional(), // armadilha para robôs
});

/** Registra o pedido e avisa a equipe. Não confirma se o e-mail é cliente (resposta sempre igual). */
export async function createPublicPrivacyRequest(slug: string, raw: unknown, ip: string) {
  await privacyInfo(slug); // 404 se a loja não existe
  const org = await prisma.organization.findUniqueOrThrow({ where: { slug } });
  const i = publicRequestInput.parse(raw);
  if (i.website) throw badRequest("Não foi possível registrar o pedido.");
  if (!hit(`privacy:ip:${ip}`, 5, 60 * 60_000)) throw new AppError(429, "Muitos pedidos a partir desta rede. Tente mais tarde.", "LIMITE");
  const r = await prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, org.id, "privacy", 0);
    const req = await tx.privacyRequest.create({
      data: { organizationId: org.id, number, name: i.name, email: i.email, phone: i.phone || null, type: i.type, details: i.details || null, dueAt: new Date(Date.now() + RESPONSE_DAYS * 86_400_000) },
    });
    await audit(tx, { orgId: org.id, userId: null, actorType: "CUSTOMER" }, "privacidade.pedido", "PrivacyRequest", req.id, { tipo: i.type });
    await notify(tx, org.id, { type: "PRIVACIDADE", title: `Pedido de privacidade nº ${number}`, body: `${TYPE_LABEL[i.type]} — responder até ${RESPONSE_DAYS} dias.`, entityType: "PrivacyRequest", entityId: req.id, href: "/configuracoes?tab=privacidade" });
    return req;
  });
  return { number: r.number, responseDays: RESPONSE_DAYS };
}

export const TYPE_LABEL: Record<string, string> = {
  ACESSO: "Acesso aos meus dados",
  CORRECAO: "Correção de dados",
  EXCLUSAO: "Exclusão dos meus dados",
  REVOGAR_MARKETING: "Parar de receber marketing",
  OUTRO: "Outro assunto",
};

// ---------------------------------------------------------------- equipe

export async function listPrivacyRequests(ctx: Ctx) {
  assertCan(ctx, "privacy:manage");
  const rows = await prisma.privacyRequest.findMany({ where: { organizationId: ctx.orgId }, orderBy: [{ status: "asc" }, { dueAt: "asc" }], take: 200 });
  const emails = [...new Set(rows.map((r) => r.email))];
  const customers = await prisma.customer.findMany({ where: { organizationId: ctx.orgId, email: { in: emails } }, select: { id: true, name: true, email: true } });
  return rows.map((r) => ({ ...r, candidates: customers.filter((c) => c.email === r.email) }));
}

export const updateRequestInput = z.object({
  status: z.enum(["ABERTO", "EM_ANDAMENTO", "CONCLUIDO", "RECUSADO"]).optional(),
  customerId: z.string().nullable().optional(),
  identityChecked: z.boolean().optional(),
  resolution: z.string().trim().max(2000).optional(),
});

export async function updatePrivacyRequest(ctx: Ctx, id: string, raw: z.input<typeof updateRequestInput>) {
  assertCan(ctx, "privacy:manage");
  const i = updateRequestInput.parse(raw);
  const req = await prisma.privacyRequest.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!req) throw notFound("Pedido");
  if (i.customerId) {
    const c = await prisma.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
    if (!c) throw notFound("Cliente");
  }
  const closing = i.status === "CONCLUIDO" || i.status === "RECUSADO";
  if (closing && !(i.resolution ?? req.resolution)) throw badRequest("Descreva a resposta dada ao titular antes de encerrar.");
  const upd = await prisma.privacyRequest.update({
    where: { id },
    data: {
      ...(i.status ? { status: i.status } : {}),
      ...(i.customerId !== undefined ? { customerId: i.customerId } : {}),
      ...(i.identityChecked !== undefined ? { identityChecked: i.identityChecked } : {}),
      ...(i.resolution !== undefined ? { resolution: i.resolution } : {}),
      ...(closing ? { resolvedAt: new Date(), resolvedById: ctx.userId } : {}),
    },
  });
  await audit(prisma, ctx, "privacidade.atualizar", "PrivacyRequest", id, { status: upd.status, identidadeConferida: upd.identityChecked });
  return upd;
}

// ---------------------------------------------------------------- exportação

/** Todos os dados pessoais do cliente nesta organização, em formato legível por máquina (JSON). */
export async function exportCustomerData(ctx: Ctx, customerId: string) {
  assertCan(ctx, "privacy:manage", "Somente gestores e administradores exportam dados de clientes.");
  const c = await prisma.customer.findFirst({ where: { id: customerId, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
  const convWhere = { organizationId: ctx.orgId, OR: [{ customerId: c.id }, ...(c.email ? [{ contactEmail: c.email }] : [])] };
  const [orders, conversations, tickets, satisfaction, emails, tasks, quotes] = await Promise.all([
    prisma.order.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, include: { items: { select: { skuSnapshot: true, nameSnapshot: true, quantity: true, unitPriceCents: true, totalCents: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.conversation.findMany({ where: convWhere, include: { messages: { where: { authorType: { in: ["CUSTOMER", "AI", "AGENT"] } }, orderBy: { createdAt: "asc" }, select: { authorType: true, content: true, createdAt: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.supportTicket.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, select: { number: true, type: true, status: true, description: true, resolution: true, createdAt: true } }),
    prisma.satisfactionResponse.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, select: { score: true, comment: true, createdAt: true } }),
    prisma.emailDraft.findMany({ where: { organizationId: ctx.orgId, customerId: c.id, state: "ENVIADO" }, select: { subject: true, body: true, toEmail: true, type: true, marketing: true, updatedAt: true } }),
    prisma.followUpTask.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, select: { title: true, status: true, createdAt: true } }),
    prisma.quote.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, select: { number: true, state: true, items: true, createdAt: true } }),
  ]);
  await audit(prisma, ctx, "privacidade.exportar", "Customer", c.id, {});
  return {
    geradoEm: new Date().toISOString(),
    controlador: org.name,
    observacao: "Dados pessoais tratados por esta empresa no sistema de atendimento e vendas. Valores em centavos de real.",
    titular: { nome: c.name, tipo: c.type, empresa: c.companyName, email: c.email, telefone: c.phone, canalPreferido: c.preferredChannel, cadastradoEm: c.createdAt, ativo: c.active },
    consentimentos: { marketingPermitido: c.marketingAllowed, marketingAtualizadoEm: c.marketingUpdatedAt },
    pedidos: orders.map((o) => ({ numero: o.number, data: o.createdAt, situacao: o.status, entrega: o.fulfillmentStatus, canal: o.channel, formaPagamento: o.paymentMethod, totalCentavos: o.totalCents, itens: o.items })),
    conversas: conversations.map((v) => ({
      canal: v.channel,
      iniciadaEm: v.createdAt,
      contatoInformado: v.contactName ? { nome: v.contactName, email: v.contactEmail, telefone: v.contactPhone } : null,
      aceiteAvisoPrivacidade: v.consentAt ? { em: v.consentAt, versao: v.consentVersion } : null,
      mensagens: v.messages.map((m) => ({ autor: m.authorType === "CUSTOMER" ? "titular" : m.authorType === "AI" ? "assistente virtual" : "equipe", data: m.createdAt, texto: m.content })),
    })),
    solicitacoes: tickets,
    avaliacoes: satisfaction,
    emailsEnviados: emails,
    acompanhamentos: tasks,
    orcamentos: quotes,
  };
}

// ---------------------------------------------------------------- anonimização

export async function anonymizeCustomer(ctx: Ctx, customerId: string, confirmName: string) {
  assertCan(ctx, "privacy:erase", "Somente administradores anonimizam dados de clientes.");
  const c = await prisma.customer.findFirst({ where: { id: customerId, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  if (c.name.startsWith("Cliente anonimizado")) throw badRequest("Este cliente já foi anonimizado.");
  if (confirmName.trim() !== c.name.trim()) throw badRequest("Para confirmar, digite o nome do cliente exatamente como aparece no cadastro.");
  const label = `Cliente anonimizado ${c.id.slice(-6).toUpperCase()}`;
  const counts = await prisma.$transaction(async (tx) => {
    const convs = await tx.conversation.findMany({ where: { organizationId: ctx.orgId, OR: [{ customerId: c.id }, ...(c.email ? [{ contactEmail: c.email }] : [])] }, select: { id: true } });
    const convIds = convs.map((v) => v.id);
    const msgs = await tx.message.updateMany({ where: { conversationId: { in: convIds }, authorType: { in: ["CUSTOMER", "AI", "AGENT"] } }, data: { content: REDACTED, sourceRefs: "[]", meta: "{}" } });
    await tx.conversation.updateMany({
      where: { id: { in: convIds } },
      data: { subject: "Conversa anonimizada", contactName: null, contactEmail: null, contactPhone: null, handoffReason: null, publicTokenHash: null, verifyCodeHash: null, verifyCustomerId: null },
    });
    const drafts = await tx.emailDraft.findMany({ where: { organizationId: ctx.orgId, customerId: c.id }, select: { id: true } });
    await tx.emailDraft.updateMany({ where: { id: { in: drafts.map((d) => d.id) } }, data: { toEmail: null, subject: REDACTED, body: REDACTED } });
    await tx.emailDispatch.updateMany({ where: { emailDraftId: { in: drafts.map((d) => d.id) } }, data: { recipientEmail: null, detail: null } });
    await tx.supportTicket.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { description: REDACTED, resolution: null } });
    await tx.satisfactionResponse.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { comment: null } });
    await tx.followUpTask.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { title: "Acompanhamento (anonimizado)", description: null } });
    await tx.opportunity.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { title: "Oportunidade (anonimizada)" } });
    await tx.quote.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { notes: null } });
    await tx.order.updateMany({ where: { organizationId: ctx.orgId, customerId: c.id }, data: { notes: null } });
    await tx.customer.update({
      where: { id: c.id },
      data: { name: label, companyName: null, email: null, phone: null, notes: null, manualTags: "", marketingAllowed: false, marketingUpdatedAt: new Date(), active: false },
    });
    // pedidos de privacidade do mesmo titular continuam como registro de cumprimento, sem os contatos
    await tx.privacyRequest.updateMany({ where: { organizationId: ctx.orgId, OR: [{ customerId: c.id }, ...(c.email ? [{ email: c.email }] : [])] }, data: { name: label, email: "anonimizado", phone: null, details: null } });
    await audit(tx, ctx, "privacidade.anonimizar", "Customer", c.id, { conversas: convIds.length, mensagens: msgs.count, emails: drafts.length });
    return { conversations: convIds.length, messages: msgs.count, emails: drafts.length };
  });
  return { label, ...counts };
}
