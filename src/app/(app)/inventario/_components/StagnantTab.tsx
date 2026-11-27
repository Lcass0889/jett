"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, Lightbulb, Megaphone, Search } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Pagination, Select, Table, Tabs, Td, Th, Tr, cx } from "@/components/ui";
import { FLAG_LABEL, PRIORITY_GROUP_LABEL } from "@/lib/constants";
import { formatBRL, formatBp } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { AppliedFilters, InventoryFilterBar, appliedFilters, type FilterOptions } from "./filters";
import { AskAiButton, FinancialBadge, fmtNum, flagsOf, RiskBadge, splitReason, SupplierBadge, useDebouncedParam, useUrl, type Any } from "./shared";

type Col = { label: string; sort?: string; num?: boolean };
const SKU_COLS: Col[] = [
  { label: "SKU", sort: "sku" },
  { label: "Produto" },
  { label: "Categoria" },
  { label: "Escopo" },
  { label: "Fornecedor" },
  { label: "Saldo", sort: "saldo", num: true },
  { label: "Custo em estoque", sort: "capital", num: true },
  { label: "Idade mais antiga", sort: "idade", num: true },
  { label: "Dias sem venda", sort: "semvenda", num: true },
  { label: "Vendas/dia", sort: "velocidade", num: true },
  { label: "Dias p/ esgotar", sort: "cobertura", num: true },
  { label: "Próx. vencimento", sort: "vencimento" },
  { label: "Situação fornecedor" },
  { label: "Recuperação", num: true },
  { label: "Risco", sort: "prioridade" },
];
const LOT_COLS: Col[] = [
  { label: "SKU", sort: "sku" },
  { label: "Produto" },
  { label: "Categoria" },
  { label: "Depósito" },
  { label: "Fornecedor" },
  { label: "Saldo", sort: "saldo", num: true },
  { label: "Custo em estoque", sort: "capital", num: true },
  { label: "Idade", sort: "idade", num: true },
  { label: "Pago atribuído", sort: "pago", num: true },
  { label: "Recebido em" },
  { label: "Dias p/ esgotar", sort: "esgotar", num: true },
  { label: "Próx. vencimento", sort: "vencimento" },
  { label: "Situação fornecedor" },
  { label: "Recuperação", num: true },
  { label: "Prioridade", sort: "prioridade" },
];

export function StagnantTab({ queue, replenish, stock, options }: { queue: Any[]; replenish: Any[]; stock: Any; options: FilterOptions }) {
  const { get, set, sp } = useUrl();
  const [q, setQ] = useDebouncedParam("q");
  const [selected, setSelected] = useState<Any | null>(null);
  const view = stock.view as "sku" | "lote";
  const flag = get("filtro", "PARADOS");
  const sort = get("ordem", "capital");
  const dir = get("dir", "desc");
  const cols = view === "lote" ? LOT_COLS : SKU_COLS;
  const whName = (k: string) => (k === "ALL" ? "Todos os depósitos" : options.warehouses.find((w) => w.id === k)?.name ?? "—");
  const exportHref = `/api/stock/export?${new URLSearchParams([...sp.entries()].filter(([k]) => k !== "tab" && k !== "pagina")).toString()}`;
  const applied = [
    ...appliedFilters(options, get),
    flag !== "TODOS" && (flag === "PARADOS" ? "parados" : FLAG_LABEL[flag]),
    get("idade") && `idade ≥ ${get("idade")} dias`,
    get("venc") && `vencimento até ${formatDate(get("venc"))}`,
    get("q") && `busca “${get("q")}”`,
  ].filter(Boolean) as string[];

  const toggleSort = (key: string, num?: boolean) => set({ ordem: key, dir: sort === key ? (dir === "asc" ? "desc" : "asc") : num ? "desc" : "asc" });

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Fila de prioridades" subtitle="Critérios configuráveis; o primeiro critério atendido define o grupo. Motivos em texto, com os números calculados." />
        <div className="max-h-[380px] divide-y divide-line-2 overflow-y-auto scroll-thin">
          {queue.length === 0 && replenish.length === 0 && <EmptyState title="Nenhum item na fila de prioridades" description="Os critérios atuais não identificaram mercadoria parada, vencimentos em risco ou dados faltantes." />}
          {queue.map((l) => (
            <div key={l.lotId} className="flex flex-wrap items-start gap-3 px-5 py-3">
              <Badge tone={l.priorityGroup <= 3 ? "danger" : l.priorityGroup === 4 ? "info" : "warning"} className="shrink-0">
                P{l.priorityGroup} · {PRIORITY_GROUP_LABEL[l.priorityGroup]}
              </Badge>
              <div className="min-w-[220px] flex-1 basis-full sm:basis-0">
                <Link href={`/inventario/sku/${l.productId}?lote=${l.lotId}`} className="text-sm font-medium text-brand-700 hover:underline">
                  {l.sku} — {l.productName}
                </Link>
                <span className="ml-2 text-xs text-ink-3">{l.warehouseName}</span>
                <p className="text-[13px] text-ink-2">{splitReason(l.priorityReason, l.priorityGroup).reason}</p>
              </div>
              <p className="text-sm font-medium tabular">{formatBRL(l.capitalCents)}</p>
            </div>
          ))}
          {replenish.map((p) => (
            <div key={p.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
              <Badge tone="purple" className="shrink-0">
                P6 · {PRIORITY_GROUP_LABEL[6]}
              </Badge>
              <div className="min-w-[220px] flex-1 basis-full sm:basis-0">
                <Link href={`/inventario/sku/${p.productId}`} className="text-sm font-medium text-brand-700 hover:underline">
                  {p.sku} — {p.productName}
                </Link>
                <p className="text-[13px] text-ink-2">
                  Saldo {p.balance} un.; {p.unitsSoldWindow} vendidas na janela; cobertura {p.coverageDays == null ? "sem previsão" : `${fmtNum(p.coverageDays, 1)} dias`}. Revisar reposição — nenhuma compra é feita automaticamente.
                </p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar options={options}>
            <div className="w-52">
              <Field label="Classificação" htmlFor="sp-flag">
                <Select id="sp-flag" value={flag} onChange={(e) => set({ filtro: e.target.value === "PARADOS" ? null : e.target.value })}>
                  <option value="PARADOS">Parados (idade ou sem venda)</option>
                  <option value="TODOS">Todos os itens</option>
                  {Object.entries(FLAG_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="w-28">
              <Field label="Idade mín. (dias)" htmlFor="sp-age">
                <Input id="sp-age" type="number" min={0} defaultValue={get("idade")} onBlur={(e) => set({ idade: e.target.value })} onKeyDown={(e) => e.key === "Enter" && set({ idade: (e.target as HTMLInputElement).value })} />
              </Field>
            </div>
            <div className="w-40">
              <Field label="Vencimento até" htmlFor="sp-due">
                <Input id="sp-due" type="date" value={get("venc")} onChange={(e) => set({ venc: e.target.value })} />
              </Field>
            </div>
            <div className="min-w-[180px] flex-1">
              <Field label="Buscar" htmlFor="sp-q">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
                  <Input id="sp-q" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="SKU ou produto" />
                </div>
              </Field>
            </div>
          </InventoryFilterBar>
          <AppliedFilters applied={applied} />
        </CardBody>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-4 pt-2">
          <Tabs
            className="mb-[-1px]"
            active={view}
            onChange={(k) => set({ por: k === "sku" ? null : k, ordem: null, dir: null })}
            items={[
              { key: "sku", label: "Por SKU" },
              { key: "lote", label: "Por lote" },
            ]}
          />
          <div className="flex items-center gap-2 pb-2">
            <span className="text-xs text-ink-3">{stock.total.toLocaleString("pt-BR")} registro(s)</span>
            <a
              href={exportHref}
              download
              className={cx("inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium hover:bg-canvas", !stock.total && "pointer-events-none opacity-50")}
            >
              <Download className="size-4" /> Exportar CSV
            </a>
          </div>
        </div>
        <Table>
          <thead>
            <tr>
              {cols.map((c) => (
                <Th key={c.label} align={c.num ? "right" : "left"} onClick={c.sort ? () => toggleSort(c.sort!, c.num) : undefined} sorted={c.sort && sort === c.sort ? (dir as "asc" | "desc") : null}>
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view === "sku"
              ? (stock.items as Any[]).map((r) => (
                  <Tr key={r.id} onClick={() => setSelected({ ...r, kind: "sku" })} selected={selected?.id === r.id}>
                    <Td className="whitespace-nowrap font-medium">
                      <Link href={`/inventario/sku/${r.productId}`} className="text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {r.sku}
                      </Link>
                    </Td>
                    <Td className="min-w-40">{r.productName}</Td>
                    <Td className="whitespace-nowrap">{r.category}</Td>
                    <Td className="whitespace-nowrap">{whName(r.warehouseKey)}</Td>
                    <Td className="min-w-32">{r.supplierNames || "—"}</Td>
                    <Td align="right">{r.balance}</Td>
                    <Td align="right">
                      {formatBRL(r.capitalCents)}
                      {r.unknownCostUnits > 0 && <span className="block text-[11px] text-ink-3">+{r.unknownCostUnits} un. sem custo</span>}
                    </Td>
                    <Td align="right">{r.oldestAgeDays ?? "N/D"}</Td>
                    <Td align="right">
                      {r.daysWithoutSale ?? "N/D"}
                      {r.neverSold && r.daysWithoutSale != null && <span className="block text-[11px] text-ink-3">sem vendas registradas</span>}
                    </Td>
                    <Td align="right">{fmtNum(r.velocity)}</Td>
                    <Td align="right">{r.coverageDays != null ? Math.ceil(r.coverageDays) : <span className="text-ink-3">sem previsão</span>}</Td>
                    <Td className="whitespace-nowrap">{r.nextDueDate ? formatDate(r.nextDueDate) : "—"}</Td>
                    <Td>
                      <SupplierBadge status={r.supplierStatus} />
                    </Td>
                    <Td align="right">
                      <span className="block">{formatBp(r.commercialBp)} com.</span>
                      <FinancialBadge status={r.financialStatus} />
                    </Td>
                    <Td>
                      <RiskBadge level={r.riskLevel} />
                    </Td>
                  </Tr>
                ))
              : (stock.items as Any[]).map((l) => (
                  <Tr key={l.id} onClick={() => setSelected({ ...l, kind: "lote" })} selected={selected?.id === l.id}>
                    <Td className="whitespace-nowrap font-medium">
                      <Link href={`/inventario/sku/${l.productId}?lote=${l.lotId}`} className="text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {l.sku}
                      </Link>
                    </Td>
                    <Td className="min-w-40">{l.productName}</Td>
                    <Td className="whitespace-nowrap">{l.category}</Td>
                    <Td className="whitespace-nowrap">{l.warehouseName}</Td>
                    <Td className="min-w-32">{l.supplierName ?? "—"}</Td>
                    <Td align="right">{l.quantityRemaining}</Td>
                    <Td align="right">{l.capitalCents != null ? formatBRL(l.capitalCents) : "N/D"}</Td>
                    <Td align="right">{l.ageDays ?? "N/D"}</Td>
                    <Td align="right">{l.paidCapitalCents != null ? formatBRL(l.paidCapitalCents) : "N/D"}</Td>
                    <Td className="whitespace-nowrap">{l.receivedAt ? formatDate(l.receivedAt) : <span className="text-ink-3">sem data</span>}</Td>
                    <Td align="right">{l.depletionDays != null ? l.depletionDays : <span className="text-ink-3">sem previsão</span>}</Td>
                    <Td className="whitespace-nowrap">{l.nextDueDate ? formatDate(l.nextDueDate) : "—"}</Td>
                    <Td>
                      <SupplierBadge status={l.supplierStatus} />
                    </Td>
                    <Td align="right">
                      <span className="block">{formatBp(l.commercialBp)} com.</span>
                      <FinancialBadge status={l.financialStatus} />
                    </Td>
                    <Td>{l.priorityGroup != null ? <Badge tone={l.priorityGroup <= 3 ? "danger" : "warning"}>P{l.priorityGroup}</Badge> : <span className="text-ink-3">—</span>}</Td>
                  </Tr>
                ))}
            {!stock.items.length && (
              <tr>
                <Td colSpan={cols.length}>
                  <EmptyState title="Nenhum item com os filtros atuais" description="Altere a classificação para “Todos os itens” ou remova filtros." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={stock.page} pageSize={stock.pageSize} total={stock.total} onPage={(p) => set({ pagina: String(p) })} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={selected ? `Análise — ${selected.sku}` : "Análise do item"} subtitle="Selecione uma linha da tabela" icon={<Lightbulb className="size-4" />} />
          <CardBody className="space-y-3 text-sm">
            {!selected ? (
              <p className="text-ink-3">Clique em uma linha para ver os motivos e pedir uma explicação à IA.</p>
            ) : (
              <>
                <p className="text-ink-2">
                  {selected.kind === "sku" ? selected.riskReasons || "Sem motivos de risco registrados." : splitReason(selected.priorityReason, selected.priorityGroup).reason || "Sem motivos de prioridade registrados."}
                </p>
                <div className="flex flex-wrap gap-1">
                  {flagsOf(selected.flags).map((fl) => (
                    <Badge key={fl} withIcon={false}>
                      {FLAG_LABEL[fl] ?? fl}
                    </Badge>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ButtonLink size="sm" href={`/inventario/sku/${selected.productId}${selected.lotId ? `?lote=${selected.lotId}` : ""}`}>
                    Abrir detalhes e lotes
                  </ButtonLink>
                  <ButtonLink size="sm" variant="subtle" icon={<Megaphone className="size-4" />} href={`/mailx?tab=campanhas&novo=${selected.productId}`}>
                    Criar campanha
                  </ButtonLink>
                </div>
                <AskAiButton sku={selected.sku} />
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Ações sugeridas" subtitle="Nenhuma compra, desconto, transferência, pagamento ou baixa é executada automaticamente" />
          <CardBody>
            <ul className="space-y-2 text-sm text-ink-2">
              <li>
                <strong className="text-ink">Revisar novas compras</strong> de SKUs com capital parado ou cobertura excessiva antes de repor.
              </li>
              <li>
                <strong className="text-ink">Negociar prazo com o fornecedor</strong> quando o esgotamento estimado é posterior ao vencimento.
              </li>
              <li>
                <strong className="text-ink">Avaliar promoção ou kit</strong> e campanha para clientes interessados (o gestor confere margem e aprova no MailX).
              </li>
              <li>
                <strong className="text-ink">Transferir entre depósitos</strong> quando outro ponto tem giro maior (aba Produtos → Transferir).
              </li>
              <li>
                <strong className="text-ink">Investigar falta de demanda</strong> (preço, exposição, variante errada).
              </li>
              <li>
                <strong className="text-ink">Cadastrar dados faltantes</strong> (custo, data, parcelas) para liberar os indicadores N/D.
              </li>
            </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
