import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runAutomationsTick } from "@/server/automations/run";

/**
 * Automações da loja + e-mails agendados + lojas virtuais (no máximo uma vez por hora cada).
 * Chamado a cada 10 min pelo agendador do Supabase (pg_cron, ver scripts/supabase-agendador.sql) e uma vez por dia
 * pela Vercel, como reserva. Cabeçalho "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET, fica desligado.
 * Pode rodar duas vezes ao mesmo tempo sem repetir nada (cada envio tem trava própria).
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 24 || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runAutomationsTick(50_000)) });
}

export const GET = POST;
export const maxDuration = 60;
