"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Notice, Select, Table, Td, Th, Tr } from "@/components/ui";
import { SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { daysBetween, formatDate } from "@/lib/dates";
import { AppliedFilters, InventoryFilterBar, appliedFilters, type FilterOptions } from "./filters";
import { CashRiskBadge, DueRiskBadge, dk, PaymentModal, splitReason, SupplierBadge, useUrl, type Any, type PayTarget } from "./shared";

export function DueTab({ installments, dueLots, cards, refDate: ref, options, canWrite, totalsByPurchase }: { installments: Any[]; dueLots: Any[]; cards: Any; refDate: string; options: FilterOptions; canWrite: boolean; totalsByPurchase: Record<string, number> }) {
  const { get, set } = useUrl();
  const [pay, setPay] = useState<PayTarget | null>(null);
  const status = get("situacao", "ABERTAS");

  return (
    <div className="space-y-5">
      <Notice tone="info" title="Duas dimensões distintas">
        Pagar o fornecedor ≠ mercadoria recuperada pelas vendas. A situação do fornecedor usa pagamentos registrados; a recuperação usa receita e recebimentos de clientes. As projeções comparam o esgotamento estimado com os vencimentos e <strong>não provam insuficiência de caixa</strong> — o saldo de caixa e outras obrigações da empresa não são conhecidos.
      </Notice>
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar options={options}>
            <div className="w-44">
              <Field label="Situação da parcela" htmlFor="du-st">
                <Select id="du-st" value={status} onChange={(e) => set({ situacao: e.target.value === "ABERTAS" ? null : e.target.value })}>
                  <option value="ABERTAS">Em aberto</option>
                  <option value="VENCIDO">Vencidas</option>
                  <option value="A_VENCER">A vencer</option>
                  <option value="PARCIAL">Pagas parcialmente</option>
                  <option value="PAGO">Pagas</option>
                  <option value="TODAS">Todas</option>
                </Select>
              </Field>
            </div>
          </InventoryFilterBar>
          <AppliedFilters applied={appliedFilters(options, get)} />
        </CardBody>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">A vencer (em aberto)</p>
          <p className="mt-1 text-xl font-semibold tabular">{formatBRL(cards.dueOpen)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">Vencido (em aberto)</p>
          <p className="mt-1 text-xl font-semibold tabular text-bad">{formatBRL(cards.overdueOpen)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">Parcelas listadas</p>
          <p className="mt-1 text-xl font-semibold tabular">{installments.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">SKUs com risco de giro</p>
          <p className="mt-1 text-xl font-semibold tabular">{cards.riskSkus}</p>
        </Card>
      </div>
      <Card>
        <CardHeader title="Parcelas de fornecedores" subtitle="Vencimento, valor devido, pagamentos efetivos e saldo em aberto na data de referência" />
        <Table>
          <thead>
            <tr>
              <Th>Fornecedor</Th>
              <Th>Compra</Th>
              <Th>Parcela</Th>
              <Th>Vencimento</Th>
              <Th align="right">Valor</Th>
              <Th align="right">Pago</Th>
              <Th align="right">Em aberto</Th>
              <Th>Situação</Th>
              <Th align="right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {installments.map((r) => {
              const due = dk(r.dueDate)!;
              return (
                <Tr key={r.id}>
                  <Td>{r.purchase.supplier.name}</Td>
                  <Td className="whitespace-nowrap">
                    <Link href={`/inventario/compras/${r.purchaseId}`} className="font-medium text-brand-700 hover:underline">
                      {r.purchase.reference ?? "sem referência"}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.number}/{totalsByPurchase[r.purchaseId] ?? "?"}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {formatDate(due)}
                    <span className="block text-[11px] text-ink-3">{due < ref ? `há ${daysBetween(due, ref)} dias` : `em ${daysBetween(ref, due)} dias`}</span>
                  </Td>
                  <Td align="right">{formatBRL(r.amountCents)}</Td>
                  <Td align="right">{formatBRL(r.paidCents)}</Td>
                  <Td align="right">{formatBRL(r.openCents)}</Td>
                  <Td>
                    <SupplierBadge status={r.status} />
                  </Td>
                  <Td align="right">
                    {canWrite && (
                      <Button size="sm" variant="secondary" onClick={() => setPay({ installmentId: r.id, label: `${r.purchase.reference ?? "Compra"} — parcela ${r.number}`, amountCents: r.amountCents, paidCents: r.paidCents })}>
                        {r.openCents > 0 ? "Registrar pagamento" : "Corrigir"}
                      </Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
            {!installments.length && (
              <tr>
                <Td colSpan={9}>
                  <EmptyState title="Nenhuma parcela para os filtros" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Prazo versus giro por lote" subtitle="Esgotamento estimado (FIFO, ritmo constante da janela) comparado ao próximo vencimento em aberto" />
        <Table>
          <thead>
            <tr>
              <Th>SKU / lote</Th>
              <Th align="right">Saldo</Th>
              <Th align="right">Em aberto (lote)</Th>
              <Th>Próx. vencimento</Th>
              <Th>Esgotamento estimado</Th>
              <Th>Prazo × giro</Th>
              <Th>Risco de caixa até vencimento</Th>
              <Th>Fornecedor</Th>
            </tr>
          </thead>
          <tbody>
            {dueLots.map((l) => {
              const due = dk(l.nextDueDate);
              const note = splitReason(l.priorityReason, l.priorityGroup).note;
              return (
                <Tr key={l.id}>
                  <Td className="whitespace-nowrap">
                    <Link href={`/inventario/sku/${l.productId}?lote=${l.lotId}`} className="font-medium text-brand-700 hover:underline">
                      {l.sku}
                    </Link>
                    <span className="block text-[11px] text-ink-3">
                      {l.warehouseName} · {l.receivedAt ? formatDate(l.receivedAt) : "sem data"}
                    </span>
                  </Td>
                  <Td align="right">{l.quantityRemaining}</Td>
                  <Td align="right">{formatBRL(l.outstandingCents)}</Td>
                  <Td className="whitespace-nowrap">
                    {due ? formatDate(due) : "—"}
                    {due && <span className="block text-[11px] text-ink-3">{due < ref ? "vencida" : `em ${daysBetween(ref, due)} dias`}</span>}
                  </Td>
                  <Td className="whitespace-nowrap">{l.depletionDays != null ? `${l.depletionDays} dias (${formatDate(l.depletionDate)})` : <span className="text-ink-3">sem previsão</span>}</Td>
                  <Td>
                    <DueRiskBadge risk={l.dueRisk} />
                  </Td>
                  <Td className="min-w-56">
                    <CashRiskBadge risk={l.cashRisk} />
                    {note && <span className="mt-1 block text-[11px] text-ink-3">{note}</span>}
                  </Td>
                  <Td>
                    <Badge tone="neutral" withIcon={false}>
                      {SUPPLIER_STATUS_LABEL[l.supplierStatus] ?? l.supplierStatus}
                    </Badge>
                  </Td>
                </Tr>
              );
            })}
            {!dueLots.length && (
              <tr>
                <Td colSpan={8}>
                  <EmptyState title="Nenhum lote em estoque com parcelas em aberto" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <PaymentModal target={pay} onClose={() => setPay(null)} />
    </div>
  );
}
