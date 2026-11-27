"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, Calculator, Database } from "lucide-react";
import { Badge, Card, CardBody, CardHeader, EmptyState, KeyValue, Notice, PageHeader, Stat, Table, Td, Th, Tr, cx } from "@/components/ui";
import { CHANNEL_LABEL, LOT_SOURCE_LABEL, ORDER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL, formatBp } from "@/lib/money";
import { daysBetween, formatDate, formatDateTime } from "@/lib/dates";
import { MovementsTab } from "../../_components/MovementsTab";
import { AskAiButton, CashRiskBadge, DueRiskBadge, dk, FinancialBadge, FlagBadges, flagsOf, fmtNum, RiskBadge, splitReason, stockStatusOf, StockStatusBadge, SupplierBadge, type Any } from "../../_components/shared";

function installmentStatus(dueDate: string, amount: number, paid: number, ref: string) {
  if (amount - paid <= 0) return "PAGO";
  if (dueDate < ref) return "VENCIDO";
  if (paid > 0) return "PARCIAL";
  return "A_VENCER";
}

export function SkuView({ d, movements, lotLabels, highlight }: { d: Any; movements: Any; lotLabels: Record<string, string>; highlight: string | null }) {
  const { product, costs, ref, settings } = d;
  const W = settings.salesWindowDays;
  const metric = (d.metrics as Any[]).find((m) => m.warehouseKey === "ALL");
  const units = metric?.unitsSoldWindow ?? 0;
  const lotRows = d.lotMetrics as Any[];
  const balances = (d.warehouses as Any[]).map((w) => ({ id: w.id, name: w.name, quantity: (d.lots as Any[]).filter((l) => l.warehouseId === w.id).reduce((a, l) => a + l.quantityRemaining, 0) }));
  const lotsTotal = balances.reduce((a, b) => a + b.quantity, 0);

  useEffect(() => {
    if (!highlight) return;
    const t = setTimeout(() => document.getElementById(`lote-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => clearTimeout(t);
  }, [highlight]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        breadcrumb={
          <Link href={`/inventario?tab=${costs ? "parado" : "produtos"}`} className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="size-3.5" /> Inventário inteligente
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {product.sku} <span className="font-normal text-ink-3">— {product.name}</span>
          </span>
        }
        subtitle={product.description}
        actions={
          <>
            <StockStatusBadge status={stockStatusOf(product)} />
            {!product.active && <Badge>Inativo</Badge>}
            {metric && costs && <RiskBadge level={metric.riskLevel} />}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Cadastro" />
          <CardBody>
            <KeyValue
              items={[
                ["Categoria", product.category],
                ["Preço de venda", formatBRL(product.priceCents)],
                ["Nome-base / variante", `${product.baseName ?? "—"} / ${product.variant ?? "—"}`],
                ["Controle de estoque", product.tracksStock ? "Sim" : "Não (serviço) — Não se aplica"],
                ["Saldo total", product.tracksStock ? `${product.quantity} un.` : "Não se aplica"],
                ["Estoque mínimo", product.tracksStock ? product.minQuantity : "—"],
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Saldo por depósito" subtitle="Soma dos lotes; reconcilia com o saldo do produto" />
          <CardBody className="space-y-2 text-sm">
            {balances.map((b) => (
              <div key={b.id} className="flex justify-between">
                <span>{b.name}</span>
                <span className="font-medium tabular">{b.quantity} un.</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-line-2 pt-2 font-medium">
              <span>Total dos lotes</span>
              <span className="tabular">{lotsTotal} un.</span>
            </div>
            {product.tracksStock && lotsTotal !== product.quantity && <Notice tone="danger">Saldo do produto ({product.quantity}) não reconcilia com os lotes ({lotsTotal}).</Notice>}
          </CardBody>
        </Card>
      </div>

      {!product.tracksStock && <Notice tone="info">Serviço sem controle de quantidade: vendas não movimentam estoque e não há lotes, idade ou giro.</Notice>}

      {product.tracksStock && !costs && (
        <Notice tone="info" title="Indicadores financeiros ocultos">
          Custos, capital, pagamentos ao fornecedor e recuperação de custo são visíveis somente para gestores e administradores.
        </Notice>
      )}

      {product.tracksStock && costs && metric && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Capital em estoque" value={formatBRL(metric.capitalCents)} hint={metric.unknownCostUnits ? `+${metric.unknownCostUnits} un. sem custo` : "a custo de aquisição"} />
            <Stat label="Idade média / mais antiga" value={metric.avgAgeDays != null ? `${fmtNum(metric.avgAgeDays, 1)} d` : "N/D"} hint={metric.oldestAgeDays != null ? `lote mais antigo: ${metric.oldestAgeDays} dias` : "sem data conhecida"} />
            <Stat label="Dias sem vender" value={metric.daysWithoutSale ?? "N/D"} hint={metric.neverSold ? "sem vendas registradas (desde o 1º recebimento)" : metric.lastSaleAt ? `última venda ${formatDate(metric.lastSaleAt)}` : undefined} />
            <Stat label="Vendas/dia" value={fmtNum(metric.velocity)} hint={`${units} un. em ${W} dias`} />
            <Stat label="Cobertura" value={metric.coverageDays != null ? `${fmtNum(metric.coverageDays, 1)} dias` : "sem previsão"} hint={metric.depletionDate ? `esgota em ${formatDate(metric.depletionDate)}` : undefined} />
            <Stat label="Giro (período)" value={metric.turnover != null ? `${fmtNum(metric.turnover)}×` : "N/D"} hint={`CMV ${formatBRL(metric.cogsWindowCents)}`} />
          </div>

          <Card>
            <CardHeader title="Como os números foram calculados" subtitle={`Referência ${formatDate(ref)} · janela ${W} dias · projeções lineares, não garantias`} icon={<Calculator className="size-4" />} actions={<AskAiButton sku={product.sku} />} />
            <CardBody className="grid gap-3 text-sm md:grid-cols-2">
              <Formula title="Velocidade de vendas" expr={`${units} un. ÷ ${W} dias = ${fmtNum(metric.velocity, 3)} un./dia`} note={metric.historyComplete ? "Histórico cobre a janela." : "Histórico incompleto (legado ou registros após o início da janela): pode subestimar a demanda."} />
              <Formula
                title="Cobertura / dias para esgotar"
                expr={metric.balance === 0 ? "Saldo zero → 0 dias" : units > 0 ? `${metric.balance} ÷ (${units}/${W}) = ${fmtNum(metric.coverageDays, 2)} dias → ${formatDate(metric.depletionDate)}` : "Sem vendas na janela → sem previsão (não é 0 nem data inventada)"}
              />
              <Formula
                title="Capital em estoque"
                expr={(lotRows.filter((l) => l.unitCostCents != null).map((l) => `${l.quantityRemaining} × ${formatBRL(l.unitCostCents)}`).join(" + ") || "0") + ` = ${formatBRL(metric.capitalCents)}`}
                note={metric.unknownCostUnits ? `${metric.unknownCostUnits} un. sem custo não entram no total (parcial).` : "Usa custo de aquisição, não preço de venda."}
              />
              <Formula title="Giro de estoque" expr={metric.turnover != null ? `CMV ${formatBRL(metric.cogsWindowCents)} ÷ estoque médio a custo = ${fmtNum(metric.turnover)}×` : "N/D — sem vendas na janela ou custos ausentes"} note="Estoque médio = média dos saldos diários reconstruídos na janela." />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Lotes em estoque" subtitle="Cada lote com seus indicadores; um lote pode pertencer a várias classificações (sem dupla contagem nos totais)" />
            {lotRows.length === 0 && <EmptyState title="Nenhum lote com saldo" />}
            <div className="space-y-4 p-4">
              {lotRows.map((l) => {
                const restante = l.originalCostCents != null ? Math.max(0, l.originalCostCents - l.commercialCents) : null;
                const nd = dk(l.nextDueDate);
                const dueIn = nd ? daysBetween(ref, nd) : null;
                const { reason, note } = splitReason(l.priorityReason, l.priorityGroup);
                const missing = l.missingFields ? String(l.missingFields) : "";
                return (
                  <div key={l.lotId} id={`lote-${l.lotId}`} className={cx("rounded-xl border p-4", highlight === l.lotId ? "border-brand bg-brand-50/40 ring-2 ring-brand/20" : "border-line")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {lotLabels[l.lotId] ?? l.lotId} <span className="text-ink-3">· {l.warehouseName}</span>
                        </p>
                        <p className="text-xs text-ink-3">
                          Origem: {LOT_SOURCE_LABEL[l.sourceType] ?? l.sourceType}
                          {l.supplierName && ` · ${l.supplierName}`}
                          {highlight === l.lotId && " · lote que originou o alerta"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <SupplierBadge status={l.supplierStatus} />
                        <DueRiskBadge risk={l.dueRisk} />
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
                      <Metric k="Recebido / restante" v={`${l.quantityReceived} / ${l.quantityRemaining} un.`} />
                      <Metric k="Idade" v={l.ageDays != null ? `${l.ageDays} dias` : "N/D"} />
                      <Metric k="Custo unitário" v={l.unitCostCents != null ? formatBRL(l.unitCostCents) : "N/D"} />
                      <Metric k="Capital (saldo × custo)" v={formatBRL(l.capitalCents)} />
                      <Metric k="Fração paga ao fornecedor" v={formatBp(l.paidFractionBp)} />
                      <Metric k="Capital pago atribuído*" v={formatBRL(l.paidCapitalCents)} />
                      <Metric k="Saldo a pagar (lote)" v={l.outstandingCents != null ? formatBRL(l.outstandingCents) : "N/D"} />
                      <Metric k="Vencido em aberto" v={l.overdueCents != null ? formatBRL(l.overdueCents) : "N/D"} />
                      <Metric k="Próximo vencimento" v={nd ? `${formatDate(nd)} (${dueIn! < 0 ? `há ${-dueIn!} d` : `em ${dueIn} d`})` : "—"} />
                      <Metric k="Unidades vendidas" v={`${l.soldQuantity} un.`} />
                      <Metric k="Recuperação comercial" v={`${formatBRL(l.commercialCents)} (${formatBp(l.commercialBp)})`} />
                      <Metric k="Custo ainda não recuperado" v={restante != null ? formatBRL(restante) : "N/D"} />
                      <Metric
                        k="Recuperação financeira"
                        v={
                          <span className="flex flex-wrap items-center gap-1">
                            {l.financialCents != null ? `${formatBRL(l.financialCents)} (${formatBp(l.financialBp)})` : ""} <FinancialBadge status={l.financialStatus} />
                          </span>
                        }
                      />
                      <Metric k="Esgotamento (FIFO)" v={l.depletionDays != null ? `${l.depletionDays} dias → ${formatDate(l.depletionDate)}` : "sem previsão"} />
                      <Metric k="Risco de caixa" v={<CashRiskBadge risk={l.cashRisk} />} />
                      <Metric k="Classificações" v={<FlagBadges flags={flagsOf(l.flags)} />} />
                    </div>
                    <div className="mt-3 space-y-1 rounded-lg bg-canvas p-3 text-xs text-ink-2">
                      {l.capitalCents != null && l.paidFractionBp != null && (
                        <p>
                          Capital pago atribuído = {formatBRL(l.capitalCents)} × {formatBp(l.paidFractionBp)} = {formatBRL(l.paidCapitalCents)} <em>(estimativa de atribuição por rateio proporcional)</em>
                        </p>
                      )}
                      {l.originalCostCents != null && (
                        <p>
                          Recuperação comercial = receita líquida {formatBRL(l.commercialCents)} ÷ custo original {formatBRL(l.originalCostCents)} = {formatBp(l.commercialBp)}; restante {formatBRL(restante)}.
                          {l.financialCents != null && ` Financeira = recebimentos ${formatBRL(l.financialCents)} ÷ ${formatBRL(l.originalCostCents)} = ${formatBp(l.financialBp)}.`}
                        </p>
                      )}
                      {l.depletionDays != null && (
                        <p>
                          Esgotamento = ⌈(saldo dos lotes anteriores + {l.quantityRemaining}) × {W} ÷ {units}⌉ = {l.depletionDays} dias
                          {nd && dueIn! >= 0 && ` · prazo da parcela: ${dueIn} dias → ${l.depletionDays > dueIn! ? "giro posterior ao vencimento" : "giro antes do vencimento"}`}.
                        </p>
                      )}
                      {note && <p>{note}</p>}
                      {reason && (
                        <p>
                          <strong>Prioridade:</strong> {reason}
                        </p>
                      )}
                      {missing && <p className="text-warn">Dados faltantes: {missing} — indicadores dependentes ficam N/D.</p>}
                      <p className="text-ink-3">Pagar o fornecedor não significa que a mercadoria se pagou com vendas. Isso não prova insuficiência de caixa.</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <CardBody className="border-t border-line-2 text-xs text-ink-3">* Estimativa de atribuição: saldo do lote × custo unitário × fração do custo paga (limitada a 0–100%).</CardBody>
          </Card>

          <Card>
            <CardHeader title="Compras, parcelas e pagamentos" />
            <Table>
              <thead>
                <tr>
                  <Th>Compra</Th>
                  <Th>Recebida em</Th>
                  <Th align="right">Qtd. deste SKU</Th>
                  <Th align="right">Custo unit.</Th>
                  <Th>Parcelas</Th>
                </tr>
              </thead>
              <tbody>
                {(d.purchases as Any[]).map((p) => {
                  const mine = (p.items as Any[]).filter((i) => i.productId === product.id);
                  return (
                    <Tr key={p.id}>
                      <Td className="whitespace-nowrap">
                        <Link href={`/inventario/compras/${p.id}`} className="font-medium text-brand-700 hover:underline">
                          {p.reference ?? "sem referência"}
                        </Link>
                        <span className="block text-xs text-ink-3">{p.supplier?.name}</span>
                      </Td>
                      <Td className="whitespace-nowrap">{p.receivedAt ? formatDate(p.receivedAt) : "Não recebida"}</Td>
                      <Td align="right">{mine.reduce((a, i) => a + i.quantity, 0)}</Td>
                      <Td align="right">{formatBRL(mine[0]?.unitCostCents)}</Td>
                      <Td>
                        {p.installments.length === 0 && <span className="text-ink-3">Sem parcelas registradas</span>}
                        <ul className="space-y-0.5 text-xs">
                          {(p.installments as Any[]).map((i) => {
                            const due = dk(i.dueDate)!;
                            const paid = (i.payments as Any[]).filter((x) => dk(x.paidAt)! <= ref).reduce((a, x) => a + x.amountCents, 0);
                            return (
                              <li key={i.id} className="flex flex-wrap items-center gap-1.5">
                                {i.number}ª · {formatDate(due)} · {formatBRL(i.amountCents)} · pago {formatBRL(paid)}
                                <SupplierBadge status={installmentStatus(due, i.amountCents, paid, ref)} />
                              </li>
                            );
                          })}
                        </ul>
                      </Td>
                    </Tr>
                  );
                })}
                {!d.purchases.length && (
                  <tr>
                    <Td colSpan={5}>
                      <EmptyState title="Sem compras registradas para este SKU" description={(d.lots as Any[]).some((l) => l.sourceType === "LEGACY") ? "O saldo veio de dados legados sem custo/data." : undefined} />
                    </Td>
                  </tr>
                )}
              </tbody>
            </Table>
          </Card>
        </>
      )}

      <Card>
        <CardHeader title="Vendas e recebimentos" subtitle="Pedidos confirmados/cancelados com este item; alocações por lote (FIFO, hipótese operacional)" />
        <Table>
          <thead>
            <tr>
              <Th>Pedido</Th>
              <Th>Data</Th>
              <Th>Canal</Th>
              <Th>Cliente</Th>
              <Th>Status</Th>
              <Th align="right">Qtd.</Th>
              <Th align="right">Valor líquido</Th>
              <Th>Recebimento</Th>
              {costs && <Th>Lotes alocados</Th>}
            </tr>
          </thead>
          <tbody>
            {(d.sales as Any[]).slice(0, 40).map((it) => {
              const o = it.order;
              const received = (o.receipts as Any[]).reduce((a, r) => a + r.amountCents, 0);
              return (
                <Tr key={it.id}>
                  <Td className="whitespace-nowrap">
                    <Link href={`/vendas/${o.id}`} className="font-medium text-brand-700 hover:underline">
                      #{o.number}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(o.confirmedAt ?? o.createdAt)}</Td>
                  <Td className="whitespace-nowrap">{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                  <Td>{o.customer?.name ?? "Venda anônima"}</Td>
                  <Td>{o.status === "CANCELLED" ? <Badge tone="danger">{ORDER_STATUS_LABEL[o.status]}</Badge> : <Badge tone="success">{ORDER_STATUS_LABEL[o.status]}</Badge>}</Td>
                  <Td align="right">
                    {it.quantity}
                    {it.returnedQuantity > 0 && <span className="block text-[11px] text-ink-3">dev. {it.returnedQuantity}</span>}
                  </Td>
                  <Td align="right">{formatBRL(it.totalCents)}</Td>
                  <Td className="whitespace-nowrap">
                    {o.receiptTracking === "UNKNOWN" ? <Badge>Desconhecido</Badge> : received >= o.totalCents && o.totalCents > 0 ? <Badge tone="success">Recebido</Badge> : received > 0 ? <Badge tone="warning">Parcial</Badge> : <Badge tone="info">A receber</Badge>}
                  </Td>
                  {costs && (
                    <Td className="text-xs text-ink-2">
                      {(it.allocations as Any[]).map((a) => (
                        <span key={a.id} className={cx("block", a.reversedAt && "text-ink-3 line-through")}>
                          {a.quantity}× {lotLabels[a.lotId] ?? "lote"} @ {formatBRL(a.unitCostCents)}
                          {a.reversedAt && " (revertida)"}
                        </span>
                      ))}
                      {!it.allocations.length && <span className="text-ink-3">sem alocação (serviço ou rascunho)</span>}
                    </Td>
                  )}
                </Tr>
              );
            })}
            {!d.sales.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Sem vendas registradas" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>

      {product.tracksStock && (
        <div>
          <h2 className="mb-2 text-[15px] font-semibold">Movimentações do SKU</h2>
          <MovementsTab data={movements} warehouses={(d.warehouses as Any[]).map((w) => ({ id: w.id, name: w.name }))} embedded />
        </div>
      )}

      <Card>
        <CardHeader title="Origem dos dados" icon={<Database className="size-4" />} />
        <CardBody className="space-y-1 text-[13px] text-ink-2">
          <p>• Lotes: {d.lots.length} registro(s) — {[...new Set((d.lots as Any[]).map((l) => LOT_SOURCE_LABEL[l.sourceType] ?? l.sourceType))].join(", ") || "nenhum"}.</p>
          <p>• Indicadores: snapshot do motor determinístico (recalculado após cada operação e quando a data de referência ou os parâmetros mudam).</p>
          <p>• Vendas: pedidos confirmados líquidos de cancelamentos e devoluções; ajustes, reservas e transferências não contam como venda.</p>
          <p>• Saídas alocadas por FIFO (lote mais antigo primeiro; legado sem data antes) como hipótese operacional — não confirma o fluxo físico.</p>
          <p>• Pagamentos e recebimentos: registros gerenciais; nenhum pagamento real é processado.</p>
        </CardBody>
      </Card>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-ink-3">{k}</p>
      <div className="break-words text-ink tabular">{v}</div>
    </div>
  );
}

function Formula({ title, expr, note }: { title: string; expr: string; note?: string }) {
  return (
    <div className="rounded-lg border border-line-2 bg-canvas p-3">
      <p className="text-[13px] font-semibold text-ink-2">{title}</p>
      <p className="mt-1 text-[14px] font-semibold text-ink tabular">{expr}</p>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </div>
  );
}
