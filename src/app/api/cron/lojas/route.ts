import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runStoreCron } from "@/server/stores/engine";

/**
 * Rede de segurança da integração com lojas virtuais: termina importações, busca pedidos cujos avisos
 * se perderam, carrinhos abandonados e reenvia saldos pendentes. Ideal: a cada 10–15 min.
 * Cabeçalho "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET, fica desligado.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 24 || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runStoreCron()) });
}

export const GET = POST;
export const maxDuration = 300;
