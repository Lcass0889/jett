import "server-only";
/**
 * Login do painel de administração do Jett (/admin). Separado do login das lojas:
 * outra tabela de pessoas (AdminUser), outra sessão (AdminSession) e outro cookie.
 */
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../db";
import { AppError } from "../errors";
import { hashToken } from "../auth/session";
import { loadPlatformEnv } from "../platform/env";

export const ADMIN_COOKIE = "jett_admin";
const ADMIN_HOURS = 8;

export type AdminInfo = { adminId: string; name: string; email: string; mustChangePassword: boolean };

export async function verifyAdminCredentials(email: string, password: string) {
  const a = await prisma.adminUser.findUnique({ where: { email: email.trim().toLowerCase() } });
  const ok = await bcrypt.compare(password, a?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali");
  if (!a || !ok || !a.active) return null;
  return a;
}

export async function createAdminSession(adminId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ADMIN_HOURS * 3600_000);
  await prisma.adminSession.create({ data: { tokenHash: hashToken(`admin:${token}`), adminId, expiresAt } });
  await prisma.adminUser.update({ where: { id: adminId }, data: { lastLoginAt: new Date() } });
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

export async function destroyAdminSession() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) await prisma.adminSession.deleteMany({ where: { tokenHash: hashToken(`admin:${token}`) } });
  jar.delete(ADMIN_COOKIE);
}

export async function getAdminSession(): Promise<AdminInfo | null> {
  await loadPlatformEnv();
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const s = await prisma.adminSession.findUnique({ where: { tokenHash: hashToken(`admin:${token}`) }, include: { admin: true } });
  if (!s || s.expiresAt < new Date() || !s.admin.active) return null;
  return { adminId: s.admin.id, name: s.admin.name, email: s.admin.email, mustChangePassword: s.admin.mustChangePassword };
}

export async function requireAdmin(): Promise<AdminInfo> {
  const a = await getAdminSession();
  if (!a) throw new AppError(401, "Entre no painel de administração.", "NAO_AUTENTICADO");
  return a;
}
