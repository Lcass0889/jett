import "server-only";
import { redirect } from "next/navigation";
import { getSession, type SessionInfo } from "./auth/session";
import { AppError } from "./errors";
import { can, type Permission } from "./auth/permissions";
import { loadPlatformEnv } from "./platform/env";

/** Sessão obrigatória em páginas (server components). Sem sessão → /login. */
export async function pageSession(): Promise<SessionInfo> {
  await loadPlatformEnv();
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mustChangePassword) redirect("/trocar-senha");
  return s;
}

export function pagePerm(s: SessionInfo, p: Permission) {
  return can(s.role, p);
}

/** Converte erros de negócio em "não encontrado" amigável dentro de páginas. */
export async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError && (e.status === 404 || e.status === 403)) return null;
    throw e;
  }
}

/** Serializa datas/BigInt para props de componentes cliente. */
export function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? Number(x) : x)));
}
