"use client";

/**
 * Onde as telas do painel /admin rodam. No sistema real: endereço /admin e a API do servidor.
 * Na demonstração (/mockup-publico/admin): outro endereço e ações sobre os dados fictícios do navegador.
 * As telas são as mesmas nos dois lugares; só o ambiente muda.
 */
import { createContext, useContext } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export type AdminEnv = {
  /** prefixo dos endereços do painel ("/admin" no sistema real) */
  base: string;
  /** chama uma rota do painel (ex.: "/api/admin/command") e devolve a resposta */
  call: <T = unknown>(path: string, body: Record<string, unknown>) => Promise<T>;
  /** navegação depois de entrar, sair ou trocar a senha */
  go: (href: string) => void;
  /** demonstração: mostra avisos de que nada é de verdade */
  demo?: boolean;
};

const realEnv: AdminEnv = {
  base: "/admin",
  call: (path, body) => api(path, { body }),
  go: (href) => {
    window.location.href = href;
  },
};

const Ctx = createContext<AdminEnv | null>(null);

export function AdminEnvProvider({ env, children }: { env: AdminEnv; children: React.ReactNode }) {
  return <Ctx.Provider value={env}>{children}</Ctx.Provider>;
}

export function useAdminEnv(): AdminEnv {
  return useContext(Ctx) ?? realEnv;
}

/** Navegação interna do painel respeitando o prefixo do ambiente. */
export function useAdminNav() {
  const env = useAdminEnv();
  const router = useRouter();
  return { base: env.base, push: (path: string) => router.push(`${env.base}${path}`) };
}
