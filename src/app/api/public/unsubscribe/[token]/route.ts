import { NextResponse } from "next/server";
import { unsubscribe } from "@/server/services/unsubscribe";

/** POST do botão da página e do "cancelar inscrição" de um clique dos provedores de e-mail (RFC 8058). */
export async function POST(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const r = await unsubscribe((await ctx.params).token);
  return NextResponse.json(r.ok ? { ok: true } : { error: "Link inválido." }, { status: r.ok ? 200 : 404, headers: { "Cache-Control": "no-store" } });
}
