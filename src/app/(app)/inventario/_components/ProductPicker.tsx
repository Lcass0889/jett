"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { cx } from "@/components/ui";

export type PickedProduct = { id: string; sku: string; name: string; priceCents: number; quantity: number; tracksStock: boolean };

/** Seletor de produto com busca no servidor (não carrega o catálogo inteiro — preparado para dezenas de milhares de SKUs). */
export function ProductPicker({ id, value, onChange, stockOnly = true, label }: { id: string; value: PickedProduct | null; onChange: (p: PickedProduct | null) => void; stockOnly?: boolean; label?: string }) {
  const [q, setQ] = useState(value ? `${value.sku} — ${value.name}` : "");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PickedProduct[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setQ(value ? `${value.sku} — ${value.name}` : ""), [value]);
  useEffect(() => {
    if (!open) return;
    const term = value && q === `${value.sku} — ${value.name}` ? "" : q;
    const t = setTimeout(() => {
      api<PickedProduct[]>(`/api/products?q=${encodeURIComponent(term)}${stockOnly ? "&estoque=1" : ""}&limite=15`)
        .then(setItems)
        .catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open, stockOnly, value]);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);
  return (
    <div ref={box} className="relative">
      <input
        id={id}
        aria-label={label}
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        placeholder="Buscar SKU ou nome…"
        autoComplete="off"
        className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
      {open && (
        <div className="absolute left-0 right-0 top-11 z-50 max-h-60 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-xl scroll-thin" role="listbox">
          {items.length === 0 && <p className="px-3 py-2 text-sm text-ink-3">Nenhum produto encontrado.</p>}
          {items.map((p) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={value?.id === p.id}
              onClick={() => {
                onChange(p);
                setOpen(false);
              }}
              className={cx("flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-canvas", value?.id === p.id && "bg-brand-50")}
            >
              <span className="min-w-0 truncate">
                <span className="font-medium">{p.sku}</span> — {p.name}
              </span>
              <span className="shrink-0 text-xs text-ink-3">{p.tracksStock ? `saldo ${p.quantity}` : "serviço"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
