"use client";

import { PageHeader, Tabs } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { can } from "@/mockup/logic";
import { inventory } from "@/mockup/selectors";
import { ProductsTab } from "./_components/ProductsTab";
import { MovementsTab } from "./_components/MovementsTab";
import { PurchasesTab } from "./_components/PurchasesTab";
import { OverviewTab } from "./_components/OverviewTab";
import { StagnantTab } from "./_components/StagnantTab";
import { DueTab } from "./_components/DueTab";
import { TurnoverTab } from "./_components/TurnoverTab";
import { CostsNotice } from "./_components/shared";
import { SmartTab } from "./_components/SmartTab";
import { smartAlerts } from "@/mockup/extra-estoque-inteligente";

const COST_TABS = new Set(["compras", "visao", "parado", "prazos", "giro"]);

export default function InventarioPage() {
  const { state } = useMock();
  const costs = can(state, "inventory:costs");
  const [tab, setTab] = useQueryParam("tab", "avisos");
  const inv = inventory(state);
  const lowStock = state.products.filter((p) => p.active && p.tracksStock && p.quantity <= p.minQuantity).length;
  const queue = inv.lots.filter((l) => l.priorityGroup != null).length;
  const smart = smartAlerts(state);
  const overdue = inv.installments.filter((i) => i.dueDate < inv.ref && i.amountCents - i.paidCents > 0).length;

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Estoque"
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={setTab}
        items={[
          { key: "visao", label: "Visão geral" },
          { key: "avisos", label: "Avisos de estoque", count: smart.count || undefined },
          { key: "produtos", label: "Produtos", count: lowStock || undefined },
          { key: "movimentacoes", label: "Movimentações" },
          { key: "compras", label: "Compras e lotes" },
          { key: "parado", label: "Estoque parado", count: costs ? queue || undefined : undefined },
          { key: "prazos", label: "Prazos e pagamentos", count: costs ? overdue || undefined : undefined },
          { key: "giro", label: "Giro e cobertura" },
        ]}
      />
      {COST_TABS.has(tab) && !costs ? (
        <CostsNotice />
      ) : tab === "avisos" ? (
        <SmartTab />
      ) : tab === "produtos" ? (
        <ProductsTab />
      ) : tab === "movimentacoes" ? (
        <MovementsTab />
      ) : tab === "compras" ? (
        <PurchasesTab />
      ) : tab === "parado" ? (
        <StagnantTab />
      ) : tab === "prazos" ? (
        <DueTab />
      ) : tab === "giro" ? (
        <TurnoverTab />
      ) : (
        <OverviewTab />
      )}
    </div>
  );
}
