import { NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { audit, notify } from "@/server/audit/audit";
import { nextNumber } from "@/server/services/sales";
import { hmacBase64, hmacHex, safeEqual, str } from "@/server/stores/http";
import { loadPlatformEnv, platformEnv } from "@/server/platform/env";

/**
 * Avisos de privacidade que as plataformas exigem dos aplicativos (LGPD/GDPR):
 * - Shopify: customers/data_request, customers/redact, shop/redact (cabeçalho X-Shopify-Topic).
 * - Nuvemshop: store/redact, customers/redact, customers/data_request (URLs separadas: ?tipo=...).
 * Cada pedido sobre um cliente vira um pedido de privacidade para a equipe tratar no prazo legal.
 * shop/redact / store/redact (loja saiu do app há tempo): apaga a conexão e as credenciais.
 */
const RESPONSE_DAYS = 15;

function verify(platform: string, headers: Headers, raw: string) {
  if (platform === "shopify") {
    const secret = platformEnv("SHOPIFY_API_SECRET");
    const got = headers.get("x-shopify-hmac-sha256") ?? "";
    return !!secret && !!got && safeEqual(hmacBase64(secret, raw), got);
  }
  if (platform === "nuvemshop") {
    const secret = platformEnv("NUVEMSHOP_CLIENT_SECRET");
    const got = headers.get("x-linkedstore-hmac-sha256") ?? "";
    return !!secret && !!got && safeEqual(hmacHex(secret, raw), got);
  }
  return false;
}

export async function POST(req: Request, ctx: { params: Promise<{ platform: string }> }) {
  await loadPlatformEnv();
  const platform = (await ctx.params).platform.toLowerCase();
  const raw = await req.text();
  if (raw.length > 200_000 || !verify(platform, req.headers, raw)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }
  const topic = (req.headers.get("x-shopify-topic") ?? new URL(req.url).searchParams.get("tipo") ?? "").toLowerCase();
  const storeKey = platform === "shopify" ? str(body.shop_domain) : str(body.store_id);
  const row = storeKey ? await prisma.storeConnection.findFirst({ where: { platform: platform.toUpperCase(), externalStoreId: storeKey } }) : null;
  if (!row) return NextResponse.json({ ok: true }); // loja desconhecida ou já desconectada: nada guardado

  if (topic.includes("shop/redact") || topic.includes("store/redact")) {
    await prisma.storeConnection.delete({ where: { id: row.id } });
    await audit(prisma, { orgId: row.organizationId, userId: null, actorType: "SYSTEM" }, "loja.apagar_dados_plataforma", "StoreConnection", row.id, { plataforma: platform });
    return NextResponse.json({ ok: true });
  }
  const customer = (body.customer ?? {}) as Record<string, unknown>;
  const email = str(customer.email)?.toLowerCase();
  const type = topic.includes("redact") ? "EXCLUSAO" : "ACESSO";
  if (!email) return NextResponse.json({ ok: true });
  await prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, row.organizationId, "privacy", 0);
    const r = await tx.privacyRequest.create({
      data: { organizationId: row.organizationId, number, name: str(customer.name) ?? email, email, type, details: `Pedido recebido da loja virtual (${platform === "shopify" ? "Shopify" : "Nuvemshop"}).`, dueAt: new Date(Date.now() + RESPONSE_DAYS * 86_400_000) },
    });
    await audit(tx, { orgId: row.organizationId, userId: null, actorType: "SYSTEM" }, "privacidade.pedido", "PrivacyRequest", r.id, { tipo: type, origem: platform });
    await notify(tx, row.organizationId, { type: "PRIVACIDADE", title: `Pedido de privacidade nº ${number} (loja virtual)`, body: `${type === "EXCLUSAO" ? "Apagar dados" : "Acesso aos dados"} — responder até ${RESPONSE_DAYS} dias.`, entityType: "PrivacyRequest", entityId: r.id, href: "/configuracoes?tab=privacidade" });
  });
  return NextResponse.json({ ok: true });
}
