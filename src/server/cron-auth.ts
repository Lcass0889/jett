import "server-only";
import { timingSafeEqual } from "node:crypto";
import { loadPlatformEnv, platformEnv } from "./platform/env";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Rotas do agendador: aceitam "Authorization: Bearer <senha>" com a senha das rotinas da hospedagem (CRON_SECRET,
 * usada pela Vercel) ou a senha gerada pelo painel /admin para o agendador do Supabase. Sem nenhuma, ficam desligadas.
 * Também carrega a configuração do painel para a rodada.
 */
export async function cronAuthorized(req: Request) {
  await loadPlatformEnv();
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!got) return false;
  return [process.env.CRON_SECRET ?? "", platformEnv("CRON_PANEL_SECRET") ?? ""].some((s) => s.length >= 24 && same(got, s));
}
