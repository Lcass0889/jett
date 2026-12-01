import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors";
import { handleWebhook } from "@/server/stores/engine";
import { loadPlatformEnv } from "@/server/platform/env";

/**
 * A Tray manda os avisos de TODAS as lojas para um único endereço do aplicativo (cadastrado via suporte da Tray,
 * com ?t=<TRAY_WEBHOOK_TOKEN>). Aqui descobrimos a loja pelo seller_id e seguimos o fluxo normal,
 * em que o adaptador confere o token e o seller_id.
 */
export async function POST(req: Request) {
  await loadPlatformEnv();
  const rawBody = await req.text();
  if (rawBody.length > 200_000) return NextResponse.json({ error: "Grande demais." }, { status: 413 });
  let seller: string | null = null;
  try {
    const t = rawBody.trim();
    const b = t.startsWith("{") ? (JSON.parse(t) as Record<string, unknown>) : Object.fromEntries(new URLSearchParams(t));
    seller = b.seller_id != null ? String(b.seller_id) : null;
  } catch {
    seller = null;
  }
  if (!seller) return NextResponse.json({ ok: true }); // teste de entrega
  const row = await prisma.storeConnection.findFirst({ where: { platform: "TRAY", externalStoreId: seller }, select: { id: true } });
  if (!row) return NextResponse.json({ ok: true }); // loja não conectada ao Jett: nada a fazer
  try {
    return NextResponse.json({ ok: true, ...(await handleWebhook(row.id, { headers: req.headers, rawBody, url: req.url })) });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[loja] webhook tray", e);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
