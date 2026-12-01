/**
 * Equipe por convite: o administrador informa nome, e-mail e função; a pessoa recebe um link pessoal
 * (72 horas, uso único) e cria a própria senha. Ninguém vê nem repassa senha.
 * Quem já tem conta no Jett (outra loja) ganha o acesso direto e é avisado por e-mail.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { hit } from "../rate-limit";
import { hashPassword } from "../auth/session-core";
import { passwordProblem, PASSWORD_MAX, PASSWORD_MAX_MSG } from "../auth/password";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { assertCanAddMember } from "../billing/service";
import { ROLE_LABEL, type Role } from "@/lib/constants";
import { memberInput, addMember } from "./accounts";
import { sendResetLink } from "./password-reset";
import { platformEnv } from "@/server/platform/env";

const TTL_MS = 72 * 3_600_000;
const tokenHash = (t: string) => createHash("sha256").update(`convite:${t}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");
const appUrl = () => platformEnv("APP_URL") ?? "http://localhost:3000";

async function sendInviteMail(orgId: string, to: { email: string; name: string; role: string }, token: string, by: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true } });
  const link = `${appUrl()}/convite/${token}`;
  await getMailAdapter().send({
    to: to.email,
    subject: `${by} convidou você para a equipe da ${org.name} no Jett`,
    body: `Olá, ${to.name}!\n\n${by} convidou você para usar o Jett na ${org.name}, como ${ROLE_LABEL[to.role as Role] ?? to.role}.\n\nPara entrar, abra o link abaixo e crie a sua senha (vale por 72 horas e só pode ser usado uma vez):\n\n${link}\n\nSe não esperava este convite, pode ignorar este e-mail.\n\nEquipe Jett`,
    fromName: "Jett",
  });
  if (mailMode() === "SIMULATION" && process.env.NODE_ENV !== "production") console.info(`[dev] link do convite: ${link}`);
}

/** Convida (ou, se a pessoa já tem conta no Jett, dá o acesso direto). */
export async function inviteMember(ctx: Ctx, raw: z.input<typeof memberInput>) {
  assertCan(ctx, "users:manage", "Somente administradores convidam pessoas.");
  const i = memberInput.parse(raw);
  const existing = await prisma.user.findUnique({ where: { email: i.email }, include: { memberships: true } });
  if (existing?.memberships.some((m) => m.organizationId === ctx.orgId)) throw conflict("Esse e-mail já tem acesso a esta organização.");
  if (existing) {
    const r = await addMember(ctx, i);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { name: true } });
    await getMailAdapter()
      .send({ to: existing.email, subject: `Você agora tem acesso à ${org.name} no Jett`, body: `Olá, ${existing.name}!\n\n${ctx.userName ?? "O administrador"} deu a você acesso à ${org.name} no Jett, como ${ROLE_LABEL[i.role]}. Entre com a mesma senha que você já usa: ${appUrl()}/login\n\nEquipe Jett`, fromName: "Jett" })
      .catch(() => null);
    return { invited: false, existingAccount: true, userId: r.userId };
  }
  await assertCanAddMember(ctx.orgId);
  // um convite aberto por e-mail: o novo substitui o anterior
  await prisma.memberInvite.updateMany({ where: { organizationId: ctx.orgId, email: i.email, status: "PENDENTE" }, data: { status: "CANCELADO" } });
  const token = randomBytes(32).toString("base64url");
  const inv = await prisma.memberInvite.create({ data: { organizationId: ctx.orgId, email: i.email, name: i.name, role: i.role, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + TTL_MS), invitedById: ctx.userId } });
  await sendInviteMail(ctx.orgId, i, token, ctx.userName ?? "O administrador");
  await audit(prisma, ctx, "usuario.convidar", "MemberInvite", inv.id, { funcao: i.role });
  return { invited: true, existingAccount: false, inviteId: inv.id };
}

export async function resendInvite(ctx: Ctx, id: string) {
  assertCan(ctx, "users:manage", "Somente administradores convidam pessoas.");
  const inv = await prisma.memberInvite.findFirst({ where: { id, organizationId: ctx.orgId, status: "PENDENTE" } });
  if (!inv) throw notFound("Convite");
  const token = randomBytes(32).toString("base64url");
  await prisma.memberInvite.update({ where: { id }, data: { tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + TTL_MS) } });
  await sendInviteMail(ctx.orgId, inv, token, ctx.userName ?? "O administrador");
  await audit(prisma, ctx, "usuario.reenviar_convite", "MemberInvite", id, {});
  return "Convite enviado de novo. O link anterior deixou de valer.";
}

export async function cancelInvite(ctx: Ctx, id: string) {
  assertCan(ctx, "users:manage", "Somente administradores convidam pessoas.");
  const r = await prisma.memberInvite.updateMany({ where: { id, organizationId: ctx.orgId, status: "PENDENTE" }, data: { status: "CANCELADO" } });
  if (!r.count) throw notFound("Convite");
  await audit(prisma, ctx, "usuario.cancelar_convite", "MemberInvite", id, {});
  return "Convite cancelado: o link deixou de valer.";
}

export async function listInvites(ctx: Ctx) {
  assertCan(ctx, "reports:read");
  const rows = await prisma.memberInvite.findMany({ where: { organizationId: ctx.orgId, status: "PENDENTE" }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, role: r.role, expiresAt: r.expiresAt, expired: r.expiresAt < new Date(), createdAt: r.createdAt }));
}

/** Página pública do convite: quem convidou, para qual loja (sem revelar nada se o link não vale). */
export async function inviteInfo(token: string) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const inv = await prisma.memberInvite.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!inv || inv.status !== "PENDENTE" || inv.expiresAt < new Date()) return null;
  const org = await prisma.organization.findUnique({ where: { id: inv.organizationId }, select: { name: true } });
  return { name: inv.name, email: inv.email, role: ROLE_LABEL[inv.role as Role] ?? inv.role, orgName: org?.name ?? "" };
}

/** A pessoa cria a senha: conta nova + acesso à loja; o convite deixa de valer. */
export async function acceptInvite(rawToken: unknown, rawPassword: unknown, ip: string) {
  const token = z.string().min(20).max(100).parse(rawToken);
  const password = z.string().min(1, "Crie uma senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG).parse(rawPassword);
  if (!hit(`convite:${ip}`, 20, 15 * 60_000)) throw new AppError(429, "Muitas tentativas. Aguarde alguns minutos.", "LIMITE");
  const inv = await prisma.memberInvite.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!inv || inv.status !== "PENDENTE" || inv.expiresAt < new Date()) throw badRequest("Este convite já foi usado, foi cancelado ou venceu. Peça um novo a quem administra o Jett na loja.");
  const problem = passwordProblem(password, { email: inv.email, name: inv.name });
  if (problem) throw badRequest(problem);
  if (await prisma.user.findUnique({ where: { email: inv.email } })) throw conflict("Esse e-mail já tem conta no Jett. Peça para quem administra a loja dar o acesso de novo.");
  await assertCanAddMember(inv.organizationId);
  const user = await prisma.$transaction(async (tx) => {
    const flip = await tx.memberInvite.updateMany({ where: { id: inv.id, status: "PENDENTE" }, data: { status: "ACEITO", acceptedAt: new Date() } });
    if (flip.count !== 1) throw badRequest("Este convite já foi usado.");
    const u = await tx.user.create({ data: { name: inv.name, email: inv.email, passwordHash: await hashPassword(password), mustChangePassword: false, passwordChangedAt: new Date() } });
    await tx.membership.create({ data: { organizationId: inv.organizationId, userId: u.id, role: inv.role } });
    await audit(tx, { orgId: inv.organizationId, userId: u.id, actorType: "USER" }, "usuario.aceitar_convite", "User", u.id, { funcao: inv.role });
    await notify(tx, inv.organizationId, { type: "EQUIPE", title: `${inv.name} entrou na equipe`, body: `Aceitou o convite como ${ROLE_LABEL[inv.role as Role] ?? inv.role}.`, href: "/configuracoes?tab=equipe" });
    return u;
  });
  return { ok: true, email: user.email };
}

/** Administrador pede senha nova para alguém da equipe: link por e-mail, sem ver a senha. */
export async function emailMemberReset(ctx: Ctx, userId: string) {
  assertCan(ctx, "users:manage", "Somente administradores redefinem senhas.");
  if (userId === ctx.userId) throw badRequest("Para mudar a sua senha, use “Trocar senha” no menu do perfil.");
  const m = await prisma.membership.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } }, include: { user: true } });
  if (!m || !m.active || !m.user.active) throw notFound("Usuário");
  await sendResetLink(m.user, "admin");
  await audit(prisma, ctx, "usuario.link_nova_senha", "User", userId, {});
  return `Link para criar senha nova enviado para ${m.user.email}. Vale por 1 hora.`;
}
