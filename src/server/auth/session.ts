import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../db";
import type { Ctx } from "../context";
import type { Role } from "@/lib/constants";
import { AppError } from "../errors";

export const SESSION_COOKIE = "xiters_session";
const SESSION_HOURS = 12;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET ausente ou curto.");
    return "dev-only-insecure-secret-change-me-0000000000";
  }
  return s;
}

export function hashToken(token: string) {
  return createHash("sha256").update(`${token}.${secret()}`).digest("hex");
}

export async function verifyCredentials(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    include: { memberships: { where: { active: true }, include: { organization: true }, orderBy: { createdAt: "asc" } } },
  });
  // Comparação sempre executada para reduzir diferença de tempo entre usuário inexistente e senha errada.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali");
  if (!user || !ok || !user.active || user.memberships.length === 0) return null;
  return user;
}

export async function createSession(userId: string, organizationId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await prisma.session.create({ data: { tokenHash: hashToken(token), userId, organizationId, expiresAt } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export type SessionInfo = Ctx & {
  userId: string;
  role: Role;
  userName: string;
  userEmail: string;
  orgName: string;
  orgSlug: string;
  dataMode: string;
  /** conta de demonstração pública: ações de conta (senha, equipe, plano) ficam bloqueadas */
  isDemo: boolean;
  mustChangePassword: boolean;
  sessionId: string;
};

/**
 * Lê a sessão do cookie e valida no banco (função e organização vêm do servidor).
 * Com cache por requisição: layout e página compartilham a mesma consulta em vez de repeti-la.
 */
export const getSession = cache(loadSession);

async function loadSession(): Promise<SessionInfo | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true, organization: true },
  });
  if (!session || session.expiresAt < new Date() || !session.user.active) return null;
  const membership = await prisma.membership.findUnique({
    where: { organizationId_userId: { organizationId: session.organizationId, userId: session.userId } },
  });
  if (!membership || !membership.active) return null;
  let dataMode = "DEMO";
  let isDemo = false;
  try {
    const parsed = JSON.parse(session.organization.settings);
    dataMode = parsed?.dataMode ?? "DEMO";
    isDemo = parsed?.demoAccount === true;
  } catch {}
  return {
    orgId: session.organizationId,
    userId: session.userId,
    role: membership.role as Role,
    actorType: "USER",
    tz: session.organization.timezone,
    userName: session.user.name,
    userEmail: session.user.email,
    orgName: session.organization.name,
    orgSlug: session.organization.slug,
    dataMode,
    isDemo,
    mustChangePassword: session.user.mustChangePassword,
    sessionId: session.id,
  };
}

export async function requireSession(): Promise<SessionInfo> {
  const s = await getSession();
  if (!s) throw new AppError(401, "Sessão expirada. Entre novamente.", "NAO_AUTENTICADO");
  return s;
}

export { hashPassword } from "./session-core";
