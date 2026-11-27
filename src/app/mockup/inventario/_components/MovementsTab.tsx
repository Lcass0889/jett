"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Card, EmptyState, Field, Input, Pagination, Select, Table, Td, Th, Tr, cx } from "@/components/ui";
import { MOVEMENT_TYPE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { normalize } from "@/lib/ai-intents";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";

const PAGE = 25;

export function MovementsTab({ productId }: { productId?: string }) {
  const { state } = useMock();
  const [type, setType] = useQueryParam("tipo", "");
  const [q, setQ] = useQueryParam("mq", "");
  const [wh, setWh] = useQueryParam("deposito", "");
  const [page, setPage] = useState(1);
  const pById = useMemo(() => new Map(state.products.map((p) => [p.id, p])), [state.products]);
  const wName = useMemo(() => new Map(state.warehouses.map((w) => [w.id, w.name])), [state.warehouses]);
  const rows = useMemo(() => {
    const n = normalize(q);
    return [...state.movements]
      .filter((m) => !productId || m.productId === productId)
      .filter((m) => !type || m.type === type)
      .filter((m) => !wh || m.warehouseId === wh)
      .filter((m) => {
        if (!n) return true;
        const p = pById.get(m.productId);
        return normalize(`${p?.sku} ${p?.name} ${m.reason} ${m.actor}`).includes(n);
      })
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [state.movements, type, wh, q, pById, productId]);
  useEffect(() => setPage(1), [type, wh, q]);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const orderNumber = (id?: string) => (id ? state.orders.find((o) => o.id === id)?.number : undefined);

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-line-2 p-4">
        {!productId && (
          <div className="min-w-[200px] flex-1">
            <Field label="Buscar" htmlFor="mv-q">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <Input id="mv-q" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU, produto, motivo ou responsável" />
              </div>
            </Field>
          </div>
        )}
        <div className="w-48">
          <Field label="Tipo" htmlFor="mv-tipo">
            <Select id="mv-tipo" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(MOVEMENT_TYPE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="w-44">
          <Field label="Depósito" htmlFor="mv-wh">
            <Select id="mv-wh" value={wh} onChange={(e) => setWh(e.target.value)}>
              <option value="">Todos</option>
              {state.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Data</Th>
            <Th>Tipo</Th>
            {!productId && <Th>SKU</Th>}
            <Th>Depósito</Th>
            <Th align="right">Quantidade</Th>
            <Th>Motivo</Th>
            <Th>Responsável</Th>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((m) => {
            const p = pById.get(m.productId);
            const num = orderNumber(m.orderId);
            return (
              <Tr key={m.id}>
                <Td className="whitespace-nowrap text-ink-3">{formatDateTime(m.at)}</Td>
                <Td className="whitespace-nowrap">{MOVEMENT_TYPE_LABEL[m.type] ?? m.type}</Td>
                {!productId && (
                  <Td className="whitespace-nowrap">
                    <Link href={`${B}/inventario/sku/${m.productId}`} className="font-medium text-brand-700 hover:underline">
                      {p?.sku ?? "—"}
                    </Link>
                  </Td>
                )}
                <Td className="whitespace-nowrap">{m.warehouseId ? wName.get(m.warehouseId) : "—"}</Td>
                <Td align="right">
                  <span className={cx("font-medium", m.quantityDelta > 0 ? "text-ok" : "text-bad")}>
                    {m.quantityDelta > 0 ? "+" : "−"}
                    {Math.abs(m.quantityDelta)}
                  </span>
                  <span className="sr-only">{m.quantityDelta > 0 ? " entrada" : " saída"}</span>
                </Td>
                <Td className="text-ink-2">
                  {m.reason}
                  {num && m.orderId && (
                    <Link href={`${B}/vendas/${m.orderId}`} className="ml-1 text-xs text-brand-700 hover:underline">
                      (pedido #{num})
                    </Link>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{m.actor}</Td>
              </Tr>
            );
          })}
          {!pageRows.length && (
            <tr>
              <Td colSpan={7}>
                <EmptyState title="Nenhuma movimentação encontrada" description="Vendas, cancelamentos, compras, ajustes e transferências aparecem aqui automaticamente." />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
    </Card>
  );
}
