"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { Badge } from "@/components/ui";
import { FULFILLMENT_LABEL, ORDER_STATUS_LABEL } from "@/lib/constants";

export function OrderStatusBadge({ status }: { status: string }) {
  const tone = status === "CONFIRMED" ? "success" : status === "CANCELLED" ? "danger" : "neutral";
  return <Badge tone={tone}>{ORDER_STATUS_LABEL[status] ?? status}</Badge>;
}

export function FulfillmentBadge({ status }: { status: string }) {
  const tone = status === "CONCLUIDO" ? "success" : status === "ENVIADO" || status === "EM_PREPARACAO" ? "info" : "neutral";
  return (
    <Badge tone={tone} withIcon={false}>
      {FULFILLMENT_LABEL[status] ?? status}
    </Badge>
  );
}

const TAG_TONE: Record<string, "purple" | "success" | "info" | "neutral"> = { VIP: "purple", Recorrente: "success", Novo: "info", Inativo: "neutral" };
export function TagBadges({ tags }: { tags: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <Badge key={t} tone={TAG_TONE[t] ?? "neutral"} withIcon={false}>
          {t}
        </Badge>
      ))}
    </span>
  );
}

/** Atualiza parâmetros da URL (o servidor recarrega os dados filtrados). `null`/"" remove o parâmetro. */
export function useUrlParams() {
  const router = useNavRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>, opts: { resetPage?: boolean } = { resetPage: true }) => {
      const n = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === undefined || v === "") n.delete(k);
        else n.set(k, String(v));
      }
      if (opts.resetPage !== false && !("pagina" in patch)) n.delete("pagina");
      const qs = n.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, sp],
  );
  return { get: (k: string) => sp.get(k) ?? "", set };
}

export const newRequestId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
