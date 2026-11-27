"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, Boxes, CircleDollarSign, TrendingDown, Wallet } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Notice, Stat, Table, Td, Th, Tr } from "@/components/ui";
import { AgingChart, SimpleBars, CHART_COLORS } from "@/components/charts";
import { formatBRL } from "@/lib/money";
import { addDays, daysBetween, formatDate } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { AppliedFilters, InventoryFilterBar, useInventoryFilters } from "./filters";
import { RiskBadge } from "./shared";

export function OverviewTab() {
  const { state } = useMock();
  const f = useInventoryFilters();
  const { cards, inv } = f;
  const cfg = state.settings.inventory;

  const dueData = useMemo(() => {
    const groups = new Map<string, number>();
    const horizon = addDays(inv.ref, 60);
    let overdue = 0;
    for (const i of f.installments) {
      const open = i.amountCents - i.paidCents;
      if (open <= 0) continue;
      if (i.dueDate < inv.ref) {
        overdue += open;
        continue;
      }
      if (i.dueDate > horizon) continue;
      const week = Math.floor(daysBetween(inv.ref, i.dueDate) / 7);
      const start = addDays(inv.ref, week * 7);
      const label = `${start.slice(8, 10)}/${start.slice(5, 7)}`;
      groups.set(label, (groups.get(label) ?? 0) + open);
    }
    const rows = [...groups.entries()].map(([semana, v]) => ({ semana: `Sem. ${semana}`, valor: v / 100 }));
    return overdue ? [{ semana: "Vencidas", valor: overdue / 100 }, ...rows] : rows;
  }, [f.installments, inv.ref]);

  const ranking = useMemo(() => [...f.products].filter((p) => p.stagnantCapitalCents > 0).sort((a, b) => b.stagnantCapitalCents - a.stagnantCapitalCents).slice(0, 8), [f.products]);

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar f={f} />
          <AppliedFilters applied={f.applied} />
          <p className="text-xs text-ink-3">
            Valores de {formatDate(inv.ref)}. Conta como parado o lote com mais de {cfg.stagnantAgeDays} dias ou o produto sem venda há {cfg.noSaleDays} dias.{" "}
            <Link href={`${B}/configuracoes?tab=inventario`} className="text-brand-700 hover:underline">
              Alterar parâmetros
            </Link>
          </p>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat
          label="Capital total em estoque"
          value={formatBRL(cards.capitalTotal)}
          hint={cards.unknownCostLots ? `${cards.unknownCostLots} lote(s) / ${cards.unknownCostUnits} un. sem custo — não incluídos` : "todos os lotes com custo conhecido"}
          icon={<Boxes className="size-4" />}
          tone="purple"
          footnote="Σ saldo do lote × custo de aquisição. Não usa preço de venda; total parcial quando há registros sem custo."
        />
        <Stat label="Capital em estoque parado" value={formatBRL(cards.stagnantCapital)} hint={`${cards.stagnantLots} lote(s)`} icon={<TrendingDown className="size-4" />} tone="warning" href={`${B}/inventario?tab=parado`} footnote="Soma deduplicada por lote (um lote parado por idade e sem venda conta uma vez)." />
        <Stat label="Capital pago ainda parado" value={formatBRL(cards.paidStagnantCapital)} icon={<Wallet className="size-4" />} tone="warning" href={`${B}/inventario?tab=parado&filtro=PAGO_PARADO`} footnote="Estimativa de atribuição: capital × fração do custo do lote paga ao fornecedor (rateio proporcional)." />
        <Stat label="Fornecedor: a vencer / vencido" value={formatBRL(cards.dueOpen)} hint={`Vencido: ${formatBRL(cards.overdueOpen)}`} icon={<CircleDollarSign className="size-4" />} tone={cards.overdueOpen ? "danger" : "info"} href={`${B}/inventario?tab=prazos`} footnote="Saldo efetivamente em aberto das parcelas (pagamentos reais até a referência)." />
        <Stat label="SKUs com risco de giro" value={cards.riskSkus} hint="giro após vencimento, sem previsão ou parcela vencida" icon={<AlertTriangle className="size-4" />} tone={cards.riskSkus ? "danger" : "neutral"} href={`${B}/inventario?tab=prazos`} footnote="Contagem distinta de SKUs; projeção linear, não garantia." />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Envelhecimento do estoque" subtitle="Valor a custo e unidades por faixa de idade do lote" />
          <CardBody>
            {f.lots.length ? <AgingChart data={f.aging} /> : <EmptyState title="Sem lotes com saldo para os filtros" />}
            <div className="mt-3 overflow-x-auto scroll-thin">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-ink-3">
                    <th className="py-1 text-left font-medium">Faixa (dias)</th>
                    <th className="py-1 text-right font-medium">Unidades</th>
                    <th className="py-1 text-right font-medium">Valor a custo</th>
                    <th className="py-1 text-right font-medium">Un. sem custo</th>
                  </tr>
                </thead>
                <tbody>
                  {f.aging.map((a) => (
                    <tr key={a.label} className="border-t border-line-2">
                      <td className="py-1">{a.label}</td>
                      <td className="py-1 text-right tabular">{a.units}</td>
                      <td className="py-1 text-right tabular">{formatBRL(a.valueCents)}</td>
                      <td className="py-1 text-right tabular">{a.unknownCostUnits || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Vencimentos próximos" subtitle="Saldo em aberto de parcelas de fornecedor por semana (próximos 60 dias) e vencidas" actions={<ButtonLink size="sm" href={`${B}/inventario?tab=prazos`}>Prazos e pagamentos</ButtonLink>} />
          <CardBody>
            {dueData.length ? <SimpleBars data={dueData} dataKey="valor" nameKey="semana" label="Saldo em aberto por semana de vencimento" money color={CHART_COLORS.amber} height={260} /> : <EmptyState title="Nenhuma parcela em aberto" />}
            <p className="mt-2 text-xs text-ink-3">Somente saldo efetivamente em aberto. Pagar o fornecedor não significa que a mercadoria se pagou pelas vendas.</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Ranking por valor parado" subtitle="Ordenado pelo capital a custo em lotes parados (não pela quantidade)" actions={<ButtonLink size="sm" href={`${B}/inventario?tab=parado`}>Ver estoque parado</ButtonLink>} />
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>SKU</Th>
              <Th>Produto</Th>
              <Th align="right">Saldo</Th>
              <Th align="right">Capital parado</Th>
              <Th align="right">Idade mais antiga</Th>
              <Th align="right">Dias sem venda</Th>
              <Th>Risco</Th>
            </tr>
          </thead>
          <tbody>
            {ranking.map((p, i) => (
              <Tr key={`${p.productId}-${p.warehouseKey}`}>
                <Td className="tabular text-ink-3">{i + 1}</Td>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`${B}/inventario/sku/${p.productId}`} className="text-brand-700 hover:underline">
                    {p.sku}
                  </Link>
                </Td>
                <Td>{p.productName}</Td>
                <Td align="right">{p.balance}</Td>
                <Td align="right">{formatBRL(p.stagnantCapitalCents)}</Td>
                <Td align="right">{p.oldestAgeDays != null ? `${p.oldestAgeDays} dias` : "N/D"}</Td>
                <Td align="right">
                  {p.daysWithoutSale != null ? `${p.daysWithoutSale}` : "N/D"}
                  {p.neverSold && <span className="block text-[11px] text-ink-3">sem vendas registradas</span>}
                </Td>
                <Td>
                  <RiskBadge level={p.riskLevel} />
                  {p.riskReasons && <span className="mt-0.5 block text-[11px] text-ink-3">{p.riskReasons}</span>}
                </Td>
              </Tr>
            ))}
            {!ranking.length && (
              <tr>
                <Td colSpan={8}>
                  <EmptyState title="Nenhum capital parado pelos critérios atuais" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>

      {f.lots.some((l) => l.flags.includes("DADOS_FALTANTES")) && (
        <Notice tone="warning" title="Alertas de qualidade de dados">
          {f.lots
            .filter((l) => l.flags.includes("DADOS_FALTANTES"))
            .map((l) => (
              <span key={l.lotId} className="mr-3 inline-flex items-center gap-1">
                <Link href={`${B}/inventario/sku/${l.productId}?lote=${l.lotId}`} className="font-medium underline">
                  {l.sku}
                </Link>
                <Badge withIcon={false}>{l.warehouseName}</Badge> faltam: {l.missingFields.join(", ")}
              </span>
            ))}
        </Notice>
      )}
    </div>
  );
}
