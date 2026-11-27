/**
 * Administração da organização: base de conhecimento, membros/funções, auditoria e histórico de ações da IA.
 * Todas as consultas e mutações são restritas à organização da sessão.
 */
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { ROLES } from "@/lib/constants";

// ---------------------------------------------------------------- base de conhecimento

export const knowledgeInput = z.object({
  title: z.string().trim().min(3, "Informe o título").max(160),
  content: z.string().trim().min(10, "Escreva o conteúdo (mín. 10 caracteres)").max(5000),
  keywords: z.string().trim().max(500).default(""),
  active: z.boolean().default(true),
});

export async function listKnowledge(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  return prisma.knowledgeEntry.findMany({ where: { organizationId: ctx.orgId }, orderBy: [{ active: "desc" }, { title: "asc" }] });
}

export async function saveKnowledge(ctx: Ctx, id: string | null, raw: z.input<typeof knowledgeInput>) {
  assertCan(ctx, "knowledge:write", "Somente gestores e administradores editam a base de conhecimento.");
  const i = knowledgeInput.parse(raw);
  if (!id) {
    const k = await prisma.knowledgeEntry.create({ data: { organizationId: ctx.orgId, ...i } });
    await audit(prisma, ctx, "conhecimento.criar", "KnowledgeEntry", k.id, { titulo: k.title });
    return k;
  }
  const r = await prisma.knowledgeEntry.updateMany({ where: { id, organizationId: ctx.orgId }, data: i });
  if (r.count !== 1) throw notFound("Entrada");
  await audit(prisma, ctx, "conhecimento.editar", "KnowledgeEntry", id, { titulo: i.title, ativa: i.active });
  return prisma.knowledgeEntry.findUniqueOrThrow({ where: { id } });
}

export async function setKnowledgeActive(ctx: Ctx, id: string, active: boolean) {
  assertCan(ctx, "knowledge:write", "Somente gestores e administradores editam a base de conhecimento.");
  const r = await prisma.knowledgeEntry.updateMany({ where: { id, organizationId: ctx.orgId }, data: { active } });
  if (r.count !== 1) throw notFound("Entrada");
  await audit(prisma, ctx, active ? "conhecimento.ativar" : "conhecimento.desativar", "KnowledgeEntry", id, {});
}

// ---------------------------------------------------------------- membros e funções

export async function listMembers(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.membership.findMany({ where: { organizationId: ctx.orgId }, include: { user: { select: { id: true, name: true, email: true, active: true, mustChangePassword: true } } }, orderBy: { createdAt: "asc" } });
  return rows.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, active: m.user.active && m.active, pendingFirstAccess: m.user.mustChangePassword, role: m.role, isMe: m.userId === ctx.userId }));
}

export async function setMemberRole(ctx: Ctx, userId: string, role: string) {
  assertCan(ctx, "users:manage", "Somente administradores alteram funções.");
  if (!(ROLES as readonly string[]).includes(role)) throw badRequest("Função inválida.");
  if (userId === ctx.userId) throw badRequest("Você não pode alterar a própria função.");
  return prisma.$transaction(async (tx) => {
    const m = await tx.membership.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
    if (!m) throw notFound("Usuário");
    if (m.role === role) return m;
    if (m.role === "ADMIN" && role !== "ADMIN") {
      const admins = await tx.membership.count({ where: { organizationId: ctx.orgId, role: "ADMIN", active: true } });
      if (admins <= 1) throw badRequest("A organização precisa de ao menos um administrador.");
    }
    const upd = await tx.membership.update({ where: { id: m.id }, data: { role } });
    // encerra sessões do usuário para que a nova função valha imediatamente
    await tx.session.deleteMany({ where: { userId, organizationId: ctx.orgId } });
    await audit(tx, ctx, "usuario.funcao", "User", userId, { de: m.role, para: role });
    return upd;
  });
}

// ---------------------------------------------------------------- auditoria

export async function listAudit(ctx: Ctx, f: { actorType?: string; q?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "audit:read", "Auditoria disponível para gestores e administradores.");
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, f.pageSize ?? 50));
  const where: Prisma.AuditEventWhereInput = { organizationId: ctx.orgId };
  if (f.actorType) where.actorType = f.actorType;
  if (f.q) where.OR = [{ action: { contains: f.q, mode: "insensitive" } }, { entityType: { contains: f.q, mode: "insensitive" } }, { metadata: { contains: f.q, mode: "insensitive" } }];
  const [total, rows] = await Promise.all([
    prisma.auditEvent.count({ where }),
    prisma.auditEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { total, page, pageSize, items: await withActorNames(rows) };
}

export async function aiActionHistory(ctx: Ctx, take = 50) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.auditEvent.findMany({ where: { organizationId: ctx.orgId, actorType: "AI" }, orderBy: { createdAt: "desc" }, take });
  const total = await prisma.auditEvent.count({ where: { organizationId: ctx.orgId, actorType: "AI" } });
  return { total, items: rows };
}

async function withActorNames<T extends { actorType: string; actorId: string | null }>(rows: T[]) {
  const ids = [...new Set(rows.map((r) => r.actorId).filter(Boolean))] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const n = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    ...r,
    actorName: r.actorType === "AI" ? "IA Jett" : r.actorType === "SYSTEM" ? "Sistema" : r.actorType === "CUSTOMER" ? "Cliente" : r.actorId ? n.get(r.actorId) ?? "—" : "—",
  }));
}
