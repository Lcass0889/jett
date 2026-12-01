import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { runStoreCron } from "@/server/stores/engine";

/**
 * Rede de segurança da integração com lojas virtuais: termina importações, busca pedidos cujos avisos
 * se perderam, carrinhos abandonados e reenvia saldos pendentes. Ideal: a cada 10–15 min.
 * Cabeçalho "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET, fica desligado.
 */
export async function POST(req: Request) {
  if (!(await cronAuthorized(req))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runStoreCron()) });
}

export const GET = POST;
export const maxDuration = 300;
