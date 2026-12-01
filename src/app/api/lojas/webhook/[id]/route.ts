import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { handleWebhook } from "@/server/stores/engine";
import { loadPlatformEnv } from "@/server/platform/env";

const MAX = 1_000_000; // 1 MB

/**
 * Avisos automáticos (webhooks) da loja virtual desta conexão. A assinatura é conferida pelo adaptador
 * da plataforma antes de qualquer leitura. Responde rápido; a varredura periódica cobre o que falhar.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await loadPlatformEnv();
  const { id } = await ctx.params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return NextResponse.json({ error: "Grande demais." }, { status: 413 });
  const rawBody = await req.text();
  if (rawBody.length > MAX) return NextResponse.json({ error: "Grande demais." }, { status: 413 });
  try {
    const r = await handleWebhook(id, { headers: req.headers, rawBody, url: req.url });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[loja] webhook", e);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
