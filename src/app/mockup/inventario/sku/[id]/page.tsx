"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { ArrowLeft, Calculator, Database } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, KeyValue, Notice, PageHeader, Stat, Table, Td, Th, Tr, cx } from "@/components/ui";
import { CHANNEL_LABEL, LOT_SOURCE_LABEL, ORDER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL, formatBp } from "@/lib/money";
import { daysBetween, formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { can, customerName, lotLabel, orderNetTotal } from "@/mockup/logic";
import { inventory } from "@/mockup/selectors";
import { balancesByWarehouse, mockStockStatus } from "@/mockup/extra-inventario";
import { MovementsTab } from "../../_components/MovementsTab";
import { AskAiButton, CashRiskBadge, DueRiskBadge, FinancialBadge, FlagBadges, fmtNum, installmentStatus, RiskBadge, StockStatusBadge, SupplierBadge } from "../../_components/shared";

export default function SkuDetailPage() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const highlight = sp.get("lote");
  const { state } = useMock();
  const costs = can(state, "inventory:costs");
  const inv = inventory(state);
  const product = state.products.find((p) => p.id === id);
  const cfg = state.settings.inventory;
  const W = cfg.salesWindowDays;

  useEffect(() => {
    if (highlight) setTimeout(() => document.getElementById(`lote-${highlight}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 200);
  }, [highlight]);

  const metric = inv.products.find((p) => p.productId === id && p.warehouseKey === "ALL");
  const lotRows = useMemo(() => inv.lots.filter((l) => l.productId === id), [inv.lots, id]);
  const rawLots = useMemo(() => state.lots.filter((l) => l.productId === id), [state.lots, id]);
  const sales = useMemo(
    () =>
      state.orders
        .filter((o) => o.status !== "DRAFT" && o.items.some((i) => i.productId === id))
        .sort((a, b) => (b.confirmedAt ?? "").localeCompare(a.confirmedAt ?? ""))
        .map((o) => ({ o, items: o.items.filter((i) => i.productId === id) })),
    [state.orders, id],
  );
  const purchases = useMemo(() => state.purchases.filter((p) => p.items.some((i) => i.productId === id)), [state.purchases, id]);

  if (!product)
    return (
      <Card>
        <EmptyState title="Produto não encontrado" description="Ele pode não existir neste navegador (dados da demonstração)." action={<ButtonLink href={`${B}/inventario?tab=produtos`}>Voltar aos produtos</ButtonLink>} />
      </Card>
    );

  const balances = balancesByWarehouse(state, product.id);
  const units = metric?.unitsSoldWindow ?? 0;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <PageHeader
        breadcrumb={
          <Link href={`${B}/inventario?tab=${costs ? "parado" : "produtos"}`} className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="size-3.5" /> Estoque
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
            <StockStatusBadge status={mockStockStatus(product)} />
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
              <div key={b.warehouseId} className="flex justify-between">
                <span>{b.name}</span>
                <span className="font-medium tabular">{b.quantity} un.</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-line-2 pt-2 font-medium">
              <span>Total dos lotes</span>
              <span className="tabular">{balances.reduce((a, b) => a + b.quantity, 0)} un.</span>
            </div>
            {product.tracksStock && balances.reduce((a, b) => a + b.quantity, 0) !== product.quantity && <Notice tone="danger">Saldo do produto não reconcilia com os lotes.</Notice>}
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
            <CardHeader title="Como os números foram calculados" subtitle={`Referência ${formatDate(inv.ref)} · janela ${W} dias · projeções lineares, não garantias`} icon={<Calculator className="size-4" />} actions={<AskAiButton sku={product.sku} />} />
            <CardBody className="grid gap-3 text-sm md:grid-cols-2">
              <Formula title="Velocidade de vendas" expr={`${units} un. ÷ ${W} dias = ${fmtNum(metric.velocity, 3)} un./dia`} note={metric.historyComplete ? "Histórico cobre a janela." : "Histórico incompleto (legado ou registros após o início da janela): pode subestimar a demanda."} />
              <Formula
                title="Cobertura / dias para esgotar"
                expr={metric.balance === 0 ? "Saldo zero → 0 dias" : units > 0 ? `${metric.balance} ÷ (${units}/${W}) = ${fmtNum(metric.coverageDays, 2)} dias → ${formatDate(metric.depletionDate)}` : "Sem vendas na janela → sem previsão (não é 0 nem data inventada)"}
              />
              <Formula title="Capital em estoque" expr={lotRows.filter((l) => l.unitCostCents != null).map((l) => `${l.quantityRemaining} × ${formatBRL(l.unitCostCents)}`).join(" + ") + ` = ${formatBRL(metric.capitalCents)}`} note={metric.unknownCostUnits ? `${metric.unknownCostUnits} un. sem custo não entram no total (parcial).` : "Usa custo de aquisição, não preço de venda."} />
              <Formula title="Giro de estoque" expr={metric.turnover != null ? `CMV ${formatBRL(metric.cogsWindowCents)} ÷ estoque médio a custo = ${fmtNum(metric.turnover)}×` : "N/D — sem vendas na janela ou custos ausentes"} note="Estoque médio = média dos saldos diários reconstruídos na janela." />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Lotes em estoque" subtitle="Cada lote com seus indicadores; um lote pode pertencer a várias classificações (sem dupla contagem nos totais)" />
            {lotRows.length === 0 && <EmptyState title="Nenhum lote com saldo" />}
            <div className="space-y-4 p-4">
              {lotRows.map((l) => {
                const restante = l.originalCostCents != null ? Math.max(0, l.originalCostCents - l.commercialCents) : null;
                const dueIn = l.nextDueDate ? daysBetween(inv.ref, l.nextDueDate) : null;
                return (
                  <div key={l.lotId} id={`lote-${l.lotId}`} className={cx("rounded-xl border p-4", highlight === l.lotId ? "border-brand bg-brand-50/40 ring-2 ring-brand/20" : "border-line")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {lotLabel(state, l.lotId)} <span className="text-ink-3">· {l.warehouseName}</span>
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
                      <Metric k="Próximo vencimento" v={l.nextDueDate ? `${formatDate(l.nextDueDate)} (${dueIn! < 0 ? `há ${-dueIn!} d` : `em ${dueIn} d`})` : "—"} />
                      <Metric k="Unidades vendidas" v={`${l.soldQuantity} un.`} />
                      <Metric k="Recuperação comercial" v={`${formatBRL(l.commercialCents)} (${formatBp(l.commercialBp)})`} />
                      <Metric k="Custo ainda não recuperado" v={restante != null ? formatBRL(restante) : "N/D"} />
                      <Metric k="Recuperação financeira" v={<span className="flex flex-wrap items-center gap-1">{l.financialCents != null ? `${formatBRL(l.financialCents)} (${formatBp(l.financialBp)})` : ""} <FinancialBadge status={l.financialStatus} /></span>} />
                      <Metric k="Esgotamento (FIFO)" v={l.depletionDays != null ? `${l.depletionDays} dias → ${formatDate(l.depletionDate)}` : "sem previsão"} />
                      <Metric k="Risco de caixa" v={<CashRiskBadge risk={l.cashRisk} />} />
                      <Metric k="Classificações" v={<FlagBadges flags={l.flags} />} />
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
                          {l.nextDueDate && dueIn! >= 0 && ` · prazo da parcela: ${dueIn} dias → ${l.depletionDays > dueIn! ? "giro posterior ao vencimento" : "giro antes do vencimento"}`}.
                        </p>
                      )}
                      {l.cashRiskNote && <p>{l.cashRiskNote}</p>}
                      {l.priorityReason && (
                        <p>
                          <strong>Prioridade:</strong> {l.priorityReason}
                        </p>
                      )}
                      {l.missingFields.length > 0 && <p className="text-warn">Dados faltantes: {l.missingFields.join(", ")} — indicadores dependentes ficam N/D.</p>}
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
                {purchases.map((p) => (
                  <Tr key={p.id}>
                    <Td className="whitespace-nowrap">
                      <Link href={`${B}/inventario/compras/${p.id}`} className="font-medium text-brand-700 hover:underline">
                        {p.reference}
                      </Link>
                      <span className="block text-xs text-ink-3">{state.suppliers.find((s) => s.id === p.supplierId)?.name}</span>
                    </Td>
                    <Td className="whitespace-nowrap">{p.receivedAt ? formatDate(p.receivedAt) : "Não recebida"}</Td>
                    <Td align="right">{p.items.filter((i) => i.productId === id).reduce((a, i) => a + i.quantity, 0)}</Td>
                    <Td align="right">{formatBRL(p.items.find((i) => i.productId === id)?.unitCostCents)}</Td>
                    <Td>
                      {p.installments.length === 0 && <span className="text-ink-3">Sem parcelas registradas</span>}
                      <ul className="space-y-0.5 text-xs">
                        {p.installments.map((i) => {
                          const paid = i.payments.filter((x) => x.paidAt <= inv.ref).reduce((a, x) => a + x.amountCents, 0);
                          return (
                            <li key={i.id} className="flex flex-wrap items-center gap-1.5">
                              {i.number}ª · {formatDate(i.dueDate)} · {formatBRL(i.amountCents)} · pago {formatBRL(paid)}
                              <SupplierBadge status={installmentStatus({ dueDate: i.dueDate, amountCents: i.amountCents, paidCents: paid }, inv.ref)} />
                            </li>
                          );
                        })}
                      </ul>
                    </Td>
                  </Tr>
                ))}
                {!purchases.length && (
                  <tr>
                    <Td colSpan={5}>
                      <EmptyState title="Sem compras registradas para este SKU" description={rawLots.some((l) => l.sourceType === "LEGACY") ? "O saldo veio de dados legados sem custo/data." : undefined} />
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
            {sales.slice(0, 30).map(({ o, items }) => {
              const received = o.receipts.reduce((a, r) => a + r.amountCents, 0);
              const net = orderNetTotal(o);
              return (
                <Tr key={o.id}>
                  <Td className="whitespace-nowrap">
                    <Link href={`${B}/vendas/${o.id}`} className="font-medium text-brand-700 hover:underline">
                      #{o.number}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(o.confirmedAt ?? o.createdAt)}</Td>
                  <Td className="whitespace-nowrap">{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                  <Td>{customerName(state, o.customerId)}</Td>
                  <Td>{o.status === "CANCELLED" ? <Badge tone="danger">{ORDER_STATUS_LABEL[o.status]}</Badge> : <Badge tone="success">{ORDER_STATUS_LABEL[o.status]}</Badge>}</Td>
                  <Td align="right">
                    {items.reduce((a, i) => a + i.quantity, 0)}
                    {items.some((i) => i.returnedQuantity) && <span className="block text-[11px] text-ink-3">dev. {items.reduce((a, i) => a + i.returnedQuantity, 0)}</span>}
                  </Td>
                  <Td align="right">{formatBRL(items.reduce((a, i) => a + i.totalCents, 0))}</Td>
                  <Td className="whitespace-nowrap">
                    {o.receiptTracking === "UNKNOWN" ? <Badge>Desconhecido</Badge> : received >= net && net > 0 ? <Badge tone="success">Recebido</Badge> : received > 0 ? <Badge tone="warning">Parcial</Badge> : <Badge tone="info">A receber</Badge>}
                  </Td>
                  {costs && (
                    <Td className="text-xs text-ink-2">
                      {items.flatMap((i) => i.allocations).map((a) => (
                        <span key={a.id} className={cx("block", a.reversed && "line-through text-ink-3")}>
                          {a.quantity}× {lotLabel(state, a.lotId)} @ {formatBRL(a.unitCostCents)}
                          {a.reversed && " (revertida)"}
                        </span>
                      ))}
                    </Td>
                  )}
                </Tr>
              );
            })}
            {!sales.length && (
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
          <MovementsTab productId={product.id} />
        </div>
      )}

      <Card>
        <CardHeader title="Origem dos dados" icon={<Database className="size-4" />} />
        <CardBody className="space-y-1 text-[13px] text-ink-2">
          <p>• Lotes: {rawLots.length} registro(s) — {[...new Set(rawLots.map((l) => LOT_SOURCE_LABEL[l.sourceType]))].join(", ") || "nenhum"}.</p>
          <p>• Vendas: pedidos confirmados líquidos de cancelamentos e devoluções; ajustes, reservas e transferências não contam como venda.</p>
          <p>• Saídas alocadas por FIFO (lote mais antigo primeiro; legado sem data antes) como hipótese operacional — não confirma o fluxo físico.</p>
          <p>• Pagamentos e recebimentos: registros gerenciais da demonstração; nenhum pagamento real é processado.</p>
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
      <p className="mt-1 font-mono text-[13px] text-ink">{expr}</p>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </div>
  );
}
