"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Notice, Select, Table, Td, Th, Tr } from "@/components/ui";
import { SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { daysBetween, formatDate } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { can } from "@/mockup/logic";
import { AppliedFilters, InventoryFilterBar, useInventoryFilters } from "./filters";
import { CashRiskBadge, DueRiskBadge, installmentStatus, PaymentModal, SupplierBadge } from "./shared";

export function DueTab() {
  const { state } = useMock();
  const f = useInventoryFilters();
  const [status, setStatus] = useQueryParam("situacao", "ABERTAS");
  const [pay, setPay] = useState<{ purchaseId: string; installmentId: string } | null>(null);
  const write = can(state, "inventory:write");
  const ref = f.inv.ref;

  const rows = useMemo(
    () =>
      f.installments
        .map((i) => {
          const p = state.purchases.find((x) => x.id === i.purchaseId)!;
          const inst = p.installments.find((x) => x.id === i.id)!;
          return { ...i, number: inst.number, total: p.installments.length, status: installmentStatus(i, ref), open: i.amountCents - i.paidCents };
        })
        .filter((r) => (status === "TODAS" ? true : status === "ABERTAS" ? r.open > 0 : r.status === status))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [f.installments, state.purchases, status, ref],
  );
  const lots = useMemo(() => f.lots.filter((l) => (l.outstandingCents ?? 0) > 0).sort((a, b) => (a.nextDueDate ?? "").localeCompare(b.nextDueDate ?? "")), [f.lots]);

  return (
    <div className="space-y-5">
      <Notice tone="info" title="Duas dimensões distintas">
        Pagar o fornecedor ≠ mercadoria recuperada pelas vendas. A situação do fornecedor usa pagamentos registrados; a recuperação usa receita e recebimentos de clientes. As projeções comparam o esgotamento estimado com os vencimentos e <strong>não provam insuficiência de caixa</strong> — o saldo de caixa e outras obrigações da empresa não são conhecidos.
      </Notice>
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar f={f}>
            <div className="w-44">
              <Field label="Situação da parcela" htmlFor="du-st">
                <Select id="du-st" value={status} onChange={(e) => setStatus(e.target.value)}>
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
          <AppliedFilters applied={f.applied} />
        </CardBody>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">A vencer (em aberto)</p>
          <p className="mt-1 text-xl font-semibold tabular">{formatBRL(f.cards.dueOpen)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">Vencido (em aberto)</p>
          <p className="mt-1 text-xl font-semibold tabular text-bad">{formatBRL(f.cards.overdueOpen)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">Parcelas listadas</p>
          <p className="mt-1 text-xl font-semibold tabular">{rows.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-ink-3">SKUs com risco de giro</p>
          <p className="mt-1 text-xl font-semibold tabular">{f.cards.riskSkus}</p>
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
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>{r.supplierName}</Td>
                <Td className="whitespace-nowrap">
                  <Link href={`${B}/inventario/compras/${r.purchaseId}`} className="font-medium text-brand-700 hover:underline">
                    {r.reference}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">
                  {r.number}/{r.total}
                </Td>
                <Td className="whitespace-nowrap">
                  {formatDate(r.dueDate)}
                  <span className="block text-[11px] text-ink-3">{r.dueDate < ref ? `há ${daysBetween(r.dueDate, ref)} dias` : `em ${daysBetween(ref, r.dueDate)} dias`}</span>
                </Td>
                <Td align="right">{formatBRL(r.amountCents)}</Td>
                <Td align="right">{formatBRL(r.paidCents)}</Td>
                <Td align="right">{formatBRL(Math.max(0, r.open))}</Td>
                <Td>
                  <SupplierBadge status={r.status} />
                </Td>
                <Td align="right">
                  {write && r.open > 0 && (
                    <Button size="sm" variant="secondary" onClick={() => setPay({ purchaseId: r.purchaseId, installmentId: r.id })}>
                      Registrar pagamento
                    </Button>
                  )}
                </Td>
              </Tr>
            ))}
            {!rows.length && (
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
            {lots.map((l) => (
              <Tr key={l.lotId}>
                <Td className="whitespace-nowrap">
                  <Link href={`${B}/inventario/sku/${l.productId}?lote=${l.lotId}`} className="font-medium text-brand-700 hover:underline">
                    {l.sku}
                  </Link>
                  <span className="block text-[11px] text-ink-3">
                    {l.warehouseName} · {l.receivedAt ? formatDate(l.receivedAt) : "sem data"}
                  </span>
                </Td>
                <Td align="right">{l.quantityRemaining}</Td>
                <Td align="right">{formatBRL(l.outstandingCents)}</Td>
                <Td className="whitespace-nowrap">
                  {l.nextDueDate ? formatDate(l.nextDueDate) : "—"}
                  {l.nextDueDate && <span className="block text-[11px] text-ink-3">{l.nextDueDate < ref ? "vencida" : `em ${daysBetween(ref, l.nextDueDate)} dias`}</span>}
                </Td>
                <Td className="whitespace-nowrap">{l.depletionDays != null ? `${l.depletionDays} dias (${formatDate(l.depletionDate)})` : <span className="text-ink-3">sem previsão</span>}</Td>
                <Td>
                  <DueRiskBadge risk={l.dueRisk} />
                </Td>
                <Td className="min-w-56">
                  <CashRiskBadge risk={l.cashRisk} />
                  {l.cashRiskNote && <span className="mt-1 block text-[11px] text-ink-3">{l.cashRiskNote}</span>}
                </Td>
                <Td>
                  <Badge tone="neutral" withIcon={false}>
                    {SUPPLIER_STATUS_LABEL[l.supplierStatus]}
                  </Badge>
                </Td>
              </Tr>
            ))}
            {!lots.length && (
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
