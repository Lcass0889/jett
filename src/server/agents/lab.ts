/**
 * Laboratório de testes dos agentes: conversas de mentira (canal LABORATORIO) que passam pelo mesmo motor e
 * pela mesma IA do atendimento real, mas nunca chegam a clientes nem entram nos indicadores.
 */
import { prisma } from "../db";
import { assertAgentsPlan } from "../billing/service";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { getConversation, postCustomerMessage } from "../services/conversations";
import { LAB_CHANNEL, type HoursSimulation } from "@/lib/agents";

export async function listLabConversations(ctx: Ctx) {
  assertCan(ctx, "conversations:write");
  const rows = await prisma.conversation.findMany({
    where: { organizationId: ctx.orgId, channel: LAB_CHANNEL },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, subject: true, status: true, updatedAt: true, _count: { select: { messages: true } } },
  });
  return rows.map((r) => ({ id: r.id, subject: r.subject ?? "Conversa de teste", status: r.status, updatedAt: r.updatedAt, messages: r._count.messages }));
}

export async function createLabConversation(ctx: Ctx) {
  assertCan(ctx, "conversations:write");
  await assertAgentsPlan(ctx.orgId);
  const n = (await prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: LAB_CHANNEL } })) + 1;
  const c = await prisma.conversation.create({
    data: { organizationId: ctx.orgId, channel: LAB_CHANNEL, subject: `Cliente de teste ${n}`, contactName: `Cliente de teste ${n}`, eligible: false, verifiedCustomer: false },
  });
  await audit(prisma, ctx, "laboratorio.criar", "Conversation", c.id, {});
  return { id: c.id };
}

async function labConv(ctx: Ctx, id: string) {
  const c = await prisma.conversation.findFirst({ where: { id, organizationId: ctx.orgId, channel: LAB_CHANNEL } });
  if (!c) throw notFound("Conversa de teste");
  return c;
}

export async function getLabConversation(ctx: Ctx, id: string) {
  await labConv(ctx, id);
  return getConversation(ctx, id);
}

/** A equipe escreve como se fosse o cliente; os agentes respondem com as regras de agora (o horário pode ser simulado). */
export async function postLabMessage(ctx: Ctx, id: string, text: string, simulate: HoursSimulation) {
  assertCan(ctx, "conversations:write");
  await labConv(ctx, id);
  if (text.trim().length > 1000) throw badRequest("Mensagem muito longa (máx. 1000 caracteres).");
  return postCustomerMessage(ctx.orgId, id, text, { simulate });
}

/** Apaga as conversas de teste (e as aprovações pendentes ligadas a elas). */
export async function clearLab(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente gestores e administradores limpam o laboratório.");
  const ids = (await prisma.conversation.findMany({ where: { organizationId: ctx.orgId, channel: LAB_CHANNEL }, select: { id: true } })).map((c) => c.id);
  if (!ids.length) return { removed: 0 };
  await prisma.$transaction([
    prisma.approvalRequest.updateMany({ where: { organizationId: ctx.orgId, state: "PENDENTE", entityType: "Conversation", entityId: { in: ids } }, data: { state: "REJEITADA", result: "Conversa de teste apagada." } }),
    prisma.message.deleteMany({ where: { conversationId: { in: ids } } }),
    prisma.conversation.deleteMany({ where: { id: { in: ids } } }),
  ]);
  await audit(prisma, ctx, "laboratorio.limpar", "Conversation", null, { conversas: ids.length });
  return { removed: ids.length };
}
