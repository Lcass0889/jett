"use client";

import { createContext, useContext, useMemo, useTransition, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cx } from "@/components/ui";

/**
 * Retorno imediato ao trocar de aba ou de filtro.
 * Essas trocas mudam só a URL (?tab=...) e o servidor prepara os dados de novo; enquanto isso a tela antiga
 * ficava parada e o clique parecia não ter funcionado. Com a navegação dentro de uma transição, sabemos quando
 * ela está em andamento e mostramos a barra no topo e o conteúdo esmaecido até a nova página chegar.
 */
type NavCtx = { pending: boolean; start: (fn: () => void) => void };
const Ctx = createContext<NavCtx | null>(null);

export function NavProgressProvider({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  const value = useMemo(() => ({ pending, start: (fn: () => void) => startTransition(fn) }), [pending]);
  return (
    <Ctx.Provider value={value}>
      <div aria-hidden className={cx("nav-progress", pending && "is-active")} />
      {children}
    </Ctx.Provider>
  );
}

/** Igual ao useRouter, mas push/replace acendem o indicador de carregamento. Fora do sistema (mockup) é o router normal. */
export function useNavRouter() {
  const router = useRouter();
  const nav = useContext(Ctx);
  return useMemo(() => {
    if (!nav) return router;
    return {
      ...router,
      push: (...a: Parameters<typeof router.push>) => nav.start(() => router.push(...a)),
      replace: (...a: Parameters<typeof router.replace>) => nav.start(() => router.replace(...a)),
    };
  }, [router, nav]);
}

/** onClick para <Link> de abas: mesma navegação do Link, mas com o indicador. Ctrl/⌘-clique segue abrindo nova aba. */
export function useNavLinkClick() {
  const router = useRouter();
  const nav = useContext(Ctx);
  return (href: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!nav || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    nav.start(() => router.push(href));
  };
}

/** Conteúdo da página: fica esmaecido e sem cliques enquanto a próxima versão carrega. */
export function NavPendingArea({ children }: { children: ReactNode }) {
  const pending = useContext(Ctx)?.pending ?? false;
  return (
    <div aria-busy={pending || undefined} className={cx("transition-opacity duration-150", pending && "pointer-events-none opacity-60 delay-100")}>
      {children}
    </div>
  );
}
