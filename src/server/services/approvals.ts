import { prisma, type Tx } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, notFound } from "../errors";
import { APPROVAL_TYPE_LABEL } from "@/lib/constants";
import { maxDiscountPct } from "./settings";

export type ApprovalInput = {
  actionType: "DESCONTO_EXCECIONAL" | "ENVIO_EMAIL" | "ENVIO_CAMPANHA" | "AJUSTE_ESTOQUE" | "DEVOLUCAO" | "RESPOSTA_RASCUNHO" | "PROMOCAO_ESTOQUE" | "OFERTA_PARADO";
  payload: Record<string, unknown>;
  reason: string;
  version?: number;
  entityType?: string;
  entityId?: string;
};

/** Cria solicitação de aprovação (nível "com aprovação"). Não executa nada por si só. */
export async function requestApproval(ctx: Ctx, i: ApprovalInput, db: Tx | typeof prisma = prisma) {
  const a = await db.approvalRequest.create({
    data: {
      organizationId: ctx.orgId,
      actionType: i.actionType,
      payload: JSON.stringify(i.payload),
      version: i.version ?? 1,
      entityType: i.entityType ?? null,
      entityId: i.entityId ?? null,
      requestedByType: ctx.actorType === "AI" || ctx.actorType === "CUSTOMER" ? "AI" : "USER",
      requestedById: ctx.userId,
      reason: i.reason,
    },
  });
  await notify(db, ctx.orgId, { type: "APROVACAO", title: `Aprovação pendente: ${APPROVAL_TYPE_LABEL[i.actionType] ?? i.actionType}`, body: i.reason, entityType: "ApprovalRequest", entityId: a.id, href: "/configuracoes?tab=aprovacoes" });
  await audit(db, ctx, "aprovacao.solicitar", "ApprovalRequest", a.id, { tipo: i.actionType, motivo: i.reason });
  return a;
}

export async function listApprovals(ctx: Ctx, state?: string) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.approvalRequest.findMany({ where: { organizationId: ctx.orgId, ...(state ? { state } : {}) }, orderBy: { createdAt: "desc" }, take: 200 });
  const ids = [...new Set(rows.flatMap((r) => [r.requestedById, r.reviewedById]).filter(Boolean))] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    ...r,
    payload: JSON.parse(r.payload) as Record<string, unknown>,
    requestedByName: r.requestedByType === "AI" ? "IA Jett" : r.requestedById ? names.get(r.requestedById) ?? "—" : "Sistema",
    reviewedByName: r.reviewedById ? names.get(r.reviewedById) ?? "—" : null,
  }));
}

/**
 * Revisão humana. Rejeição: auditada, nada executado. Aprovação: revalida permissões e condições
 * ATUAIS antes de executar; estado PENDENTE→APROVADA é condicional (impede execução duplicada).
 */
export async function reviewApproval(ctx: Ctx, id: string, approve: boolean, note?: string) {
  assertCan(ctx, "approvals:review", "Somente gestor ou administrador revisa aprovações.");
  const a = await prisma.approvalRequest.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!a) throw notFound("Solicitação");
  if (a.state !== "PENDENTE") throw badRequest("Solicitação já revisada (execução duplicada impedida).");
  const payload = JSON.parse(a.payload) as Record<string, unknown>;

  if (a.actionType === "ENVIO_EMAIL") {
    const { reviewEmail, sendIfAutomation } = await import("./mailx");
    await reviewEmail(ctx, String(payload.emailId), approve, note, a.version);
    if (approve) await sendIfAutomation(ctx, String(payload.emailId));
    return prisma.approvalRequest.findUniqueOrThrow({ where: { id } });
  }
  if (a.actionType === "ENVIO_CAMPANHA") {
    const { reviewCampaign } = await import("./mailx");
    await reviewCampaign(ctx, String(payload.campaignId), approve, note);
    return prisma.approvalRequest.findUniqueOrThrow({ where: { id } });
  }

  const flip = await prisma.approvalRequest.updateMany({
    where: { id, state: "PENDENTE" },
    data: { state: approve ? "APROVADA" : "REJEITADA", reviewedById: ctx.userId, reviewedAt: new Date(), reviewNote: note ?? null, result: approve ? null : note || "Rejeitada sem observação." },
  });
  if (flip.count !== 1) throw badRequest("Solicitação já revisada (execução duplicada impedida).");
  if (!approve) {
    if (a.actionType === "RESPOSTA_RASCUNHO") await rejectDraftReply(ctx, payload, note);
    await audit(prisma, ctx, "aprovacao.rejeitar", "ApprovalRequest", id, { tipo: a.actionType, nota: note ?? null });
    return prisma.approvalRequest.findUniqueOrThrow({ where: { id } });
  }

  let result = "";
  try {
    result = await execute(ctx, a.actionType, payload, note, a.id);
    await prisma.approvalRequest.update({ where: { id }, data: { state: "EXECUTADA", executedAt: new Date(), result } });
    await audit(prisma, ctx, "aprovacao.executar", "ApprovalRequest", id, { tipo: a.actionType, resultado: result });
  } catch (e) {
    const msg = e instanceof AppError ? e.message : "Erro ao executar.";
    await prisma.approvalRequest.update({ where: { id }, data: { state: "FALHOU", result: `Não executada: ${msg}` } });
    await audit(prisma, ctx, "aprovacao.falhou", "ApprovalRequest", id, { tipo: a.actionType, motivo: msg });
  }
  return prisma.approvalRequest.findUniqueOrThrow({ where: { id } });
}

async function execute(ctx: Ctx, type: string, p: Record<string, unknown>, note?: string, approvalId: string | null = null): Promise<string> {
  if (type === "RESPOSTA_RASCUNHO") return publishDraftReply(ctx, p, note);
  // itens antigos do agente de Fornecedores (removido): só fecham, nada é enviado nem guardado para fornecedor
  if (type === "RASCUNHO_FORNECEDOR") return "Item antigo arquivado. O Jett não trabalha mais com rascunhos para fornecedor; nada foi enviado.";
  if (type === "DESCONTO_EXCECIONAL") {
    const pct = Number(p.pct);
    const limit = await maxDiscountPct(ctx.orgId, ctx.role);
    if (!Number.isFinite(pct) || pct <= 0) throw badRequest("Percentual inválido.");
    if (pct > limit) throw badRequest(`Excede o seu limite de aprovação (${limit}%).`);
    if (p.orderId) {
      const { applyDraftDiscount } = await import("./sales");
      return prisma.$transaction(async (tx) => {
        const o = await tx.order.findFirst({ where: { id: String(p.orderId), organizationId: ctx.orgId } });
        if (!o) throw notFound("Pedido");
        if (o.status !== "DRAFT") throw badRequest("O pedido não está mais em rascunho; desconto não aplicado.");
        const upd = await applyDraftDiscount(tx, o.id, pct);
        await audit(tx, ctx, "pedido.desconto_aprovado", "Order", o.id, { pct, desconto: upd.discountCents });
        return `Desconto de ${pct}% aplicado ao pedido #${o.number}.`;
      });
    }
    if (p.conversationId) {
      const conv = await prisma.conversation.findFirst({ where: { id: String(p.conversationId), organizationId: ctx.orgId } });
      if (!conv) throw notFound("Conversa");
      await prisma.message.create({ data: { conversationId: conv.id, authorType: "SYSTEM", content: `Desconto de ${pct}% autorizado por um gestor. O atendente deve formalizar no pedido.` } });
      return `Desconto de ${pct}% autorizado para negociação humana.`;
    }
    throw badRequest("Solicitação sem pedido ou conversa vinculada.");
  }
  if (type === "AJUSTE_ESTOQUE") {
    const { adjustStock } = await import("./inventory");
    await adjustStock(ctx, { productId: String(p.productId), warehouseId: String(p.warehouseId), delta: Number(p.delta), reason: String(p.reason ?? "Ajuste aprovado") });
    return "Ajuste de estoque executado.";
  }
  if (type === "DEVOLUCAO") {
    const { registerReturn } = await import("./crm");
    await registerReturn(ctx, p as never);
    return "Devolução registrada.";
  }
  if (type === "PROMOCAO_ESTOQUE") {
    const { applyPromotion } = await import("./stock-promotions");
    return applyPromotion(ctx, p, approvalId);
  }
  if (type === "OFERTA_PARADO") {
    const { sendOffer } = await import("./stock-promotions");
    return sendOffer(ctx, p, note);
  }
  throw badRequest("Tipo de ação não suportado.");
}

// ------------------------------------------------------------------ rascunhos dos agentes

type DraftMeta = Record<string, unknown> & { draft?: string; original?: string; review?: unknown };

async function draftMessage(ctx: Ctx, p: Record<string, unknown>) {
  const m = await prisma.message.findFirst({ where: { id: String(p.messageId ?? ""), conversationId: String(p.conversationId ?? ""), authorType: "AI", conversation: { organizationId: ctx.orgId } } });
  if (!m) throw notFound("Resposta");
  let meta: DraftMeta = {};
  try {
    meta = JSON.parse(m.meta || "{}");
  } catch {}
  return { m, meta };
}

/** Aprovar rascunho: publica a resposta (com o texto editado, se houver) — só então o cliente vê. */
async function publishDraftReply(ctx: Ctx, p: Record<string, unknown>, note?: string) {
  const { m, meta } = await draftMessage(ctx, p);
  if (meta.draft !== "PENDENTE") throw badRequest("Esta resposta não está mais aguardando aprovação.");
  const text = (note ?? "").trim();
  if (text.length > 2000) throw badRequest("Texto muito longo.");
  const edited = !!text && text !== m.content.trim();
  const next: DraftMeta = { ...meta, draft: "APROVADA", ...(edited ? { original: m.content, review: { status: "EDITED", by: ctx.userName ?? "Equipe", byId: ctx.userId, at: new Date().toISOString(), suggested: text } } : { review: { status: "OK", by: ctx.userName ?? "Equipe", byId: ctx.userId, at: new Date().toISOString() } }) };
  await prisma.message.update({ where: { id: m.id }, data: { content: edited ? text : m.content, meta: JSON.stringify(next) } });
  const conv = await prisma.conversation.findUniqueOrThrow({ where: { id: m.conversationId } });
  await prisma.conversation.update({ where: { id: conv.id }, data: { firstResponseAt: conv.firstResponseAt ?? new Date(), updatedAt: new Date() } });
  return edited ? "Resposta publicada com as edições." : "Resposta publicada como foi escrita.";
}

/** Rejeitar rascunho: o cliente nunca vê a resposta e a conversa vai para uma pessoa. */
async function rejectDraftReply(ctx: Ctx, p: Record<string, unknown>, note?: string) {
  const { m, meta } = await draftMessage(ctx, p);
  if (meta.draft !== "PENDENTE") return;
  await prisma.message.update({ where: { id: m.id }, data: { meta: JSON.stringify({ ...meta, draft: "REJEITADA" }) } });
  const conv = await prisma.conversation.findUniqueOrThrow({ where: { id: m.conversationId } });
  if (conv.status !== "RESOLVED") {
    await prisma.conversation.update({ where: { id: conv.id }, data: { status: conv.status === "HUMAN" ? "HUMAN" : "WAITING_HUMAN", handoffReason: conv.handoffReason ?? "Rascunho do agente rejeitado." } });
    await prisma.message.create({ data: { conversationId: conv.id, authorType: "SYSTEM", content: `Rascunho rejeitado por ${ctx.userName ?? "Equipe"}${note ? `: ${note}` : ""}. Uma pessoa continua o atendimento.` } });
  }
}
