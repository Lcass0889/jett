import type { Role } from "@/lib/constants";
import { can, type Permission } from "./auth/permissions";
import { forbidden } from "./errors";

/**
 * Contexto de execução. Organização, usuário e função vêm SEMPRE da sessão do servidor
 * (ou de um contexto de sistema/cliente criado pelo backend), nunca de parâmetros do modelo de IA.
 */
export type Ctx = {
  orgId: string;
  userId: string | null;
  userName?: string;
  role: Role | null;
  actorType: "USER" | "AI" | "SYSTEM" | "CUSTOMER";
  tz: string;
};

export function assertCan(ctx: Ctx, permission: Permission, message?: string) {
  if (ctx.actorType === "SYSTEM") return;
  if (!can(ctx.role, permission)) throw forbidden(message);
}

export function systemCtx(orgId: string, tz = "America/Sao_Paulo"): Ctx {
  return { orgId, userId: null, role: null, actorType: "SYSTEM", tz };
}
