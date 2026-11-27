import "server-only";
import { NextResponse } from "next/server";
import { errorResponse } from "../http";
import { requireAdmin, type AdminInfo } from "./auth";

/** Envoltório das rotas /api/admin: exige o login do painel (cookie próprio) e devolve erros seguros. */
export function adminRoute(handler: (args: { req: Request; admin: AdminInfo }) => Promise<unknown>) {
  return async (req: Request) => {
    try {
      const admin = await requireAdmin();
      const data = await handler({ req, admin });
      return NextResponse.json(data ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      return errorResponse(e);
    }
  };
}
