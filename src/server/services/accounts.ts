/**
 * Contas reais: criação de organização (via script de linha de comando), convite de membros com senha temporária,
 * redefinição de senha pelo administrador, desativação de acesso e troca da própria senha.
 * Senhas temporárias são devolvidas UMA vez a quem as gerou e nunca são gravadas em claro nem auditadas.
 */
import { z } from "zod";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, conflict, notFound } from "../errors";
import { hashPassword, verifyPassword } from "../auth/session-core";
import { generateTempPassword, passwordProblem } from "../auth/password";
import { ROLES } from "@/lib/constants";
import { DEFAULT_PLAN, planOf } from "@/lib/plans";
import { orgSettingsSchema } from "./settings";
import { assertCanAddMember, issueFirstInvoice } from "../billing/service";

export const memberInput = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  role: z.enum(ROLES),
});

/** Adiciona um membro. Usuário novo recebe senha temporária (troca obrigatória no primeiro acesso). */
export async function addMember(ctx: Ctx, raw: z.input<typeof memberInput>) {
  assertCan(ctx, "users:manage", "Somente administradores adicionam usuários.");
  const i = memberInput.parse(raw);
  const existing = await prisma.user.findUnique({ where: { email: i.email }, include: { memberships: true } });
  if (existing?.memberships.some((m) => m.organizationId === ctx.orgId)) throw conflict("Esse e-mail já tem acesso a esta organização.");
  await assertCanAddMember(ctx.orgId);
  let tempPassword: string | null = null;
  const user = await prisma.$transaction(async (tx) => {
    let u = existing;
    if (!u) {
      tempPassword = generateTempPassword();
      u = await tx.user.create({ data: { name: i.name, email: i.email, passwordHash: await hashPassword(tempPassword), mustChangePassword: true }, include: { memberships: true } });
    }
    // usuário que já existe em outra organização mantém a própria senha (não é revelada nem alterada aqui)
    await tx.membership.create({ data: { organizationId: ctx.orgId, userId: u.id, role: i.role } });
    await audit(tx, ctx, "usuario.adicionar", "User", u.id, { funcao: i.role, novo: !existing });
    return u;
  });
  return { userId: user.id, email: user.email, tempPassword, existingAccount: !!existing };
}

async function memberOf(ctx: Ctx, userId: string) {
  const m = await prisma.membership.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } }, include: { user: { include: { memberships: true } } } });
  if (!m) throw notFound("Usuário");
  return m;
}

/** Gera nova senha temporária. Só para contas que pertencem apenas a esta organização (evita afetar outra empresa). */
export async function resetMemberPassword(ctx: Ctx, userId: string) {
  assertCan(ctx, "users:manage", "Somente administradores redefinem senhas.");
  if (userId === ctx.userId) throw badRequest("Para mudar a sua senha, use “Trocar senha” no menu do perfil.");
  const m = await memberOf(ctx, userId);
  if (m.user.memberships.some((x) => x.organizationId !== ctx.orgId))
    throw badRequest("Essa conta também é usada em outra organização. A própria pessoa deve trocar a senha.");
  const tempPassword = generateTempPassword();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, ctx, "usuario.redefinir_senha", "User", userId, {});
  });
  return { tempPassword };
}

/** Desativa/reativa o acesso nesta organização sem apagar histórico; desativar encerra as sessões. */
export async function setMemberActive(ctx: Ctx, userId: string, active: boolean) {
  assertCan(ctx, "users:manage", "Somente administradores desativam acessos.");
  if (userId === ctx.userId) throw badRequest("Você não pode desativar o próprio acesso.");
  return prisma.$transaction(async (tx) => {
    const m = await tx.membership.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
    if (!m) throw notFound("Usuário");
    if (m.active === active) return m;
    if (!active && m.role === "ADMIN") {
      const admins = await tx.membership.count({ where: { organizationId: ctx.orgId, role: "ADMIN", active: true } });
      if (admins <= 1) throw badRequest("A organização precisa de ao menos um administrador ativo.");
    }
    const upd = await tx.membership.update({ where: { id: m.id }, data: { active } });
    if (!active) await tx.session.deleteMany({ where: { userId, organizationId: ctx.orgId } });
    await audit(tx, ctx, active ? "usuario.reativar" : "usuario.desativar", "User", userId, {});
    return upd;
  });
}

/** Troca da própria senha; encerra as demais sessões do usuário (a atual continua). */
export async function changeOwnPassword(ctx: Ctx & { sessionId: string }, current: string, next: string) {
  if (!ctx.userId) throw badRequest("Sessão inválida.");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!(await verifyPassword(current, user.passwordHash))) throw badRequest("A senha atual não confere.");
  if (current === next) throw badRequest("A nova senha precisa ser diferente da atual.");
  const problem = passwordProblem(next, { email: user.email, name: user.name });
  if (problem) throw badRequest(problem);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false, passwordChangedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId: user.id, id: { not: ctx.sessionId } } });
    await audit(tx, ctx, "usuario.trocar_senha", "User", user.id, {});
  });
}

// ---------------------------------------------------------------- criação de organização (linha de comando)

export const orgInput = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use só letras minúsculas, números e hífen (ex.: minha-loja).")
    .min(3)
    .max(60),
  adminName: z.string().trim().min(2).max(120),
  adminEmail: z.string().trim().toLowerCase().email().max(160),
  warehouse: z.string().trim().min(2).max(80).default("Loja"),
  timezone: z.string().default("America/Sao_Paulo"),
  /** PENDENTE: aguarda o primeiro pagamento (padrão). CORTESIA: liberada sem cobrança (ex.: a conta da própria equipe do Jett). */
  access: z.enum(["PENDENTE", "CORTESIA"]).default("PENDENTE"),
  // plano único: códigos antigos (ESSENCIAL/PROFISSIONAL/COMPLETO) viram o plano atual
  plan: z.string().default(DEFAULT_PLAN).transform((v) => planOf(v).id),
});

/** Cria uma organização real vazia (modo REAL, um depósito padrão) e o primeiro administrador. */
export async function createOrganization(raw: z.input<typeof orgInput>) {
  const i = orgInput.parse(raw);
  if (await prisma.organization.findUnique({ where: { slug: i.slug } })) throw conflict(`Já existe uma organização com o identificador “${i.slug}”.`);
  const existing = await prisma.user.findUnique({ where: { email: i.adminEmail } });
  const tempPassword = existing ? null : generateTempPassword();
  const settings = orgSettingsSchema.parse({ dataMode: "REAL", company: { displayName: i.name } });
  const org = await prisma.$transaction(async (tx) => {
    const o = await tx.organization.create({ data: { name: i.name, slug: i.slug, timezone: i.timezone, settings: JSON.stringify(settings) } });
    const u = existing ?? (await tx.user.create({ data: { name: i.adminName, email: i.adminEmail, passwordHash: await hashPassword(tempPassword!), mustChangePassword: true } }));
    await tx.membership.create({ data: { organizationId: o.id, userId: u.id, role: "ADMIN" } });
    await tx.warehouse.create({ data: { organizationId: o.id, name: i.warehouse, isDefault: true } });
    const sub = await tx.subscription.create({ data: { organizationId: o.id, plan: i.plan, cycle: "MENSAL", status: i.access, method: "PIX", billingEmail: i.adminEmail } });
    if (i.access === "PENDENTE") await issueFirstInvoice(tx, sub);
    await audit(tx, { orgId: o.id, userId: null, actorType: "SYSTEM" }, "organizacao.criar", "Organization", o.id, { admin: u.id });
    return o;
  });
  return { org, adminEmail: i.adminEmail, tempPassword };
}
