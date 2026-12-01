/**
 * "Esqueci minha senha": link de uso único enviado por e-mail, válido por 1 hora.
 * A resposta é sempre a mesma, exista ou não a conta (não revela quem usa o sistema).
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { AppError, badRequest } from "../errors";
import { hit } from "../rate-limit";
import { hashPassword } from "../auth/session-core";
import { passwordProblem, PASSWORD_MAX, PASSWORD_MAX_MSG } from "../auth/password";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { parseSettings } from "./settings";
import { platformEnv } from "@/server/platform/env";

const TTL_MS = 60 * 60_000;
const tokenHash = (t: string) => createHash("sha256").update(`reset:${t}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");

export async function requestPasswordReset(rawEmail: unknown, ip: string) {
  const email = z.string().trim().toLowerCase().email("E-mail inválido").max(160).parse(rawEmail);
  if (!hit(`reset:ip:${ip}`, 10, 60 * 60_000) || !hit(`reset:email:${email}`, 3, 60 * 60_000)) throw new AppError(429, "Muitas tentativas. Aguarde alguns minutos.", "LIMITE");
  const user = await prisma.user.findUnique({ where: { email }, include: { memberships: { include: { organization: { select: { settings: true } } } } } });
  if (!user || !user.active) return { ok: true };
  // conta de demonstração pública: a senha não muda por aqui (o e-mail é fictício)
  if (user.memberships.some((m) => parseSettings(m.organization.settings).demoAccount)) return { ok: true };
  await sendResetLink(user, "self");
  return { ok: true };
}

/** Link de uso único (1 hora) para criar senha nova. "admin": pedido pelo administrador da loja. */
export async function sendResetLink(user: { id: string; email: string; name: string }, by: "self" | "admin") {
  const token = randomBytes(32).toString("base64url");
  await prisma.passwordReset.create({ data: { userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + TTL_MS) } });
  const link = `${platformEnv("APP_URL") ?? "http://localhost:3000"}/redefinir-senha?token=${token}`;
  await getMailAdapter().send({
    to: user.email,
    subject: "Redefinir sua senha do Jett",
    body:
      by === "admin"
        ? `Olá, ${user.name}!\n\nO administrador da loja pediu uma senha nova para o seu acesso ao Jett. Para criar a sua, abra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${link}\n\nSe tiver dúvida, fale com quem administra o Jett na loja.\n\nEquipe Jett`
        : `Olá, ${user.name}!\n\nRecebemos um pedido para redefinir a sua senha. Para criar uma nova, abra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${link}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.\n\nEquipe Jett`,
    fromName: "Jett",
  });
  if (mailMode() === "SIMULATION" && process.env.NODE_ENV !== "production") console.info(`[dev] link de redefinição de senha: ${link}`);
}

export async function resetPassword(rawToken: unknown, rawPassword: unknown, ip: string) {
  const token = z.string().min(20).max(100).parse(rawToken);
  const password = z.string().min(1, "Crie uma senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG).parse(rawPassword);
  if (!hit(`reset:use:${ip}`, 20, 15 * 60_000)) throw new AppError(429, "Muitas tentativas. Aguarde alguns minutos.", "LIMITE");
  const r = await prisma.passwordReset.findUnique({ where: { tokenHash: tokenHash(token) } });
  if (!r || r.usedAt || r.expiresAt < new Date()) throw badRequest("Este link já foi usado ou venceu. Peça um novo em “Esqueci minha senha”.");
  const user = await prisma.user.findUnique({ where: { id: r.userId }, include: { memberships: { take: 1 } } });
  if (!user || !user.active) throw badRequest("Este link já foi usado ou venceu. Peça um novo em “Esqueci minha senha”.");
  const problem = passwordProblem(password, { email: user.email, name: user.name });
  if (problem) throw badRequest(problem);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: false, passwordChangedAt: new Date() } });
    // um link vale uma vez; os outros pedidos abertos deixam de valer e as sessões antigas são encerradas
    await tx.passwordReset.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    if (user.memberships[0]) await audit(tx, { orgId: user.memberships[0].organizationId, userId: user.id, actorType: "USER" }, "usuario.redefinir_senha_email", "User", user.id, {});
  });
  return { ok: true };
}
