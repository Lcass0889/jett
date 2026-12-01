import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { appUrl, finishOAuth, OAUTH_COOKIE } from "@/server/stores/engine";
import { loadPlatformEnv } from "@/server/platform/env";

/**
 * Retorno da autorização (Nuvemshop, Shopify, Tray). Confere o `state` guardado no cookie desta pessoa,
 * troca o código por credenciais e volta para Configurações → Loja virtual.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ platform: string }> }) {
  await loadPlatformEnv();
  const { platform } = await ctx.params;
  const back = (q: Record<string, string>) => NextResponse.redirect(`${appUrl()}/configuracoes?${new URLSearchParams({ tab: "loja", ...q })}`);
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${appUrl()}/login?erro=${encodeURIComponent("Entre no Jett e conecte a loja por Configurações → Loja virtual.")}`);
  const jar = await cookies();
  const cookie = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/lojas/oauth" });
  try {
    await finishOAuth(session, platform.toUpperCase(), req.nextUrl.searchParams, cookie);
    return back({ conectada: "1" });
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[loja] retorno da autorização", e);
    return back({ erro: e instanceof AppError ? e.message : "Não foi possível concluir a conexão. Tente de novo." });
  }
}
