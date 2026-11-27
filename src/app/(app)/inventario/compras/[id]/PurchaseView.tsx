"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, PackageCheck } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Table, Td, Th, Tr } from "@/components/ui";
import { LOT_SOURCE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { daysBetween, formatDate, todayKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { dk, PaymentModal, SupplierBadge, type Any, type PayTarget } from "../../_components/shared";

export function PurchaseView({ p, refDate, canWrite }: { p: Any; refDate: string; canWrite: boolean }) {
  const { run, pending } = useAction();
  const [pay, setPay] = useState<PayTarget | null>(null);
  const [recDate, setRecDate] = useState(todayKey());
  const sku = new Map((p.products as Any[]).map((x) => [x.id, x]));
  const total = (p.items as Any[]).reduce((a, i) => a + i.quantity * i.unitCostCents, 0);
  const instTotal = (p.installments as Any[]).reduce((a, i) => a + i.amountCents, 0);
  const paidTotal = (p.installments as Any[]).reduce((a, i) => a + (i.payments as Any[]).reduce((b, x) => b + x.amountCents, 0), 0);
  const divergent = p.installments.length > 0 && instTotal !== total;
  const lots = (p.items as Any[]).flatMap((i) => (i.lots as Any[]).map((l) => ({ ...l, sku: sku.get(i.productId)?.sku })));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        breadcrumb={
          <Link href="/inventario?tab=compras" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="size-3.5" /> Compras e lotes
          </Link>
        }
        title={`Compra ${p.reference ?? "sem referência"}`}
        subtitle={`${p.supplier?.name ?? "—"} · ${p.warehouseName}`}
        actions={p.receivedAt ? <Badge tone="success">Recebida em {formatDate(p.receivedAt)}</Badge> : <Badge tone="info">Aguardando recebimento</Badge>}
      />
      {divergent && (
        <Notice tone="danger" title="Parcelas divergentes do custo dos itens">
          Parcelas somam {formatBRL(instTotal)} e os itens {formatBRL(total)}. A situação de pagamento e o capital pago destes lotes ficam fora da análise financeira até a conciliação.
        </Notice>
      )}
      {!p.receivedAt && canWrite && (
        <Card>
          <CardBody className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <Field label="Data de recebimento efetivo" htmlFor="rc-date">
                <Input id="rc-date" type="date" value={recDate} onChange={(e) => setRecDate(e.target.value)} />
              </Field>
            </div>
            <Button loading={pending} icon={<PackageCheck className="size-4" />} onClick={() => run(() => api(`/api/purchases/${p.id}/receive`, { body: { receivedAt: recDate } }), "Recebimento registrado; lotes criados.")}>
              Registrar recebimento
            </Button>
            <p className="text-xs text-ink-3">Cria um lote por item com esta data e custo; repetir a ação não duplica lotes.</p>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="Resumo" />
        <CardBody>
          <KeyValue
            items={[
              ["Fornecedor", p.supplier?.name ?? "—"],
              ["Depósito", p.warehouseName],
              ["Data do pedido", formatDate(p.orderedAt)],
              ["Recebimento efetivo", p.receivedAt ? formatDate(p.receivedAt) : "Não recebido"],
              ["Custo total (itens)", formatBRL(total)],
              ["Parcelas", p.installments.length ? `${p.installments.length} · ${formatBRL(instTotal)}` : "Sem parcelas registradas (situação desconhecida)"],
              ["Pago (registrado)", formatBRL(paidTotal)],
              ["Em aberto", p.installments.length ? formatBRL(instTotal - paidTotal) : "N/D"],
            ]}
          />
          {p.notes && <p className="mt-3 text-xs text-ink-3">Observações: {p.notes}</p>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Itens" subtitle="Custo de aquisição adotado pelo gestor (não presume impostos ou fretes)" />
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Produto</Th>
              <Th align="right">Quantidade</Th>
              <Th align="right">Custo unit.</Th>
              <Th align="right">Total</Th>
            </tr>
          </thead>
          <tbody>
            {(p.items as Any[]).map((i) => (
              <Tr key={i.id}>
                <Td className="font-medium">
                  <Link href={`/inventario/sku/${i.productId}`} className="text-brand-700 hover:underline">
                    {sku.get(i.productId)?.sku}
                  </Link>
                </Td>
                <Td>{sku.get(i.productId)?.name}</Td>
                <Td align="right">{i.quantity}</Td>
                <Td align="right">{formatBRL(i.unitCostCents)}</Td>
                <Td align="right">{formatBRL(i.quantity * i.unitCostCents)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Lotes gerados" />
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Origem</Th>
              <Th>Recebido em</Th>
              <Th align="right">Recebido</Th>
              <Th align="right">Restante</Th>
              <Th align="right">Transferido</Th>
            </tr>
          </thead>
          <tbody>
            {lots.map((l) => (
              <Tr key={l.id}>
                <Td className="font-medium">
                  <Link href={`/inventario/sku/${l.productId}?lote=${l.id}`} className="text-brand-700 hover:underline">
                    {l.sku}
                  </Link>
                </Td>
                <Td>{LOT_SOURCE_LABEL[l.sourceType] ?? l.sourceType}</Td>
                <Td>{l.receivedAt ? formatDate(l.receivedAt) : "N/D"}</Td>
                <Td align="right">{l.quantityReceived}</Td>
                <Td align="right">{l.quantityRemaining}</Td>
                <Td align="right">{l.quantityTransferredOut || "—"}</Td>
              </Tr>
            ))}
            {!lots.length && (
              <tr>
                <Td colSpan={6}>
                  <EmptyState title="Nenhum lote ainda" description="Os lotes são criados no recebimento efetivo." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Parcelas e pagamentos" subtitle="Pagamentos parciais e múltiplos são aceitos; pagamento acima do saldo é bloqueado; correções são lançamentos negativos" />
        <Table>
          <thead>
            <tr>
              <Th>Parcela</Th>
              <Th>Vencimento</Th>
              <Th align="right">Valor</Th>
              <Th align="right">Pago</Th>
              <Th align="right">Em aberto</Th>
              <Th>Situação</Th>
              <Th>Pagamentos registrados</Th>
              <Th align="right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {(p.installments as Any[]).map((i) => {
              const due = dk(i.dueDate)!;
              const paid = (i.payments as Any[]).reduce((a, x) => a + x.amountCents, 0);
              const open = i.amountCents - paid;
              const status = open <= 0 ? "PAGO" : due < refDate ? "VENCIDO" : paid > 0 ? "PARCIAL" : "A_VENCER";
              return (
                <Tr key={i.id}>
                  <Td>{i.number}ª</Td>
                  <Td className="whitespace-nowrap">
                    {formatDate(due)}
                    <span className="block text-[11px] text-ink-3">{due < refDate ? `há ${daysBetween(due, refDate)} dias` : `em ${daysBetween(refDate, due)} dias`}</span>
                  </Td>
                  <Td align="right">{formatBRL(i.amountCents)}</Td>
                  <Td align="right">{formatBRL(paid)}</Td>
                  <Td align="right">{formatBRL(Math.max(0, open))}</Td>
                  <Td>
                    <SupplierBadge status={status} />
                  </Td>
                  <Td className="text-xs text-ink-2">
                    {i.payments.length === 0 && <span className="text-ink-3">Nenhum</span>}
                    {(i.payments as Any[]).map((x) => (
                      <span key={x.id} className="block">
                        {formatDate(x.paidAt)} · {formatBRL(x.amountCents)}
                        {x.note && ` — ${x.note}`}
                      </span>
                    ))}
                  </Td>
                  <Td align="right">
                    {canWrite && (
                      <Button size="sm" variant="secondary" onClick={() => setPay({ installmentId: i.id, label: `${p.reference ?? "Compra"} — parcela ${i.number}`, amountCents: i.amountCents, paidCents: paid })}>
                        {open > 0 ? "Registrar pagamento" : "Corrigir"}
                      </Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
            {!p.installments.length && (
              <tr>
                <Td colSpan={8}>
                  <EmptyState title="Sem parcelas registradas" description="Sem parcelas, a situação do fornecedor fica “Sem dados” — não presumimos pagamento." />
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
