/**
 * Ponto de entrada da demonstração publicada (página única, sem servidor).
 * Monta as mesmas telas de /mockup e /mockup-publico com navegação em memória.
 */
import { Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider } from "@/components/ui";
import { MockStoreProvider } from "@/mockup/store";
import { MockShell } from "@/mockup/MockShell";
import { MockRoute } from "@/mockup/skin";
import { ParamsContext, getLocation, navigate, useLocation } from "./next-navigation";
// gerado pelo script de build a partir de src/app/mockup*/**/page.tsx
import { routes } from "virtual:routes";

type Route = { pattern: string; layout: "mockup" | "publico"; Page: React.ComponentType };

const w = window as unknown as { __XITERS_SPA__?: boolean; __XITERS_NAV__?: { search: () => string } };
w.__XITERS_SPA__ = true;
w.__XITERS_NAV__ = { search: () => getLocation().search };

function match(pathname: string): { route: Route; params: Record<string, string> } | null {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of routes as Route[]) {
    const pp = route.pattern.split("/").filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < pp.length; i++) {
      if (pp[i].startsWith("[")) params[pp[i].slice(1, -1)] = decodeURIComponent(parts[i]);
      else if (pp[i] !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { route, params };
  }
  return null;
}

// Links simples (<a href="/mockup...">) também navegam em memória, na mesma página.
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const a = (e.target as Element | null)?.closest?.("a");
  const href = a?.getAttribute("href");
  if (!href || !href.startsWith("/")) return;
  e.preventDefault();
  navigate(href);
});

// Atalhos pelo link compartilhado: ...#chat, #uso-real, #privacidade, #cadastro, #entrar
const START: Record<string, string> = {
  inicio: "/mockup-publico",
  site: "/mockup-publico",
  painel: "/mockup",
  "uso-real": "/mockup/uso-real",
  chat: "/mockup-publico/chat/loja-movimento",
  privacidade: "/mockup-publico/privacidade",
  cadastro: "/mockup-publico/cadastro",
  planos: "/mockup-publico/planos",
  termos: "/mockup-publico/termos",
  plataforma: "/mockup-publico/admin",
  admin: "/mockup-publico/admin",
  entrar: "/mockup-publico/entrar",
  atendimento: "/mockup/atendimento",
  inventario: "/mockup/inventario",
  agentes: "/mockup/agentes",
  laboratorio: "/mockup/agentes?tab=laboratorio",
  automacoes: "/mockup/agentes?tab=automacoes",
};
// sem atalho, a demonstração abre na página inicial do site (como um visitante chegando)
const start = START[location.hash.replace(/^#/, "")] ?? "/mockup-publico";
navigate(start, true);

function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center p-6 text-center">
      <div>
        <p className="text-lg font-semibold text-ink">Esta tela não faz parte da demonstração</p>
        <button className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white" onClick={() => navigate("/mockup")}>
          Ir para o painel
        </button>
      </div>
    </div>
  );
}

function App() {
  const { pathname } = useLocation();
  const m = match(pathname);
  const page = m ? (
    <ParamsContext.Provider value={m.params}>
      <m.route.Page key={pathname} />
    </ParamsContext.Provider>
  ) : (
    <NotFound />
  );
  const inner = <Suspense fallback={<p className="p-6 text-sm text-ink-3">Carregando…</p>}>{page}</Suspense>;
  return (
    // mesma identidade e envoltório de src/app/mockup/layout.tsx (Jett: marinho, azul #2E9CDE e branco)
    <div data-ui="v2" data-skin="jett" className="min-h-screen">
      <MockRoute base="/mockup" skin="jett">
        <ToastProvider>
          <MockStoreProvider>{m?.route.layout === "publico" ? inner : <MockShell>{inner}</MockShell>}</MockStoreProvider>
        </ToastProvider>
      </MockRoute>
    </div>
  );
}

createRoot(document.getElementById("xiters-demo")!).render(<App />);
