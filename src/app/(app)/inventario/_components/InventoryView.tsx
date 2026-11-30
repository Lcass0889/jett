"use client";

import { Boxes } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { PageHeader, Tabs } from "@/components/ui";

const KEEP = ["deposito", "categoria", "fornecedor"];

/** Cabeçalho e abas do módulo único Inventário inteligente (sem segundo item de menu). */
export function InventoryHeader({ tab, counts, costs }: { tab: string; counts: { lowStock: number; queue: number; overdue: number; avisos: number }; costs: boolean }) {
  const router = useNavRouter();
  const sp = useSearchParams();
  const go = (k: string) => {
    const n = new URLSearchParams();
    n.set("tab", k);
    for (const key of KEEP) if (sp.get(key)) n.set(key, sp.get(key)!);
    router.push(`/inventario?${n.toString()}`, { scroll: false });
  };
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Boxes className="size-6 text-brand" aria-hidden /> Inventário inteligente
          </span>
        }
        subtitle="Quanto você tem, há quanto tempo está parado, quanto já foi pago ao fornecedor e quanto as vendas já trouxeram de volta."
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={go}
        items={[
          { key: "avisos", label: "Avisos de estoque", count: counts.avisos || undefined },
          { key: "visao", label: "Visão geral" },
          { key: "produtos", label: "Produtos", count: counts.lowStock || undefined },
          { key: "movimentacoes", label: "Movimentações" },
          { key: "compras", label: "Compras e lotes" },
          { key: "parado", label: "Estoque parado", count: costs ? counts.queue || undefined : undefined },
          { key: "prazos", label: "Prazos e pagamentos", count: costs ? counts.overdue || undefined : undefined },
          { key: "giro", label: "Giro e cobertura" },
        ]}
      />
    </>
  );
}
