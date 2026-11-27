import { NextResponse } from "next/server";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/http";
import { AppError } from "@/server/errors";
import { exportCustomerData } from "@/server/services/privacy";

/** Download do arquivo JSON com os dados do titular (LGPD art. 18, II e V). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    if (session.mustChangePassword) throw new AppError(403, "Defina uma nova senha para continuar.", "TROCAR_SENHA");
    const data = await exportCustomerData(session, (await ctx.params).id);
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="dados-do-cliente-${date}.json"`, "cache-control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
