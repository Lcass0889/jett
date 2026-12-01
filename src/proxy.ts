import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PAGES = ["/inicio", "/home/", "/login","/chat/", "/privacidade/", "/descadastro/", "/favicon", "/planos", "/termos", "/cadastro", "/esqueci-senha", "/redefinir-senha", "/convite/", "/jett-icon.svg", "/jett-chat.js"]; // páginas sem login (jett-chat.js: botão do chat colado na loja virtual)
const MOCKUP_ENABLED = process.env.NODE_ENV !== "production" || process.env.ENABLE_MOCKUP === "true";

/**
 * Proxy do Next 16 (antigo middleware).
 * - Redireciona para /login quando não há cookie de sessão (a validação real ocorre no servidor).
 * - Bloqueia requisições que alteram dados vindas de outro site (verificação de Origin), além do cookie SameSite=Lax.
 * - Esconde o mockup (dados fictícios) em produção, salvo ENABLE_MOCKUP=true.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.headers.get("origin");
      const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))?.split(",")[0].trim();
      if (origin) {
        let originHost = "";
        try {
          originHost = new URL(origin).host;
        } catch {}
        if (!host || originHost !== host) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  // painel de administração do Jett: login e cookie próprios (a validação real ocorre no servidor)
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (["/admin/entrar", "/admin/esqueci-senha", "/admin/redefinir-senha"].includes(pathname) || req.cookies.get("jett_admin")) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/admin/entrar";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/mockup")) {
    if (!MOCKUP_ENABLED) return new NextResponse("Não encontrado", { status: 404 });
    return NextResponse.next();
  }
  if (pathname.startsWith("/_next") || PUBLIC_PAGES.some((p) => pathname === p.replace(/\/$/, "") || pathname.startsWith(p))) {
    return NextResponse.next();
  }
  if (!req.cookies.get("xiters_session")) {
    // quem não entrou e abre a raiz vê a página inicial do Jett (o endereço continua "/")
    if (pathname === "/") {
      const home = req.nextUrl.clone();
      home.pathname = "/inicio";
      return NextResponse.rewrite(home);
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
