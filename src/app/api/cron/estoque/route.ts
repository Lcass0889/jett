import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runSmartStockCron } from "@/server/services/smart-stock";

/**
 * Estoque inteligente, uma vez por dia: aviso urgente que ainda não saiu (ex.: produto que acabou sem nenhuma venda nova)
 * e, às segundas-feiras, o resumo dos empacados. Chamado pela Vercel Cron com "Authorization: Bearer <CRON_SECRET>".
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 24 || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runSmartStockCron()) });
}

/** A Vercel Cron chama por GET com o mesmo cabeçalho. */
export const GET = POST;
export const maxDuration = 300;
