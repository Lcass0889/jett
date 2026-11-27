"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useToast } from "@/components/ui";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** Chamada JSON às rotas /api (mesma origem, cookie de sessão httpOnly). */
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await r.json();
  } catch {}
  if (!r.ok) {
    const d = data as { error?: string; code?: string } | null;
    // sessão expirada: volta para o login certo (painel de administração ou sistema da loja); o próprio login não redireciona
    if (r.status === 401 && typeof window !== "undefined" && !path.includes("/auth/login")) window.location.href = path.startsWith("/api/admin") ? "/admin/entrar" : "/login";
    throw new ApiError(r.status, d?.error ?? "Falha na operação.", d?.code);
  }
  return data as T;
}

/**
 * Executa uma ação de negócio: mostra feedback, evita clique duplo (pending) e atualiza os dados do servidor.
 */
export function useAction() {
  const toast = useToast();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string | ((r: T) => string | null), opts: { refresh?: boolean } = {}): Promise<T | undefined> => {
      if (pending) return undefined;
      setPending(true);
      try {
        const r = await fn();
        const msg = typeof success === "function" ? success(r) : success;
        if (msg) toast(msg, "success");
        if (opts.refresh !== false) router.refresh();
        return r;
      } catch (e) {
        toast(e instanceof Error ? e.message : "Falha na operação.", "danger");
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [pending, toast, router],
  );
  return { run, pending };
}
