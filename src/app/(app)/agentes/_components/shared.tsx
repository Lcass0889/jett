"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { useCallback } from "react";
import { MessagesSquare, PackageCheck, ShoppingCart, Truck, type LucideIcon } from "lucide-react";
import { cx } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { AGENTS, type AgentId } from "@/lib/agents";
import type { AgentCommand } from "@/server/agents/config";
import type { AgentsPageData } from "@/server/agents/insights";

/** Dados da página já serializados (datas viram texto). */
export type Data = AgentsPageData;

export const ICON: Record<AgentId, LucideIcon> = { ATENDIMENTO: MessagesSquare, VENDAS: ShoppingCart, POS_VENDA: PackageCheck, FORNECEDORES: Truck };
export const hm = (iso: string | Date) => formatDateTime(iso).slice(11).trim();

/** Um comando da Central (/api/agents), com aviso de sucesso e atualização da página. */
export function useAgentCmd() {
  const { run, pending } = useAction();
  const cmd = useCallback((c: AgentCommand, msg?: string) => run(() => api("/api/agents", { body: c }), msg), [run]);
  return { cmd, run, pending };
}

/** Altera vários parâmetros da URL numa única navegação. */
export function useSetQuery() {
  const router = useNavRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, sp],
  );
}

export function AgentChip({ id, small }: { id: AgentId; small?: boolean }) {
  const a = AGENTS[id];
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full font-semibold", small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs")} style={{ background: a.soft, color: a.color }}>
      <span className="size-1.5 rounded-full" style={{ background: a.color }} aria-hidden />
      {a.name}
    </span>
  );
}

export function AgentIcon({ id, size = "md" }: { id: AgentId; size?: "md" | "lg" }) {
  const a = AGENTS[id];
  const Icon = ICON[id];
  return (
    <span className={cx("grid shrink-0 place-items-center rounded-xl", size === "lg" ? "size-12" : "size-10")} style={{ background: a.soft, color: a.color }} aria-hidden>
      <Icon className={size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}
