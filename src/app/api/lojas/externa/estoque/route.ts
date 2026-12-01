import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { errorResponse } from "@/server/http";
import { hit } from "@/server/rate-limit";
import { apiStock, loadByApiToken } from "@/server/stores/engine";
import { loadPlatformEnv } from "@/server/platform/env";

/** API própria: o site consulta saldo e preço de todos os produtos ativos (Bearer token da loja). */
export async function GET(req: Request) {
  await loadPlatformEnv();
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
    const L = await loadByApiToken(token);
    if (!L) throw new AppError(401, "Token inválido.", "NAO_AUTORIZADO");
    if (!hit(`loja-api-estoque:${L.row.id}`, 120, 60 * 60_000)) throw new AppError(429, "Muitas consultas. Consulte no máximo a cada 30 segundos.", "LIMITE");
    return NextResponse.json({ produtos: await apiStock(L) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
