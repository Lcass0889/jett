"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Download, Lightbulb, Megaphone, Search } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Pagination, Select, Table, Tabs, Td, Th, Tr, useToast } from "@/components/ui";
import { FINANCIAL_STATUS_LABEL, FLAG_LABEL, PRIORITY_GROUP_LABEL, SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL, formatBp } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { normalize } from "@/lib/ai-intents";
import type { LotMetricRow, ProductMetricRow } from "@/lib/stock-engine";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { downloadCsv, toCsv } from "@/mockup/extra-inventario";
import { AppliedFilters, InventoryFilterBar, useInventoryFilters } from "./filters";
import { AskAiButton, FinancialBadge, fmtNum, RiskBadge, SupplierBadge } from "./shared";

const PAGE = 15;

type Row = {
  key: string;
  productId: string;
  lotId?: string;
  sku: string;
  name: string;
  category: string;
  warehouse: string;
  supplier: string;
  balance: number;
  capital: number | null;
  age: number | null;
  daysNoSale: number | null;
  neverSold: boolean;
  velocity: number;
  depletion: number | null;
  nextDue: string | null;
  supplierStatus: string;
  commercialBp: number | null;
  financialStatus: string;
  risk: string;
  riskText: string;
  flags: string[];
};

const STAGNANT = (flags: string[]) => flags.includes("PARADO_IDADE") || flags.includes("PARADO_SEM_VENDA");

const COLUMNS: { key: keyof Row; label: string; num?: boolean }[] = [
  { key: "sku", label: "SKU" },
  { key: "name", label: "Produto" },
  { key: "category", label: "Categoria" },
  { key: "warehouse", label: "Depósito" },
  { key: "supplier", label: "Fornecedor" },
  { key: "balance", label: "Saldo", num: true },
  { key: "capital", label: "Custo em estoque", num: true },
  { key: "age", label: "Idade mais antiga", num: true },
  { key: "daysNoSale", label: "Dias sem venda", num: true },
  { key: "velocity", label: "Vendas/dia", num: true },
  { key: "depletion", label: "Dias p/ esgotar", num: true },
  { key: "nextDue", label: "Próx. vencimento" },
  { key: "supplierStatus", label: "Fornecedor (situação)" },
  { key: "commercialBp", label: "Recuperação", num: true },
  { key: "risk", label: "Risco" },
];

export function StagnantTab() {
  const toast = useToast();
  const f = useInventoryFilters();
  const [view, setView] = useQueryParam("por", "sku");
  const [flag, setFlag] = useQueryParam("filtro", "PARADOS");
  const [q, setQ] = useQueryParam("busca", "");
  const [minAge, setMinAge] = useQueryParam("idade", "");
  const [dueBy, setDueBy] = useQueryParam("venc", "");
  const [sort, setSort] = useState<{ key: keyof Row; dir: "asc" | "desc" }>({ key: "capital", dir: "desc" });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Row | null>(null);

  const queue = useMemo(() => [...f.lots].filter((l) => l.priorityGroup != null).sort((a, b) => a.priorityGroup! - b.priorityGroup! || (b.capitalCents ?? 0) - (a.capitalCents ?? 0)), [f.lots]);

  const productByScope = useMemo(() => new Map(f.inv.products.map((p) => [`${p.productId}|${p.warehouseKey}`, p])), [f.inv.products]);

  const rows: Row[] = useMemo(() => {
    const fromProduct = (p: ProductMetricRow): Row => ({
      key: `${p.productId}|${p.warehouseKey}`,
      productId: p.productId,
      sku: p.sku,
      name: p.productName,
      category: p.category,
      warehouse: p.warehouseKey === "ALL" ? "Todos" : f.inv.lots.find((l) => l.warehouseId === p.warehouseKey)?.warehouseName ?? "—",
      supplier: p.supplierNames || "—",
      balance: p.balance,
      capital: p.capitalCents,
      age: p.oldestAgeDays,
      daysNoSale: p.daysWithoutSale,
      neverSold: p.neverSold,
      velocity: p.velocity,
      depletion: p.coverageDays != null ? Math.ceil(p.coverageDays) : null,
      nextDue: p.nextDueDate,
      supplierStatus: p.supplierStatus,
      commercialBp: p.commercialBp,
      financialStatus: p.financialStatus,
      risk: p.riskLevel,
      riskText: p.riskReasons,
      flags: p.flags,
    });
    const fromLot = (l: LotMetricRow): Row => {
      const pr = productByScope.get(`${l.productId}|${l.warehouseId}`);
      return {
        key: l.lotId,
        productId: l.productId,
        lotId: l.lotId,
        sku: l.sku,
        name: l.productName,
        category: l.category,
        warehouse: l.warehouseName,
        supplier: l.supplierName ?? "—",
        balance: l.quantityRemaining,
        capital: l.capitalCents,
        age: l.ageDays,
        daysNoSale: pr?.daysWithoutSale ?? null,
        neverSold: pr?.neverSold ?? false,
        velocity: pr?.velocity ?? 0,
        depletion: l.depletionDays,
        nextDue: l.nextDueDate,
        supplierStatus: l.supplierStatus,
        commercialBp: l.commercialBp,
        financialStatus: l.financialStatus,
        risk: l.priorityGroup != null ? (l.priorityGroup <= 3 ? "ALTO" : "MEDIO") : STAGNANT(l.flags) ? "MEDIO" : "BAIXO",
        riskText: l.priorityReason ?? "",
        flags: l.flags,
      };
    };
    const base = view === "lote" ? f.lots.map(fromLot) : f.products.filter((p) => p.balance > 0 || p.lotsCount > 0).map(fromProduct);
    const n = normalize(q);
    return base
      .filter((r) => !n || normalize(`${r.sku} ${r.name}`).includes(n))
      .filter((r) => (flag === "TODOS" ? true : flag === "PARADOS" ? STAGNANT(r.flags) : r.flags.includes(flag)))
      .filter((r) => !minAge || (r.age != null && r.age >= Number(minAge)))
      .filter((r) => !dueBy || (r.nextDue != null && r.nextDue <= dueBy))
      .sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        const cmp = av == null && bv == null ? 0 : av == null ? 1 : bv == null ? -1 : typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
        return sort.dir === "asc" ? cmp : av == null || bv == null ? cmp : -cmp;
      });
  }, [view, f.lots, f.products, f.inv.lots, productByScope, q, flag, minAge, dueBy, sort]);
  useEffect(() => setPage(1), [view, q, flag, minAge, dueBy, f.wh, f.cat, f.sup]);

  const exportCsv = () => {
    const headers = ["SKU", "Produto", "Categoria", "Depósito", "Fornecedor", "Saldo", "Custo em estoque (R$)", view === "lote" ? "Idade (dias)" : "Idade mais antiga (dias)", "Dias sem venda", "Vendas/dia", "Dias p/ esgotar", "Próximo vencimento", "Situação fornecedor", "Recuperação comercial (%)", "Recuperação financeira", "Risco", "Motivos"];
    const data = rows.map((r) => [
      r.sku,
      r.name,
      r.category,
      r.warehouse,
      r.supplier,
      r.balance,
      r.capital != null ? (r.capital / 100).toFixed(2).replace(".", ",") : "N/D",
      r.age ?? "N/D",
      r.daysNoSale ?? "N/D",
      r.velocity.toFixed(3).replace(".", ","),
      r.depletion ?? "sem previsão",
      r.nextDue ? formatDate(r.nextDue) : "",
      SUPPLIER_STATUS_LABEL[r.supplierStatus] ?? r.supplierStatus,
      r.commercialBp != null ? (r.commercialBp / 100).toFixed(1).replace(".", ",") : "N/D",
      FINANCIAL_STATUS_LABEL[r.financialStatus] ?? r.financialStatus,
      r.risk,
      r.riskText || r.flags.map((x) => FLAG_LABEL[x]).join(", "),
    ]);
    if (!downloadCsv(`estoque-${view === "lote" ? "lotes" : "skus"}-${f.inv.ref}.csv`, toCsv(headers, data))) toast(`Nesta demonstração online o download fica desativado. No sistema, a planilha sai com ${data.length} linha(s).`, "info");
  };

  const toggleSort = (key: keyof Row) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: COLUMNS.find((c) => c.key === key)?.num ? "desc" : "asc" }));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Fila de prioridades" subtitle="Critérios configuráveis; o primeiro critério atendido define o grupo. Motivos em texto, com os números calculados." />
        <div className="max-h-[360px] divide-y divide-line-2 overflow-y-auto scroll-thin">
          {queue.length === 0 && <EmptyState title="Nenhum lote na fila de prioridades" description="Os critérios atuais não identificaram mercadoria parada, vencimentos em risco ou dados faltantes." />}
          {queue.map((l) => (
            <div key={l.lotId} className="flex flex-wrap items-start gap-3 px-5 py-3">
              <Badge tone={l.priorityGroup! <= 3 ? "danger" : l.priorityGroup === 4 ? "info" : "warning"} className="shrink-0">
                P{l.priorityGroup} · {PRIORITY_GROUP_LABEL[l.priorityGroup!]}
              </Badge>
              <div className="min-w-[220px] flex-1 basis-full sm:basis-0">
                <Link href={`${B}/inventario/sku/${l.productId}?lote=${l.lotId}`} className="text-sm font-medium text-brand-700 hover:underline">
                  {l.sku} — {l.productName}
                </Link>
                <span className="ml-2 text-xs text-ink-3">{l.warehouseName}</span>
                <p className="text-[13px] text-ink-2">{l.priorityReason}</p>
              </div>
              <p className="text-sm font-medium tabular">{formatBRL(l.capitalCents)}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar f={f}>
            <div className="w-52">
              <Field label="Classificação" htmlFor="sp-flag">
                <Select id="sp-flag" value={flag} onChange={(e) => setFlag(e.target.value)}>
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
                <Input id="sp-age" type="number" min={0} value={minAge} onChange={(e) => setMinAge(e.target.value)} />
              </Field>
            </div>
            <div className="w-40">
              <Field label="Vencimento até" htmlFor="sp-due">
                <Input id="sp-due" type="date" value={dueBy} onChange={(e) => setDueBy(e.target.value)} />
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
          <AppliedFilters applied={[...f.applied, flag !== "TODOS" && (flag === "PARADOS" ? "parados" : FLAG_LABEL[flag]), minAge && `idade ≥ ${minAge} dias`, dueBy && `vencimento até ${formatDate(dueBy)}`].filter(Boolean) as string[]} />
        </CardBody>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-4 pt-2">
          <Tabs
            className="mb-[-1px]"
            active={view}
            onChange={setView}
            items={[
              { key: "sku", label: "Por SKU" },
              { key: "lote", label: "Por lote" },
            ]}
          />
          <div className="flex items-center gap-2 pb-2">
            <span className="text-xs text-ink-3">{rows.length} registro(s)</span>
            <Button size="sm" variant="secondary" icon={<Download className="size-4" />} onClick={exportCsv} disabled={!rows.length}>
              Exportar CSV
            </Button>
          </div>
        </div>
        <Table>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <Th key={c.key} align={c.num ? "right" : "left"} onClick={() => toggleSort(c.key)} sorted={sort.key === c.key ? sort.dir : null}>
                  {c.key === "age" && view === "lote" ? "Idade" : c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice((page - 1) * PAGE, page * PAGE).map((r) => (
              <Tr key={r.key} onClick={() => setSelected(r)} selected={selected?.key === r.key}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`${B}/inventario/sku/${r.productId}${r.lotId ? `?lote=${r.lotId}` : ""}`} className="text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                    {r.sku}
                  </Link>
                </Td>
                <Td className="min-w-40">{r.name}</Td>
                <Td className="whitespace-nowrap">{r.category}</Td>
                <Td className="whitespace-nowrap">{r.warehouse}</Td>
                <Td className="min-w-32">{r.supplier}</Td>
                <Td align="right">{r.balance}</Td>
                <Td align="right">{r.capital != null ? formatBRL(r.capital) : "N/D"}</Td>
                <Td align="right">{r.age != null ? r.age : "N/D"}</Td>
                <Td align="right">
                  {r.daysNoSale ?? "N/D"}
                  {r.neverSold && r.daysNoSale != null && <span className="block text-[11px] text-ink-3">sem vendas registradas</span>}
                </Td>
                <Td align="right">{fmtNum(r.velocity)}</Td>
                <Td align="right">{r.depletion != null ? r.depletion : <span className="text-ink-3">sem previsão</span>}</Td>
                <Td className="whitespace-nowrap">{r.nextDue ? formatDate(r.nextDue) : "—"}</Td>
                <Td>
                  <SupplierBadge status={r.supplierStatus} />
                </Td>
                <Td align="right">
                  <span className="block">{formatBp(r.commercialBp)} com.</span>
                  <FinancialBadge status={r.financialStatus} />
                </Td>
                <Td>
                  <RiskBadge level={r.risk} />
                </Td>
              </Tr>
            ))}
            {!rows.length && (
              <tr>
                <Td colSpan={COLUMNS.length}>
                  <EmptyState title="Nenhum item com os filtros atuais" description="Altere a classificação para “Todos os itens” ou remova filtros." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={selected ? `Análise — ${selected.sku}` : "Análise do item"} subtitle="Selecione uma linha da tabela" icon={<Lightbulb className="size-4" />} />
          <CardBody className="space-y-3 text-sm">
            {!selected ? (
              <p className="text-ink-3">Clique em uma linha para ver os motivos e pedir uma explicação à IA.</p>
            ) : (
              <>
                <p className="text-ink-2">{selected.riskText || "Sem motivos de prioridade registrados."}</p>
                <div className="flex flex-wrap gap-1">
                  {selected.flags.map((fl) => (
                    <Badge key={fl} withIcon={false}>
                      {FLAG_LABEL[fl] ?? fl}
                    </Badge>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <ButtonLink size="sm" href={`${B}/inventario/sku/${selected.productId}${selected.lotId ? `?lote=${selected.lotId}` : ""}`}>
                    Abrir detalhes e lotes
                  </ButtonLink>
                  <ButtonLink size="sm" variant="subtle" icon={<Megaphone className="size-4" />} href={`${B}/mailx?tab=campanhas&novo=${selected.productId}`}>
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
