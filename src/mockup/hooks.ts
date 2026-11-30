"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/** Busca atual da URL. Na versão publicada da demonstração (sem servidor) a navegação fica em memória. */
export function currentSearch(fallback = "") {
  if (typeof window === "undefined") return fallback;
  const nav = (window as unknown as { __XITERS_NAV__?: { search: () => string } }).__XITERS_NAV__;
  return nav ? nav.search() : window.location.search;
}

/** Aba/parâmetro sincronizado com a URL (links diretos para abas funcionam e o voltar do navegador respeita a navegação). */
export function useQueryParam(name: string, fallback: string): [string, (v: string) => void] {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const value = sp.get(name) ?? fallback;
  const set = useCallback(
    (v: string) => {
      // lê a URL atual no momento da chamada (evita sobrescrever parâmetros alterados no mesmo ciclo)
      const next = new URLSearchParams(currentSearch(sp.toString()));
      if (v === fallback) next.delete(name);
      else next.set(name, v);
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [sp, router, pathname, name, fallback],
  );
  return [value, set];
}

/** Altera vários parâmetros da URL numa única navegação. */
export function useSetQuery() {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(currentSearch());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
}

/** Tópico aberto dentro de uma aba de Configurações (?topico=…). Valor desconhecido volta para o primeiro. */
export function useTopic<K extends string>(keys: readonly K[], fallback: K): [K, (v: K) => void] {
  const [raw, set] = useQueryParam("topico", fallback);
  return [(keys as readonly string[]).includes(raw) ? (raw as K) : fallback, set as (v: K) => void];
}
