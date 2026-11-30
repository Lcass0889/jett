"use client";

/**
 * Store do mockup funcional: estado no navegador (localStorage), ações atômicas e notificações.
 * Cada ação roda sobre uma cópia do estado; se lançar erro, nada é aplicado.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui";
import type { MockState } from "./types";
import { buildInitialState } from "./data";
import { MockError, processScheduled } from "./logic";

const KEY = "xiters-mockup-v1";

type Ctx = {
  state: MockState;
  /** Executa uma ação de negócio. Retorna o resultado ou undefined em caso de erro (já exibido ao usuário). */
  run: <T>(fn: (draft: MockState) => T, success?: string | ((r: T) => string | null)) => T | undefined;
  reset: () => void;
};

const StoreCtx = createContext<Ctx | null>(null);

export function MockStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MockState | null>(null);
  const toast = useToast();
  const ref = useRef<MockState | null>(null);

  useEffect(() => {
    let initial: MockState | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) initial = JSON.parse(raw) as MockState;
    } catch {
      initial = null;
    }
    if (!initial || initial.version !== 3) initial = buildInitialState();
    ref.current = initial;
    setState(initial);
  }, []);

  useEffect(() => {
    if (!state) return;
    ref.current = state;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* armazenamento indisponível: segue apenas em memória */
    }
  }, [state]);

  // sincroniza abas: o chat do cliente (outra aba) e o atendimento veem as mesmas mensagens
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        const next = JSON.parse(e.newValue) as MockState;
        if (next.version !== 3) return;
        ref.current = next;
        setState(next);
      } catch {
        /* ignora conteúdo inválido */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // agendador local: processa e-mails/campanhas agendados vencidos a cada 30 s
  useEffect(() => {
    const t = setInterval(() => {
      const cur = ref.current;
      if (!cur) return;
      const hasDue = cur.emails.some((e) => e.state === "AGENDADO" && e.scheduledAt && e.scheduledAt <= new Date().toISOString()) || cur.campaigns.some((c) => c.state === "AGENDADA" && c.scheduledAt && c.scheduledAt <= new Date().toISOString());
      if (!hasDue) return;
      const draft = structuredClone(cur);
      const n = processScheduled(draft);
      setState(draft);
      if (n) toast(`${n} envio(s) agendado(s) processado(s) em modo simulado.`, "info");
    }, 30_000);
    return () => clearInterval(t);
  }, [toast]);

  const run = useCallback<Ctx["run"]>(
    (fn, success) => {
      const cur = ref.current;
      if (!cur) return undefined;
      const draft = structuredClone(cur);
      try {
        const result = fn(draft);
        ref.current = draft;
        setState(draft);
        const msg = typeof success === "function" ? success(result) : success;
        if (msg) toast(msg, "success");
        return result;
      } catch (e) {
        if (e instanceof MockError) toast(e.message, "danger");
        else {
          console.error(e);
          toast("Erro inesperado na demonstração.", "danger");
        }
        return undefined;
      }
    },
    [toast],
  );

  const reset = useCallback(() => {
    const fresh = buildInitialState();
    fresh.signedOut = false; // restaurar os dados não encerra a sessão
    ref.current = fresh;
    setState(fresh);
    toast("Dados de demonstração restaurados.", "info");
  }, [toast]);

  const value = useMemo(() => (state ? { state, run, reset } : null), [state, run, reset]);
  if (!value)
    return (
      <div className="grid min-h-screen place-items-center text-sm text-ink-3" role="status">
        Carregando dados de demonstração…
      </div>
    );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useMock() {
  const v = useContext(StoreCtx);
  if (!v) throw new Error("useMock fora do MockStoreProvider");
  return v;
}

export { MockError };
