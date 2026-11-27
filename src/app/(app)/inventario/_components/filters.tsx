"use client";

import { Field, Select } from "@/components/ui";
import { useUrl } from "./shared";

export type FilterOptions = { warehouses: { id: string; name: string }[]; suppliers: { id: string; name: string }[]; categories: string[] };

/** Filtros combináveis (depósito, categoria, fornecedor) — aplicados no servidor a cards, gráficos e tabelas. */
export function InventoryFilterBar({ options, children }: { options: FilterOptions; children?: React.ReactNode }) {
  const { get, set } = useUrl();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-44">
        <Field label="Depósito" htmlFor="if-wh">
          <Select id="if-wh" value={get("deposito")} onChange={(e) => set({ deposito: e.target.value })}>
            <option value="">Todos</option>
            {options.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="w-40">
        <Field label="Categoria" htmlFor="if-cat">
          <Select id="if-cat" value={get("categoria")} onChange={(e) => set({ categoria: e.target.value })}>
            <option value="">Todas</option>
            {options.categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="w-48">
        <Field label="Fornecedor" htmlFor="if-sup">
          <Select id="if-sup" value={get("fornecedor")} onChange={(e) => set({ fornecedor: e.target.value })}>
            <option value="">Todos</option>
            {options.suppliers.map((s) => (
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

export function appliedFilters(options: FilterOptions, get: (k: string) => string): string[] {
  const wh = get("deposito");
  const cat = get("categoria");
  const sup = get("fornecedor");
  return [wh && `depósito ${options.warehouses.find((w) => w.id === wh)?.name ?? "?"}`, cat && `categoria ${cat}`, sup && `fornecedor ${options.suppliers.find((s) => s.id === sup)?.name ?? "?"}`].filter(Boolean) as string[];
}

export function AppliedFilters({ applied }: { applied: string[] }) {
  return (
    <p className="text-xs text-ink-3">
      <strong className="text-ink-2">Filtros aplicados:</strong> {applied.length ? applied.join(" · ") : "nenhum"} (afetam cards, gráficos e tabelas desta aba; calculados no servidor).
    </p>
  );
}
