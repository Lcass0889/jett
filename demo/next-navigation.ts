/**
 * Substituto de `next/navigation` para a demonstração publicada sem servidor.
 * A navegação fica em memória (a página publicada não aceita caminhos na URL).
 */
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

type Loc = { pathname: string; search: string };

let loc: Loc = { pathname: "/mockup", search: "" };
const history: Loc[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function getLocation() {
  return loc;
}

export function navigate(href: string, replace = false) {
  const u = new URL(href, `http://demo${loc.pathname}`);
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const next: Loc = { pathname: path === "/" ? "/mockup" : path, search: u.search };
  if (next.pathname === loc.pathname && next.search === loc.search) return;
  const samePage = next.pathname === loc.pathname;
  if (!replace) history.push(loc);
  loc = next;
  emit();
  if (!replace && !samePage && typeof window !== "undefined") window.scrollTo(0, 0);
}

export function back() {
  const prev = history.pop();
  if (!prev) return;
  loc = prev;
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export function useLocation() {
  return useSyncExternalStore(subscribe, getLocation, getLocation);
}

export function usePathname() {
  return useLocation().pathname;
}

export function useSearchParams() {
  const { search } = useLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export const ParamsContext = createContext<Record<string, string>>({});

export function useParams<T = Record<string, string>>(): T {
  return useContext(ParamsContext) as T;
}

const router = {
  push: (href: string) => navigate(href),
  replace: (href: string) => navigate(href, true),
  back,
  forward: () => {},
  refresh: () => {},
  prefetch: () => {},
};

export function useRouter() {
  return router;
}

export function redirect(href: string): never {
  navigate(href, true);
  throw new Error("redirect");
}

export function notFound(): never {
  throw new Error("not found");
}
