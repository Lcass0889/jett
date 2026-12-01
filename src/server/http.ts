import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError } from "./errors";
import { requireSession, type SessionInfo } from "./auth/session";
import { assertWritable } from "./billing/service";
import { loadPlatformEnv } from "./platform/env";

type Handler<P> = (args: { req: Request; session: SessionInfo; params: P }) => Promise<unknown>;

/**
 * Envoltório padrão das rotas /api: autentica pela sessão do servidor, converte erros de negócio
 * em respostas JSON seguras e nunca expõe stack traces.
 */
/**
 * `allowLocked`: rotas que alteram dados mas devem funcionar com a conta suspensa
 * (cobrança, troca de senha, sair, notificações). As demais ficam bloqueadas: a conta vira só consulta.
 */
/** `blockDemo`: ações que a conta de demonstração pública não pode fazer (senha, equipe, plano). */
export function route<P = Record<string, string>>(handler: Handler<P>, opts: { allowPendingPasswordChange?: boolean; allowLocked?: boolean; blockDemo?: boolean } = {}) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      await loadPlatformEnv();
      const session = await requireSession();
      // senha temporária: nada além da troca de senha (e sair) até o usuário definir a própria
      if (session.mustChangePassword && !opts.allowPendingPasswordChange) throw new AppError(403, "Defina uma nova senha para continuar.", "TROCAR_SENHA");
      if (opts.blockDemo && session.isDemo && !["GET", "HEAD", "OPTIONS"].includes(req.method)) throw new AppError(403, "Na conta de demonstração esta ação fica desativada.", "DEMO");
      if (!opts.allowLocked && !["GET", "HEAD", "OPTIONS"].includes(req.method)) await assertWritable(session.orgId);
      const params = ctx?.params ? await ctx.params : ({} as P);
      const data = await handler({ req, session, params });
      return NextResponse.json(data ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Rotas públicas (sem sessão): mesmos erros seguros; nunca recebem contexto de organização do cliente. */
export function publicRoute<P = Record<string, string>>(handler: (args: { req: Request; params: P }) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      await loadPlatformEnv();
      const params = ctx?.params ? await ctx.params : ({} as P);
      const data = await handler({ req, params });
      return NextResponse.json(data ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Corpo JSON de rotas públicas, limitado a 16 KB (evita abuso de memória com requisições enormes). */
export async function jsonBody(req: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new AppError(413, "Requisição grande demais.", "INVALIDO");
  let text: string;
  try {
    text = await req.text();
  } catch {
    throw new AppError(400, "Corpo da requisição inválido.", "INVALIDO");
  }
  if (text.length > maxBytes) throw new AppError(413, "Requisição grande demais.", "INVALIDO");
  try {
    const j = JSON.parse(text);
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
  } catch {
    throw new AppError(400, "Corpo da requisição inválido.", "INVALIDO");
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code, details: e.details }, { status: e.status });
  if (e instanceof ZodError)
    return NextResponse.json(
      { error: "Dados inválidos: " + e.issues.map((i) => `${i.path.join(".") || "campo"}: ${i.message}`).join("; "), code: "INVALIDO" },
      { status: 400 },
    );
  console.error("[api] erro inesperado", e);
  return NextResponse.json({ error: "Erro interno. Tente novamente.", code: "ERRO_INTERNO" }, { status: 500 });
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new AppError(400, "Corpo da requisição inválido.", "INVALIDO");
  }
  return schema.parse(json);
}
