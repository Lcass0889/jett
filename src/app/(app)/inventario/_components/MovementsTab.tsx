"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { Card, EmptyState, Field, Input, Pagination, Select, Table, Td, Th, Tr, cx } from "@/components/ui";
import { MOVEMENT_TYPE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { useDebouncedParam, useUrl, type Any } from "./shared";

/** Movimentações com filtros e paginação no servidor. `embedded` = dentro do detalhe do SKU. */
export function MovementsTab({ data, warehouses, embedded }: { data: Any; warehouses: { id: string; name: string }[]; embedded?: boolean }) {
  const { get, set } = useUrl();
  const [q, setQ] = useDebouncedParam("mq");
  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-line-2 p-4">
        {!embedded && (
          <div className="min-w-[200px] flex-1">
            <Field label="Buscar produto" htmlFor="mv-q">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                <Input id="mv-q" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU ou nome do produto" />
              </div>
            </Field>
          </div>
        )}
        <div className="w-48">
          <Field label="Tipo" htmlFor="mv-tipo">
            <Select id="mv-tipo" value={get("tipo")} onChange={(e) => set({ tipo: e.target.value, mpagina: null })}>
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
            <Select id="mv-wh" value={get("mdeposito")} onChange={(e) => set({ mdeposito: e.target.value, mpagina: null })}>
              <option value="">Todos</option>
              {warehouses.map((w) => (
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
            {!embedded && <Th>SKU</Th>}
            <Th>Depósito</Th>
            <Th align="right">Quantidade</Th>
            <Th>Motivo</Th>
            <Th>Responsável</Th>
          </tr>
        </thead>
        <tbody>
          {(data.items as Any[]).map((m) => (
            <Tr key={m.id}>
              <Td className="whitespace-nowrap text-ink-3">{formatDateTime(m.createdAt)}</Td>
              <Td className="whitespace-nowrap">{MOVEMENT_TYPE_LABEL[m.type] ?? m.type}</Td>
              {!embedded && (
                <Td className="whitespace-nowrap">
                  <Link href={`/inventario/sku/${m.productId}`} className="font-medium text-brand-700 hover:underline">
                    {m.product?.sku ?? "—"}
                  </Link>
                </Td>
              )}
              <Td className="whitespace-nowrap">{m.warehouseName}</Td>
              <Td align="right">
                <span className={cx("font-medium", m.quantityDelta > 0 ? "text-ok" : "text-bad")}>
                  {m.quantityDelta > 0 ? "+" : "−"}
                  {Math.abs(m.quantityDelta)}
                </span>
                <span className="sr-only">{m.quantityDelta > 0 ? " entrada" : " saída"}</span>
              </Td>
              <Td className="text-ink-2">
                {m.reason}
                {m.orderId && m.orderNumber && (
                  <Link href={`/vendas/${m.orderId}`} className="ml-1 text-xs text-brand-700 hover:underline">
                    (pedido #{m.orderNumber})
                  </Link>
                )}
              </Td>
              <Td className="whitespace-nowrap">{m.actorName}</Td>
            </Tr>
          ))}
          {!data.items.length && (
            <tr>
              <Td colSpan={7}>
                <EmptyState title="Nenhuma movimentação encontrada" description="Vendas, cancelamentos, compras, ajustes e transferências aparecem aqui automaticamente." />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => set({ mpagina: String(p) }, { keepPage: true })} />
    </Card>
  );
}
