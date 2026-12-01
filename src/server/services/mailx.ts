import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { badRequest, conflict, notFound } from "../errors";
import { EMAIL_TYPES, MARKETING_EMAIL_TYPES, FULFILLMENT_LABEL } from "@/lib/constants";
import { EMAIL_TEMPLATES, fillTemplate } from "@/lib/email-templates";
import { formatBRL } from "@/lib/money";
import { getMailAdapterForOrg, type MailResult } from "../mail/adapter";
import { unsubscribeUrl } from "../mail/unsubscribe";
import { requestApproval } from "./approvals";
import { getSettings } from "./settings";
import { segmentCustomers, segmentSchema, type Segment } from "./segments";

// ---------------------------------------------------------------- rascunhos

async function renderFor(tx: Tx, orgId: string, type: string, customerId: string | null, orderId: string | null, productName?: string) {
  const t = EMAIL_TEMPLATES[type] ?? { subject: "Mensagem", body: "Olá, {{cliente}}!\n\n" };
  const [c, o, settings, org] = await Promise.all([
    customerId ? tx.customer.findUnique({ where: { id: customerId } }) : null,
    orderId ? tx.order.findUnique({ where: { id: orderId }, include: { items: true } }) : null,
    getSettings(orgId, tx),
    tx.organization.findUniqueOrThrow({ where: { id: orgId } }),
  ]);
  const vars: Record<string, string> = {
    cliente: c?.name.split(" ")[0] ?? "cliente",
    pedido: o ? String(o.number) : "—",
    itens: o ? o.items.map((i) => `• ${i.quantity}× ${i.nameSnapshot} — ${formatBRL(i.totalCents)}`).join("\n") : "—",
    total: o ? formatBRL(o.totalCents) : "—",
    status: o ? FULFILLMENT_LABEL[o.fulfillmentStatus] ?? o.fulfillmentStatus : "—",
    empresa: settings.company.displayName || org.name,
    produto: productName ?? "nossos produtos",
  };
  return { subject: fillTemplate(t.subject, vars), body: fillTemplate(t.body, vars), toEmail: c?.email ?? null };
}

/** Cria rascunho dentro de uma transação. Com eventKey, é idempotente (não duplica por evento). */
export async function createEmailDraftTx(
  tx: Tx,
  ctx: Ctx,
  i: { customerId: string | null; orderId: string | null; type: string; eventKey?: string; subject?: string; body?: string; createdByAi?: boolean; campaignId?: string | null; marketing?: boolean },
) {
  if (i.eventKey) {
    const existing = await tx.emailDraft.findUnique({ where: { organizationId_eventKey: { organizationId: ctx.orgId, eventKey: i.eventKey } } });
    if (existing) return existing;
  }
  if (i.customerId) {
    const c = await tx.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
    if (!c) throw notFound("Cliente");
  }
  if (i.orderId) {
    const o = await tx.order.findFirst({ where: { id: i.orderId, organizationId: ctx.orgId } });
    if (!o) throw notFound("Pedido");
    if (i.customerId && o.customerId !== i.customerId) throw badRequest("O pedido não pertence a este cliente.");
  }
  const r = await renderFor(tx, ctx.orgId, i.type, i.customerId, i.orderId);
  const draft = await tx.emailDraft.create({
    data: {
      organizationId: ctx.orgId,
      customerId: i.customerId,
      orderId: i.orderId,
      campaignId: i.campaignId ?? null,
      type: i.type,
      // tipos promocionais são sempre marketing; automações de novidade (carrinho, boas-vindas) também marcam
      marketing: MARKETING_EMAIL_TYPES.has(i.type) || i.marketing === true,
      toEmail: r.toEmail,
      subject: i.subject ?? r.subject,
      body: i.body ?? r.body,
      createdById: ctx.userId,
      createdByAi: !!i.createdByAi,
      eventKey: i.eventKey ?? null,
    },
  });
  await audit(tx, ctx, "email.rascunho", "EmailDraft", draft.id, { tipo: i.type, evento: i.eventKey ?? null });
  return draft;
}

export const emailInput = z.object({
  customerId: z.string().min(1, "Selecione o cliente"),
  orderId: z.string().nullable().optional(),
  type: z.enum(EMAIL_TYPES),
  subject: z.string().max(200).optional(),
  body: z.string().max(10000).optional(),
  createdByAi: z.boolean().optional(),
});

export async function createEmail(ctx: Ctx, raw: z.input<typeof emailInput>) {
  assertCan(ctx, "mail:write");
  const i = emailInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const d = await createEmailDraftTx(tx, ctx, { customerId: i.customerId, orderId: i.orderId ?? null, type: i.type, subject: i.subject || undefined, body: i.body || undefined, createdByAi: i.createdByAi });
    if (!d.toEmail) throw badRequest("Cliente sem e-mail cadastrado.");
    return d;
  });
}

async function getDraft(tx: Tx | typeof prisma, ctx: Ctx, id: string) {
  const d = await tx.emailDraft.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!d) throw notFound("E-mail");
  return d;
}

/** Edição: alterar conteúdo aprovado/pendente cria nova versão e exige nova aprovação. */
export async function updateEmail(ctx: Ctx, id: string, patch: { subject: string; body: string }) {
  assertCan(ctx, "mail:write");
  const p = z.object({ subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(10000) }).parse(patch);
  return prisma.$transaction(async (tx) => {
    const d = await getDraft(tx, ctx, id);
    if (d.state === "ENVIADO") throw badRequest("E-mails já enviados não podem ser editados.");
    if (d.subject === p.subject && d.body === p.body) return d;
    const needsReapproval = ["APROVADO", "AGENDADO", "AGUARDANDO_APROVACAO"].includes(d.state);
    const upd = await tx.emailDraft.update({
      where: { id },
      data: { subject: p.subject, body: p.body, version: { increment: 1 }, ...(needsReapproval ? { state: "RASCUNHO", scheduledAt: null } : {}) },
    });
    if (needsReapproval)
      await tx.approvalRequest.updateMany({ where: { organizationId: ctx.orgId, entityType: "EmailDraft", entityId: id, state: "PENDENTE" }, data: { state: "REJEITADA", result: "Substituída: conteúdo alterado após a solicitação.", reviewedAt: new Date() } });
    await audit(tx, ctx, "email.editar", "EmailDraft", id, { versao: upd.version, exigeNovaAprovacao: needsReapproval });
    return upd;
  });
}

export async function submitEmail(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  return prisma.$transaction(async (tx) => {
    const d = await getDraft(tx, ctx, id);
    if (!["RASCUNHO", "REJEITADO"].includes(d.state)) throw badRequest("Somente rascunhos podem ser enviados para aprovação.");
    const flip = await tx.emailDraft.updateMany({ where: { id, state: { in: ["RASCUNHO", "REJEITADO"] } }, data: { state: "AGUARDANDO_APROVACAO" } });
    if (flip.count !== 1) throw conflict("Estado alterado por outra operação.");
    await requestApproval(ctx, { actionType: "ENVIO_EMAIL", payload: { emailId: id }, version: d.version, reason: "Envio de e-mail exige revisão humana.", entityType: "EmailDraft", entityId: id }, tx);
    await audit(tx, ctx, "email.solicitar_aprovacao", "EmailDraft", id, { versao: d.version });
    return tx.emailDraft.findUniqueOrThrow({ where: { id } });
  });
}

export async function reviewEmail(ctx: Ctx, id: string, approve: boolean, reason?: string, expectedVersion?: number) {
  assertCan(ctx, "mail:approve", "Somente gestor ou administrador aprova e-mails.");
  return prisma.$transaction(async (tx) => {
    const d = await getDraft(tx, ctx, id);
    if (d.state !== "AGUARDANDO_APROVACAO") throw badRequest("Este e-mail não está aguardando aprovação.");
    if (expectedVersion != null && expectedVersion !== d.version) throw conflict("O conteúdo mudou desde que você abriu. Revise a nova versão.");
    const flip = await tx.emailDraft.updateMany({
      where: { id, state: "AGUARDANDO_APROVACAO", version: d.version },
      data: approve ? { state: "APROVADO", approvedVersion: d.version, approvedById: ctx.userId, approvedAt: new Date() } : { state: "REJEITADO", rejectionReason: reason || "Sem motivo informado" },
    });
    if (flip.count !== 1) throw conflict("Estado alterado por outra operação.");
    await tx.approvalRequest.updateMany({
      where: { organizationId: ctx.orgId, entityType: "EmailDraft", entityId: id, state: "PENDENTE" },
      data: { state: approve ? "EXECUTADA" : "REJEITADA", reviewedById: ctx.userId, reviewedAt: new Date(), executedAt: approve ? new Date() : null, result: approve ? `Aprovado (versão ${d.version}).` : `Rejeitado: ${reason || "sem motivo"}`, reviewNote: reason ?? null },
    });
    await audit(tx, ctx, approve ? "email.aprovar" : "email.rejeitar", "EmailDraft", id, { versao: d.version, motivo: reason ?? null });
    return tx.emailDraft.findUniqueOrThrow({ where: { id } });
  });
}

/**
 * Mensagem de automação aprovada sai na hora (a aprovação já é a decisão de mandar).
 * Outros e-mails continuam esperando o "Enviar" ou o agendamento. Nunca derruba a aprovação.
 */
export async function sendIfAutomation(ctx: Ctx, id: string) {
  const d = await prisma.emailDraft.findFirst({ where: { id, organizationId: ctx.orgId }, select: { state: true, eventKey: true } });
  if (!d || d.state !== "APROVADO" || !d.eventKey?.startsWith("auto:")) return null;
  try {
    return await sendEmail(ctx, id);
  } catch (e) {
    console.error("[automação] e-mail aprovado não saiu", e);
    return null;
  }
}

export async function scheduleEmail(ctx: Ctx, id: string, at: Date) {
  assertCan(ctx, "mail:write");
  if (Number.isNaN(at.getTime())) throw badRequest("Data/hora inválida.");
  const d = await getDraft(prisma, ctx, id);
  if (d.state !== "APROVADO") throw badRequest("Somente e-mails aprovados podem ser agendados.");
  const upd = await prisma.emailDraft.update({ where: { id }, data: { state: "AGENDADO", scheduledAt: at } });
  await audit(prisma, ctx, "email.agendar", "EmailDraft", id, { em: at.toISOString() });
  return upd;
}

/** Remetente exibido e endereço de resposta: nome e e-mail de contato da empresa. */
/** Na conta de demonstração o envio é sempre simulado, mesmo com SMTP configurado. */
async function adapterFor(orgId: string) {
  return getMailAdapterForOrg((await getSettings(orgId)).demoAccount);
}

async function senderFor(orgId: string) {
  const [settings, org] = await Promise.all([getSettings(orgId), prisma.organization.findUniqueOrThrow({ where: { id: orgId } })]);
  return { fromName: settings.company.displayName || org.name, replyTo: settings.company.email || null };
}

const STUCK_MS = 10 * 60_000; // "Enviando" há mais de 10 min (servidor reiniciou no meio): pode tentar de novo

/**
 * Envio (simulado ou real, conforme MAIL_MODE). Revalida aprovação/versão e permissão de marketing; idempotente por
 * versão aprovada. A chamada ao servidor de e-mail acontece FORA da transação (não trava o banco): o rascunho é
 * reservado como "ENVIANDO", enviado e só então marcado como "ENVIADO"; em falha volta para "APROVADO".
 */
export async function sendEmail(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  const claimed = await prisma.$transaction(async (tx) => {
    const d = await getDraft(tx, ctx, id);
    if (d.state === "ENVIADO") {
      const dispatch = await tx.emailDispatch.findFirst({ where: { emailDraftId: id } });
      return { done: { draft: d, dispatch, already: true } };
    }
    if (d.state === "ENVIANDO" && Date.now() - d.updatedAt.getTime() < STUCK_MS) throw conflict("Este e-mail já está sendo enviado.");
    if (!["APROVADO", "AGENDADO", "ENVIANDO"].includes(d.state)) throw badRequest("O e-mail precisa estar aprovado.");
    if (d.approvedVersion !== d.version) throw badRequest("O conteúdo mudou após a aprovação. Solicite nova aprovação.");
    if (!d.toEmail) throw badRequest("Destinatário sem e-mail.");
    const customer = d.customerId ? await tx.customer.findUnique({ where: { id: d.customerId } }) : null;
    if (d.marketing && !customer?.marketingAllowed) {
      await audit(tx, ctx, "email.bloqueado", "EmailDraft", id, { motivo: "sem permissão de marketing" });
      throw badRequest(`Envio bloqueado: ${customer?.name ?? "o cliente"} não autorizou comunicações de marketing.`);
    }
    const exists = await tx.emailDispatch.findUnique({ where: { emailDraftId_approvedVersion: { emailDraftId: id, approvedVersion: d.version } } });
    if (exists) return { done: { draft: d, dispatch: exists, already: true } };
    const flip = await tx.emailDraft.updateMany({ where: { id, state: d.state, version: d.version, updatedAt: d.updatedAt }, data: { state: "ENVIANDO" } });
    if (flip.count !== 1) throw conflict("Estado alterado por outra operação.");
    return { draft: d, previousState: d.state === "ENVIANDO" ? "APROVADO" : d.state, unsubscribe: d.marketing && d.customerId ? unsubscribeUrl(ctx.orgId, d.customerId) : null };
  });
  if ("done" in claimed && claimed.done) return claimed.done;
  const { draft: d, previousState, unsubscribe } = claimed as { draft: Awaited<ReturnType<typeof getDraft>>; previousState: string; unsubscribe: string | null };

  let result: MailResult;
  try {
    result = await (await adapterFor(ctx.orgId)).send({ to: d.toEmail!, subject: d.subject, body: d.body, unsubscribeUrl: unsubscribe, ...(await senderFor(ctx.orgId)) });
  } catch (e) {
    result = { mode: "REAL", state: "FALHOU", detail: e instanceof Error ? e.message : "Falha no envio." };
  }
  if (result.state === "FALHOU") {
    await prisma.emailDraft.update({ where: { id }, data: { state: previousState === "AGENDADO" ? "APROVADO" : previousState } });
    await audit(prisma, ctx, "email.falha_envio", "EmailDraft", id, { modo: result.mode, versao: d.version });
    throw badRequest(`Não foi possível enviar: ${result.detail}`);
  }
  return prisma.$transaction(async (tx) => {
    const dispatch = await tx.emailDispatch.create({
      data: { organizationId: ctx.orgId, emailDraftId: id, approvedVersion: d.version, mode: result.mode, state: result.state, recipientEmail: d.toEmail, detail: result.detail },
    });
    await tx.emailDraft.update({ where: { id }, data: { state: "ENVIADO" } });
    await audit(tx, ctx, result.mode === "REAL" ? "email.enviar" : "email.envio_simulado", "EmailDraft", id, { modo: result.mode, versao: d.version });
    return { draft: await tx.emailDraft.findUniqueOrThrow({ where: { id } }), dispatch, already: false };
  });
}

export async function listEmails(ctx: Ctx, f: { states?: string[]; q?: string; customerId?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "mail:write");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, f.pageSize ?? 25);
  const where: Prisma.EmailDraftWhereInput = { organizationId: ctx.orgId, campaignId: null };
  if (f.states?.length) where.state = { in: f.states };
  if (f.customerId) where.customerId = f.customerId;
  if (f.q) where.OR = [{ subject: { contains: f.q, mode: "insensitive" } }, { customer: { name: { contains: f.q, mode: "insensitive" } } }];
  const [total, items, counts] = await Promise.all([
    prisma.emailDraft.count({ where }),
    prisma.emailDraft.findMany({ where, include: { customer: { select: { id: true, name: true } } }, orderBy: { updatedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.emailDraft.groupBy({ by: ["state"], where: { organizationId: ctx.orgId, campaignId: null }, _count: { _all: true } }),
  ]);
  const blocked = await prisma.auditEvent.count({ where: { organizationId: ctx.orgId, action: "email.bloqueado" } });
  const recipientsBlocked = await prisma.campaignRecipient.count({ where: { organizationId: ctx.orgId, dispatchState: "BLOQUEADO" } });
  // data em que cada e-mail enviado saiu (último envio registrado)
  const sentIds = items.filter((d) => d.state === "ENVIADO").map((d) => d.id);
  const dispatches = sentIds.length ? await prisma.emailDispatch.groupBy({ by: ["emailDraftId"], where: { organizationId: ctx.orgId, emailDraftId: { in: sentIds } }, _max: { createdAt: true } }) : [];
  const sentAt = new Map(dispatches.map((d) => [d.emailDraftId, d._max.createdAt]));
  return { total, page, pageSize, items: items.map((d) => ({ ...d, sentAt: sentAt.get(d.id) ?? null })), counts: Object.fromEntries(counts.map((c) => [c.state, c._count._all])), blocked: blocked + recipientsBlocked };
}

export async function getEmail(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  const d = await prisma.emailDraft.findFirst({ where: { id, organizationId: ctx.orgId }, include: { customer: true } });
  if (!d) throw notFound("E-mail");
  const [order, dispatches, history, approver] = await Promise.all([
    d.orderId ? prisma.order.findUnique({ where: { id: d.orderId }, select: { id: true, number: true } }) : null,
    prisma.emailDispatch.findMany({ where: { emailDraftId: id }, orderBy: { createdAt: "desc" } }),
    prisma.auditEvent.findMany({ where: { organizationId: ctx.orgId, entityType: "EmailDraft", entityId: id }, orderBy: { createdAt: "asc" } }),
    d.approvedById ? prisma.user.findUnique({ where: { id: d.approvedById }, select: { name: true } }) : null,
  ]);
  return { ...d, order, dispatches, history, approverName: approver?.name ?? null };
}

/** Pré-visualização do modelo (IA simulada / modo demonstração): renderiza no servidor sem criar registro. */
export async function renderEmailTemplate(ctx: Ctx, i: { customerId: string; orderId?: string | null; type: string }) {
  assertCan(ctx, "mail:write");
  const c = await prisma.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  if (i.orderId) {
    const o = await prisma.order.findFirst({ where: { id: i.orderId, organizationId: ctx.orgId } });
    if (!o || o.customerId !== c.id) throw badRequest("O pedido não pertence a este cliente.");
  }
  return prisma.$transaction(async (tx) => {
    const r = await renderFor(tx, ctx.orgId, i.type, c.id, i.orderId ?? null);
    return { subject: r.subject, body: r.body };
  });
}

// ---------------------------------------------------------------- campanhas

export const campaignInput = z.object({
  name: z.string().trim().min(3, "Informe o nome").max(120),
  relatedProductId: z.string().nullable().optional(),
  segment: segmentSchema,
  subject: z.string().trim().min(3, "Informe o assunto").max(200),
  body: z.string().trim().min(10, "Escreva o conteúdo").max(10000),
  discountNote: z.string().max(300).nullable().optional(),
});

export async function saveCampaign(ctx: Ctx, id: string | null, raw: z.input<typeof campaignInput>) {
  assertCan(ctx, "mail:write");
  const i = campaignInput.parse(raw);
  if (i.relatedProductId) {
    const p = await prisma.product.findFirst({ where: { id: i.relatedProductId, organizationId: ctx.orgId } });
    if (!p) throw notFound("Produto");
  }
  if (i.segment.type === "INTERESSE_PRODUTO" && i.segment.productId) {
    const p = await prisma.product.findFirst({ where: { id: i.segment.productId, organizationId: ctx.orgId } });
    if (!p) throw notFound("Produto do segmento");
  }
  const seg = JSON.stringify(i.segment);
  if (!id) {
    const c = await prisma.campaign.create({
      data: { organizationId: ctx.orgId, name: i.name, relatedProductId: i.relatedProductId ?? null, segmentDefinition: seg, subject: i.subject, body: i.body, discountNote: i.discountNote ?? null, createdById: ctx.userId },
    });
    await audit(prisma, ctx, "campanha.criar", "Campaign", c.id, { nome: c.name });
    return c;
  }
  return prisma.$transaction(async (tx) => {
    const cur = await tx.campaign.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!cur) throw notFound("Campanha");
    if (cur.state === "ENVIADA") throw badRequest("Campanha já enviada.");
    const changed = cur.subject !== i.subject || cur.body !== i.body || cur.segmentDefinition !== seg || (cur.discountNote ?? null) !== (i.discountNote ?? null) || cur.relatedProductId !== (i.relatedProductId ?? null);
    const upd = await tx.campaign.update({
      where: { id },
      data: {
        name: i.name,
        relatedProductId: i.relatedProductId ?? null,
        segmentDefinition: seg,
        subject: i.subject,
        body: i.body,
        discountNote: i.discountNote ?? null,
        ...(changed ? { version: { increment: 1 }, ...(cur.state !== "RASCUNHO" ? { state: "RASCUNHO", scheduledAt: null } : {}) } : {}),
      },
    });
    if (changed)
      await tx.approvalRequest.updateMany({ where: { organizationId: ctx.orgId, entityType: "Campaign", entityId: id, state: "PENDENTE" }, data: { state: "REJEITADA", result: "Substituída: campanha alterada.", reviewedAt: new Date() } });
    await audit(tx, ctx, "campanha.editar", "Campaign", id, { versao: upd.version, alterouConteudo: changed });
    return upd;
  });
}

export async function previewRecipients(ctx: Ctx, segment: Segment) {
  assertCan(ctx, "mail:write");
  const all = await segmentCustomers(ctx.orgId, segmentSchema.parse(segment));
  return {
    eligible: all.filter((c) => c.marketingAllowed && c.email),
    blocked: all.filter((c) => !c.marketingAllowed || !c.email).map((c) => ({ customer: c, reason: !c.email ? "Sem e-mail" : "Sem permissão de marketing" })),
  };
}

export async function submitCampaign(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  return prisma.$transaction(async (tx) => {
    const c = await tx.campaign.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!c) throw notFound("Campanha");
    const flip = await tx.campaign.updateMany({ where: { id, state: { in: ["RASCUNHO", "REJEITADA"] } }, data: { state: "AGUARDANDO_APROVACAO" } });
    if (flip.count !== 1) throw badRequest("Somente rascunhos podem ir para aprovação.");
    await requestApproval(ctx, { actionType: "ENVIO_CAMPANHA", payload: { campaignId: id }, version: c.version, reason: "Campanhas de marketing exigem aprovação.", entityType: "Campaign", entityId: id }, tx);
    await audit(tx, ctx, "campanha.solicitar_aprovacao", "Campaign", id, { versao: c.version });
  });
}

export async function reviewCampaign(ctx: Ctx, id: string, approve: boolean, reason?: string) {
  assertCan(ctx, "mail:approve", "Somente gestor ou administrador aprova campanhas.");
  return prisma.$transaction(async (tx) => {
    const c = await tx.campaign.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!c) throw notFound("Campanha");
    const flip = await tx.campaign.updateMany({
      where: { id, state: "AGUARDANDO_APROVACAO", version: c.version },
      data: approve ? { state: "APROVADA", approvedVersion: c.version, approvedById: ctx.userId, approvedAt: new Date() } : { state: "REJEITADA" },
    });
    if (flip.count !== 1) throw badRequest("Campanha não está aguardando aprovação.");
    await tx.approvalRequest.updateMany({
      where: { organizationId: ctx.orgId, entityType: "Campaign", entityId: id, state: "PENDENTE" },
      data: { state: approve ? "EXECUTADA" : "REJEITADA", reviewedById: ctx.userId, reviewedAt: new Date(), executedAt: approve ? new Date() : null, result: approve ? `Aprovada (versão ${c.version}).` : `Rejeitada: ${reason || "sem motivo"}`, reviewNote: reason ?? null },
    });
    await audit(tx, ctx, approve ? "campanha.aprovar" : "campanha.rejeitar", "Campaign", id, { versao: c.version, motivo: reason ?? null });
  });
}

export async function scheduleCampaign(ctx: Ctx, id: string, at: Date) {
  assertCan(ctx, "mail:write");
  if (Number.isNaN(at.getTime())) throw badRequest("Data/hora inválida.");
  const r = await prisma.campaign.updateMany({ where: { id, organizationId: ctx.orgId, state: "APROVADA" }, data: { state: "AGENDADA", scheduledAt: at } });
  if (r.count !== 1) throw badRequest("Somente campanhas aprovadas podem ser agendadas.");
  await audit(prisma, ctx, "campanha.agendar", "Campaign", id, { em: at.toISOString() });
}

/**
 * Envio da campanha (simulado ou real). Revalida o consentimento de cada destinatário no momento do envio e é
 * idempotente por destinatário. Cada destinatário é processado em uma transação curta; a chamada ao servidor de
 * e-mail fica fora delas. Destinatário com falha fica "PENDENTE" e pode ser reenviado sem duplicar os demais.
 */
export async function sendCampaign(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  const c = await prisma.campaign.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!c) throw notFound("Campanha");
  if (c.state === "ENVIADA") return { sent: 0, blocked: 0, failed: 0, already: true };
  if (c.state === "ENVIANDO" && Date.now() - c.updatedAt.getTime() < STUCK_MS) throw conflict("A campanha já está sendo enviada.");
  if (!["APROVADA", "AGENDADA", "ENVIANDO"].includes(c.state)) throw badRequest("A campanha precisa estar aprovada.");
  if (c.approvedVersion !== c.version) throw badRequest("O conteúdo mudou após a aprovação. Solicite nova aprovação.");
  const lock = await prisma.campaign.updateMany({ where: { id, state: c.state, version: c.version, updatedAt: c.updatedAt }, data: { state: "ENVIANDO" } });
  if (lock.count !== 1) return { sent: 0, blocked: 0, failed: 0, already: true };
  const targets = await segmentCustomers(ctx.orgId, segmentSchema.parse(JSON.parse(c.segmentDefinition)));
  const adapter = await adapterFor(ctx.orgId);
  const sender = await senderFor(ctx.orgId);
  let sent = 0;
  let blocked = 0;
  let failed = 0;
  for (const t of targets) {
    const cust = await prisma.customer.findUniqueOrThrow({ where: { id: t.id } }); // revalidação no momento do envio
    const key = { campaignId_customerId: { campaignId: id, customerId: cust.id } };
    const existing = await prisma.campaignRecipient.findUnique({ where: key });
    if (existing && existing.dispatchState !== "PENDENTE") continue;
    if (!cust.marketingAllowed || !cust.email) {
      const blockReason = !cust.email ? "Sem e-mail" : "Sem permissão de marketing no momento do envio";
      await prisma.campaignRecipient.upsert({
        where: key,
        create: { organizationId: ctx.orgId, campaignId: id, customerId: cust.id, dispatchState: "BLOQUEADO", blockReason, processedAt: new Date() },
        update: { dispatchState: "BLOQUEADO", blockReason, processedAt: new Date() },
      });
      blocked++;
      continue;
    }
    const first = cust.name.split(" ")[0];
    const subject = c.subject.replace(/\{\{cliente\}\}/g, first);
    const bodyText = c.body.replace(/\{\{cliente\}\}/g, first);
    const res = await adapter
      .send({ to: cust.email, subject, body: bodyText, unsubscribeUrl: unsubscribeUrl(ctx.orgId, cust.id), ...sender })
      .catch((e): MailResult => ({ mode: adapter.mode, state: "FALHOU", detail: e instanceof Error ? e.message : "Falha no envio." }));
    if (res.state === "FALHOU") {
      await prisma.campaignRecipient.upsert({
        where: key,
        create: { organizationId: ctx.orgId, campaignId: id, customerId: cust.id, dispatchState: "PENDENTE", blockReason: "Falha no envio; será tentado de novo no próximo envio." },
        update: { dispatchState: "PENDENTE", blockReason: "Falha no envio; será tentado de novo no próximo envio." },
      });
      failed++;
      continue;
    }
    await prisma.$transaction(async (tx) => {
      const draft = await tx.emailDraft.create({
        data: {
          organizationId: ctx.orgId,
          customerId: cust.id,
          campaignId: id,
          type: "CAMPANHA",
          marketing: true,
          toEmail: cust.email,
          subject,
          body: bodyText,
          state: "ENVIADO",
          version: 1,
          approvedVersion: 1,
          approvedById: c.approvedById,
          approvedAt: c.approvedAt,
          createdById: ctx.userId,
        },
      });
      await tx.emailDispatch.create({ data: { organizationId: ctx.orgId, emailDraftId: draft.id, approvedVersion: 1, mode: res.mode, state: res.state, recipientEmail: cust.email, detail: res.detail } });
      await tx.campaignRecipient.upsert({
        where: key,
        create: { organizationId: ctx.orgId, campaignId: id, customerId: cust.id, emailDraftId: draft.id, dispatchState: "ENVIADO", processedAt: new Date() },
        update: { emailDraftId: draft.id, dispatchState: "ENVIADO", blockReason: null, processedAt: new Date() },
      });
    });
    sent++;
  }
  const simulated = adapter.mode === "SIMULATION";
  // com falhas, a campanha volta para "Aprovada": reenviar processa só quem ficou pendente
  await prisma.campaign.update({ where: { id }, data: failed ? { state: "APROVADA" } : { state: "ENVIADA", sentAt: new Date() } });
  await audit(prisma, ctx, simulated ? "campanha.envio_simulado" : "campanha.enviar", "Campaign", id, { enviados: sent, bloqueados: blocked, falhas: failed, modo: adapter.mode });
  await notify(prisma, ctx.orgId, {
    type: "CAMPANHA",
    title: `Campanha “${c.name}” ${failed ? "enviada em parte" : "processada"}${simulated ? " (simulação)" : ""}`,
    body: `${sent} enviado(s), ${blocked} bloqueado(s)${failed ? `, ${failed} com falha (reenvie para tentar de novo)` : ""}.`,
    entityType: "Campaign",
    entityId: id,
    href: `/mailx/campanhas/${id}`,
  });
  return { sent, blocked, failed, already: false };
}

export async function listCampaigns(ctx: Ctx) {
  assertCan(ctx, "mail:write");
  const rows = await prisma.campaign.findMany({ where: { organizationId: ctx.orgId }, include: { recipients: { select: { dispatchState: true, attributedOrderId: true } } }, orderBy: { updatedAt: "desc" } });
  return rows.map((c) => ({
    ...c,
    segment: JSON.parse(c.segmentDefinition) as Segment,
    sentCount: c.recipients.filter((r) => r.dispatchState === "ENVIADO").length,
    blockedCount: c.recipients.filter((r) => r.dispatchState === "BLOQUEADO").length,
    attributedCount: c.recipients.filter((r) => r.attributedOrderId).length,
  }));
}

export async function getCampaign(ctx: Ctx, id: string) {
  assertCan(ctx, "mail:write");
  const c = await prisma.campaign.findFirst({ where: { id, organizationId: ctx.orgId }, include: { recipients: { include: { customer: { select: { id: true, name: true, email: true } } } } } });
  if (!c) throw notFound("Campanha");
  return { ...c, segment: JSON.parse(c.segmentDefinition) as Segment };
}

/** Processa agendamentos vencidos (chamado ao abrir o MailX e pelo botão "Processar fila"). */
export async function processScheduled(ctx: Ctx) {
  const now = new Date();
  const emails = await prisma.emailDraft.findMany({ where: { organizationId: ctx.orgId, state: "AGENDADO", scheduledAt: { lte: now } }, select: { id: true } });
  const campaigns = await prisma.campaign.findMany({ where: { organizationId: ctx.orgId, state: "AGENDADA", scheduledAt: { lte: now } }, select: { id: true } });
  const results: { id: string; ok: boolean; message?: string }[] = [];
  const sys: Ctx = { ...ctx, actorType: "SYSTEM" };
  for (const e of emails) {
    try {
      await sendEmail(sys, e.id);
      results.push({ id: e.id, ok: true });
    } catch (err) {
      await prisma.emailDraft.update({ where: { id: e.id }, data: { state: "APROVADO", scheduledAt: null } });
      await notify(prisma, ctx.orgId, { type: "EMAIL_BLOQUEADO", title: "Envio agendado bloqueado", body: (err as Error).message, entityType: "EmailDraft", entityId: e.id, href: `/mailx/${e.id}` });
      results.push({ id: e.id, ok: false, message: (err as Error).message });
    }
  }
  for (const c of campaigns) {
    try {
      await sendCampaign(sys, c.id);
      results.push({ id: c.id, ok: true });
    } catch (err) {
      results.push({ id: c.id, ok: false, message: (err as Error).message });
    }
  }
  return results;
}
