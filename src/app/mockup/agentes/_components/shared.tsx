"use client";

import { MessagesSquare, PackageCheck, ShoppingCart, Truck, type LucideIcon } from "lucide-react";
import { cx } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { AGENTS } from "@/mockup/agents";
import type { MAgentId } from "@/mockup/types";

export const ICON: Record<MAgentId, LucideIcon> = { ATENDIMENTO: MessagesSquare, VENDAS: ShoppingCart, POS_VENDA: PackageCheck, FORNECEDORES: Truck };
export const hm = (iso: string) => formatDateTime(iso).slice(11).trim();

export function AgentChip({ id, small }: { id: MAgentId; small?: boolean }) {
  const a = AGENTS[id];
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full font-semibold", small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs")} style={{ background: a.soft, color: a.color }}>
      <span className="size-1.5 rounded-full" style={{ background: a.color }} aria-hidden />
      {a.name}
    </span>
  );
}

export function AgentIcon({ id, size = "md" }: { id: MAgentId; size?: "md" | "lg" }) {
  const a = AGENTS[id];
  const Icon = ICON[id];
  return (
    <span className={cx("grid shrink-0 place-items-center rounded-xl", size === "lg" ? "size-12" : "size-10")} style={{ background: a.soft, color: a.color }} aria-hidden>
      <Icon className={size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}
