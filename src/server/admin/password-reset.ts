/**
 * "Esqueci minha senha" do painel /admin: link de uso único enviado por e-mail, válido por 1 hora.
 * A resposta é sempre a mesma, exista ou não a pessoa (não revela quem tem acesso ao painel).
 * Reserva (sem e-mail configurado): `npm run admin:reset -- --email ...` gera uma senha temporária.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { AppError, badRequest, notFound } from "../errors";
import { hit } from "../rate-limit";
import { hashPassword } from "../auth/session-core";
import { generateTempPassword, passwordProblem, PASSWORD_MAX, PASSWORD_MAX_MSG } from "../auth/password";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { platformEnv } from "@/server/platform/env";

const TTL_MS = 60 * 60_000;
const tokenHash = (t: string) => createHash("sha256").update(`admin-reset:${t}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");
const tooMany = () => new AppError(429, "Muitas tentativas. Aguarde alguns minutos.", "LIMITE");

export async function requestAdminPasswordReset(rawEmail: unknown, ip: string) {
  const email = z.string().trim().toLowerCase().email("E-mail inválido").max(160).parse(rawEmail);
  if (!hit(`admin-reset:ip:${ip}`, 10, 60 * 60_000) || !hit(`admin-reset:email:${email}`, 3, 60 * 60_000)) throw tooMany();
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  if (!admin || !admin.active) return { ok: true };
  const token = randomBytes(32).toString("base64url");
  await prisma.adminPasswordReset.create({ data: { adminId: admin.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + TTL_MS) } });
  const link = `${platformEnv("APP_URL") ?? "http://localhost:3000"}/admin/redefinir-senha?token=${token}`;
  await getMailAdapter().send({
    to: admin.email,
    subject: "Redefinir sua senha do painel do Jett",
    body: `Olá, ${admin.name}!\n\nRecebemos um pedido para redefinir a sua senha do painel de administração do Jett. Para criar uma nova, abra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${link}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.\n\nEquipe Jett`,
    fromName: "Jett",
  });
  if (mailMode() === "SIMULATION" && process.env.NODE_ENV !== "production") console.info(`[dev] link de redefinição do painel: ${link}`);
  return { ok: true };
}

export async function resetAdminPassword(rawToken: unknown, rawPassword: unknown, ip: string) {
  const token = z.string().min(20).max(100).parse(rawToken);
  const password = z.string().min(1, "Crie uma senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG).parse(rawPassword);
  if (!hit(`admin-reset:use:${ip}`, 20, 15 * 60_000)) throw tooMany();
  const invalid = () => badRequest("Este link já foi usado ou venceu. Peça um novo em “Esqueci minha senha”.");
  const r = await prisma.adminPasswordReset.findUnique({ where: { tokenHash: tokenHash(token) }, include: { admin: true } });
  if (!r || r.usedAt || r.expiresAt < new Date() || !r.admin.active) throw invalid();
  const problem = passwordProblem(password, { email: r.admin.email, name: r.admin.name });
  if (problem) throw badRequest(problem);
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({ where: { id: r.adminId }, data: { passwordHash: await hashPassword(password), mustChangePassword: false } });
    // o link vale uma vez; outros pedidos abertos deixam de valer e as sessões abertas são encerradas
    await tx.adminPasswordReset.updateMany({ where: { adminId: r.adminId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.adminSession.deleteMany({ where: { adminId: r.adminId } });
  });
  return { ok: true };
}

/** Reserva para quando o envio de e-mail não está configurado: nova senha temporária (troca obrigatória). */
export async function adminTemporaryPassword(rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  if (!admin) throw notFound("Pessoa do painel");
  const tempPassword = generateTempPassword();
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({ where: { id: admin.id }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true, active: true } });
    await tx.adminSession.deleteMany({ where: { adminId: admin.id } });
  });
  return { email, tempPassword };
}
