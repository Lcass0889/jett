"use client";

import { useMemo } from "react";
import { agingBuckets, computeInventoryCards } from "@/lib/stock-engine";
import { Field, Select } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { inventory } from "@/mockup/selectors";

/** Filtros combináveis do inventário (depósito, categoria, fornecedor) aplicados a lotes, SKUs, parcelas, cards e gráficos. */
export function useInventoryFilters() {
  const { state } = useMock();
  const inv = inventory(state);
  const [wh, setWh] = useQueryParam("deposito", "");
  const [cat, setCat] = useQueryParam("categoria", "");
  const [sup, setSup] = useQueryParam("fornecedor", "");
  const data = useMemo(() => {
    const supName = sup ? state.suppliers.find((s) => s.id === sup)?.name ?? "" : "";
    const lots = inv.lots.filter((l) => (!wh || l.warehouseId === wh) && (!cat || l.category === cat) && (!sup || l.supplierId === sup));
    const products = inv.products.filter((p) => p.warehouseKey === (wh || "ALL") && (!cat || p.category === cat) && (!sup || p.supplierNames.split(", ").includes(supName)));
    const purchaseOk = (purchaseId: string) => {
      const p = state.purchases.find((x) => x.id === purchaseId);
      if (!p) return false;
      if (wh && p.warehouseId !== wh) return false;
      if (sup && p.supplierId !== sup) return false;
      if (cat && !p.items.some((i) => state.products.find((x) => x.id === i.productId)?.category === cat)) return false;
      return true;
    };
    const installments = inv.installments.filter((i) => purchaseOk(i.purchaseId));
    const cards = computeInventoryCards(lots, installments, products, inv.ref);
    const aging = agingBuckets(lots);
    const applied = [
      wh && `depósito ${state.warehouses.find((w) => w.id === wh)?.name}`,
      cat && `categoria ${cat}`,
      sup && `fornecedor ${supName}`,
    ].filter(Boolean) as string[];
    return { lots, products, installments, cards, aging, applied };
  }, [inv, wh, cat, sup, state.suppliers, state.purchases, state.products, state.warehouses]);
  const categories = useMemo(() => [...new Set(state.products.filter((p) => p.tracksStock).map((p) => p.category))].sort(), [state.products]);
  return { inv, wh, setWh, cat, setCat, sup, setSup, categories, ...data };
}

export function InventoryFilterBar({ f, children }: { f: ReturnType<typeof useInventoryFilters>; children?: React.ReactNode }) {
  const { state } = useMock();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-44">
        <Field label="Depósito" htmlFor="if-wh">
          <Select id="if-wh" value={f.wh} onChange={(e) => f.setWh(e.target.value)}>
            <option value="">Todos</option>
            {state.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="w-40">
        <Field label="Categoria" htmlFor="if-cat">
          <Select id="if-cat" value={f.cat} onChange={(e) => f.setCat(e.target.value)}>
            <option value="">Todas</option>
            {f.categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="w-48">
        <Field label="Fornecedor" htmlFor="if-sup">
          <Select id="if-sup" value={f.sup} onChange={(e) => f.setSup(e.target.value)}>
            <option value="">Todos</option>
            {state.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {children}
    </div>
  );
}

export function AppliedFilters({ applied }: { applied: string[] }) {
  // sem filtro ativo não há o que dizer
  if (!applied.length) return null;
  return (
    <p className="text-xs text-ink-3">
      <strong className="text-ink-2">Filtrando por</strong> {applied.join(", ")}
    </p>
  );
}
