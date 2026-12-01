import { prisma } from "../db";
import type { Ctx } from "../context";
import { can } from "../auth/permissions";
import { LAB_CHANNEL } from "@/lib/agents";
import { countLowStock } from "./inventory";

/** Números do menu lateral: só onde algo espera alguém, e só nas áreas que o perfil vê. */
export async function navCounts(ctx: Ctx) {
  const zero = Promise.resolve(0);
  const [waiting, tickets, tasks, lowStock, emails, approvals, privacy, syncIssues] = await Promise.all([
    can(ctx.role, "conversations:write") ? prisma.conversation.count({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: { in: ["WAITING_HUMAN", "HUMAN"] } } }) : zero,
    can(ctx.role, "crm:write") ? prisma.supportTicket.count({ where: { organizationId: ctx.orgId, status: { not: "ENCERRADA" } } }) : zero,
    can(ctx.role, "crm:write") ? prisma.followUpTask.count({ where: { organizationId: ctx.orgId, status: "ABERTA" } }) : zero,
    can(ctx.role, "inventory:read") ? countLowStock(ctx.orgId) : zero,
    can(ctx.role, "mail:write") ? prisma.emailDraft.count({ where: { organizationId: ctx.orgId, state: "AGUARDANDO_APROVACAO" } }) : zero,
    can(ctx.role, "approvals:review") ? prisma.approvalRequest.count({ where: { organizationId: ctx.orgId, state: "PENDENTE" } }) : zero,
    can(ctx.role, "privacy:manage") ? prisma.privacyRequest.count({ where: { organizationId: ctx.orgId, status: { in: ["ABERTO", "EM_ANDAMENTO"] } } }) : zero,
    prisma.automationRun.count({ where: { organizationId: ctx.orgId, key: "SYNC_FALHA", outcome: "ALERTA", resolvedAt: null } }),
  ]);
  return {
    badges: { "/atendimento": waiting, "/configuracoes": approvals + privacy },
    subs: {
      "/atendimento": { humano: waiting },
      "/crm": { suporte: tickets, tarefas: tasks },
      "/inventario": { produtos: lowStock },
      "/mailx": { aguardando: emails },
      "/configuracoes": { aprovacoes: approvals, privacidade: privacy },
      "/agentes": { automacoes: syncIssues },
    } as Record<string, Record<string, number>>,
  };
}
export type NavCounts = Awaited<ReturnType<typeof navCounts>>;
