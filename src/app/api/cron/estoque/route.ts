import { NextResponse } from "next/server";
import { cronAuthorized } from "@/server/cron-auth";
import { runSmartStockCron } from "@/server/services/smart-stock";

/**
 * Estoque inteligente, uma vez por dia: aviso urgente que ainda não saiu (ex.: produto que acabou sem nenhuma venda nova)
 * e, às segundas-feiras, o resumo dos empacados. Chamado pela Vercel Cron com "Authorization: Bearer <CRON_SECRET>".
 */
export async function POST(req: Request) {
  if (!(await cronAuthorized(req))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await runSmartStockCron()) });
}

/** A Vercel Cron chama por GET com o mesmo cabeçalho. */
export const GET = POST;
export const maxDuration = 300;
