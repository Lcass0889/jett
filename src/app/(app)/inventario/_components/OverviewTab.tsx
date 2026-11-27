"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, Boxes, CircleDollarSign, TrendingDown, Wallet } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Notice, Stat, Table, Td, Th, Tr } from "@/components/ui";
import { AgingChart, SimpleBars, CHART_COLORS } from "@/components/charts";
import { formatBRL } from "@/lib/money";
import { addDays, daysBetween, formatDate } from "@/lib/dates";
import { AppliedFilters, InventoryFilterBar, appliedFilters, type FilterOptions } from "./filters";
import { RiskBadge, useUrl, type Any } from "./shared";

export function OverviewTab({ overview, extras, settings, options }: { overview: Any; extras: Any; settings: Any; options: FilterOptions }) {
  const { get } = useUrl();
  const { cards, ref } = overview;
  const applied = appliedFilters(options, get);

  const dueData = useMemo(() => {
    const groups = new Map<string, number>();
    let overdue = 0;
    for (const u of overview.upcoming as { date: string; cents: number }[]) {
      if (u.date === "Vencidas") {
        overdue += u.cents;
        continue;
      }
      const week = Math.floor(daysBetween(ref, u.date) / 7);
      const start = addDays(ref, week * 7);
      const label = `${start.slice(8, 10)}/${start.slice(5, 7)}`;
      groups.set(label, (groups.get(label) ?? 0) + u.cents);
    }
    const rows = [...groups.entries()].map(([semana, v]) => ({ semana: `Sem. ${semana}`, valor: v / 100 }));
    return overdue ? [{ semana: "Vencidas", valor: overdue / 100 }, ...rows] : rows;
  }, [overview.upcoming, ref]);

  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar options={options} />
          <AppliedFilters applied={applied} />
          <p className="text-xs text-ink-3">
            Data de referência: <strong className="text-ink-2">{formatDate(ref)}</strong> · janela de vendas: <strong className="text-ink-2">{settings.salesWindowDays} dias</strong> · parado = lote com mais de {settings.stagnantAgeDays} dias ou SKU sem venda há ≥ {settings.noSaleDays} dias.{" "}
            {extras.incomplete > 0 && `${extras.incomplete} SKU(s) com histórico incompleto (legado ou registros posteriores ao início da janela) — velocidade pode estar subestimada.`}{" "}
            <Link href="/configuracoes?tab=inventario" className="text-brand-700 hover:underline">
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
        <Stat label="Capital em estoque parado" value={formatBRL(cards.stagnantCapital)} hint={`${cards.stagnantLots} lote(s)`} icon={<TrendingDown className="size-4" />} tone="warning" href="/inventario?tab=parado" footnote="Soma deduplicada por lote (um lote parado por idade e sem venda conta uma vez)." />
        <Stat label="Capital pago ainda parado" value={formatBRL(cards.paidStagnantCapital)} icon={<Wallet className="size-4" />} tone="warning" href="/inventario?tab=parado&filtro=PAGO_PARADO" footnote="Estimativa de atribuição: capital × fração do custo do lote paga ao fornecedor (rateio proporcional)." />
        <Stat label="Fornecedor: a vencer / vencido" value={formatBRL(cards.dueOpen)} hint={`Vencido: ${formatBRL(cards.overdueOpen)}`} icon={<CircleDollarSign className="size-4" />} tone={cards.overdueOpen ? "danger" : "info"} href="/inventario?tab=prazos" footnote="Saldo efetivamente em aberto das parcelas (pagamentos reais até a referência), contado por parcela — não por lote." />
        <Stat label="SKUs com risco de giro" value={cards.riskSkus} hint="giro após vencimento, sem previsão ou parcela vencida" icon={<AlertTriangle className="size-4" />} tone={cards.riskSkus ? "danger" : "neutral"} href="/inventario?tab=prazos" footnote="Contagem distinta de SKUs; projeção linear, não garantia." />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Envelhecimento do estoque" subtitle="Valor a custo e unidades por faixa de idade do lote" />
          <CardBody>
            {extras.lotsCount ? <AgingChart data={overview.aging} /> : <EmptyState title="Sem lotes com saldo para os filtros" />}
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
                  {(overview.aging as Any[]).map((a) => (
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
          <CardHeader title="Vencimentos próximos" subtitle="Saldo em aberto de parcelas de fornecedor por semana (próximos 60 dias) e vencidas" actions={<ButtonLink size="sm" href="/inventario?tab=prazos">Prazos e pagamentos</ButtonLink>} />
          <CardBody>
            {dueData.length ? <SimpleBars data={dueData} dataKey="valor" nameKey="semana" label="Saldo em aberto por semana de vencimento" money color={CHART_COLORS.amber} height={260} /> : <EmptyState title="Nenhuma parcela em aberto" />}
            <p className="mt-2 text-xs text-ink-3">Somente saldo efetivamente em aberto. Pagar o fornecedor não significa que a mercadoria se pagou pelas vendas.</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Ranking por valor parado" subtitle="Ordenado pelo capital a custo em lotes parados (não pela quantidade)" actions={<ButtonLink size="sm" href="/inventario?tab=parado">Ver estoque parado</ButtonLink>} />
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
            {(extras.ranking as Any[]).map((p, i) => (
              <Tr key={p.id}>
                <Td className="tabular text-ink-3">{i + 1}</Td>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`/inventario/sku/${p.productId}`} className="text-brand-700 hover:underline">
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
            {!extras.ranking.length && (
              <tr>
                <Td colSpan={8}>
                  <EmptyState title="Nenhum capital parado pelos critérios atuais" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>

      {extras.quality.length > 0 && (
        <Notice tone="warning" title="Alertas de qualidade de dados">
          {(extras.quality as Any[]).map((l) => (
            <span key={l.lotId} className="mr-3 inline-flex flex-wrap items-center gap-1">
              <Link href={`/inventario/sku/${l.productId}?lote=${l.lotId}`} className="font-medium underline">
                {l.sku}
              </Link>
              <Badge withIcon={false}>{l.warehouseName}</Badge> faltam: {l.missingFields}
            </span>
          ))}
        </Notice>
      )}
    </div>
  );
}
