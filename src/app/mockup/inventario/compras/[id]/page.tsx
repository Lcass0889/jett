"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, PackageCheck } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Table, Td, Th, Tr } from "@/components/ui";
import { LOT_SOURCE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { daysBetween, formatDate, todayKey } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { can, receivePurchase } from "@/mockup/logic";
import { inventory } from "@/mockup/selectors";
import { CostsNotice, installmentStatus, PaymentModal, SupplierBadge } from "../../_components/shared";

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const [pay, setPay] = useState<{ purchaseId: string; installmentId: string } | null>(null);
  const [recDate, setRecDate] = useState(state.settings.referenceDate ?? todayKey());
  const ref = inventory(state).ref;
  const p = state.purchases.find((x) => x.id === id);
  const back = (
    <Link href={`${B}/inventario?tab=compras`} className="inline-flex items-center gap-1 hover:text-ink">
      <ArrowLeft className="size-3.5" /> Compras e lotes
    </Link>
  );
  if (!can(state, "inventory:costs"))
    return (
      <div className="mx-auto max-w-4xl">
        <PageHeader breadcrumb={back} title="Compra" />
        <CostsNotice />
      </div>
    );
  if (!p)
    return (
      <Card>
        <EmptyState title="Compra não encontrada" action={<ButtonLink href={`${B}/inventario?tab=compras`}>Voltar</ButtonLink>} />
      </Card>
    );
  const supplier = state.suppliers.find((s) => s.id === p.supplierId);
  const wh = state.warehouses.find((w) => w.id === p.warehouseId);
  const total = p.items.reduce((a, i) => a + i.quantity * i.unitCostCents, 0);
  const instTotal = p.installments.reduce((a, i) => a + i.amountCents, 0);
  const paidTotal = p.installments.reduce((a, i) => a + i.payments.reduce((b, x) => b + x.amountCents, 0), 0);
  const divergent = p.installments.length > 0 && instTotal !== total;
  const lots = state.lots.filter((l) => l.purchaseId === p.id);
  const write = can(state, "inventory:write");

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <PageHeader
        breadcrumb={back}
        title={`Compra ${p.reference}`}
        subtitle={`${supplier?.name ?? "—"} · ${wh?.name ?? "—"}`}
        actions={p.receivedAt ? <Badge tone="success">Recebida em {formatDate(p.receivedAt)}</Badge> : <Badge tone="info">Aguardando recebimento</Badge>}
      />
      {divergent && (
        <Notice tone="danger" title="Parcelas divergentes do custo dos itens">
          Parcelas somam {formatBRL(instTotal)} e os itens {formatBRL(total)}. A situação de pagamento e o capital pago destes lotes ficam fora da análise financeira até a conciliação.
        </Notice>
      )}
      {!p.receivedAt && write && (
        <Card>
          <CardBody className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <Field label="Data de recebimento efetivo" htmlFor="rc-date">
                <Input id="rc-date" type="date" value={recDate} onChange={(e) => setRecDate(e.target.value)} />
              </Field>
            </div>
            <Button icon={<PackageCheck className="size-4" />} onClick={() => run((d) => receivePurchase(d, p.id, recDate), "Recebimento registrado; lotes criados.")}>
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
              ["Fornecedor", supplier?.name ?? "—"],
              ["Depósito", wh?.name ?? "—"],
              ["Data do pedido", formatDate(p.orderedAt)],
              ["Recebimento efetivo", p.receivedAt ? formatDate(p.receivedAt) : "Não recebido"],
              ["Custo total (itens)", formatBRL(total)],
              ["Parcelas", p.installments.length ? `${p.installments.length} · ${formatBRL(instTotal)}` : "Sem parcelas registradas (situação desconhecida)"],
              ["Pago (registrado)", formatBRL(paidTotal)],
              ["Em aberto", p.installments.length ? formatBRL(instTotal - paidTotal) : "N/D"],
            ]}
          />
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
            {p.items.map((i) => {
              const prod = state.products.find((x) => x.id === i.productId);
              return (
                <Tr key={i.id}>
                  <Td className="font-medium">
                    <Link href={`${B}/inventario/sku/${i.productId}`} className="text-brand-700 hover:underline">
                      {prod?.sku}
                    </Link>
                  </Td>
                  <Td>{prod?.name}</Td>
                  <Td align="right">{i.quantity}</Td>
                  <Td align="right">{formatBRL(i.unitCostCents)}</Td>
                  <Td align="right">{formatBRL(i.quantity * i.unitCostCents)}</Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Lotes gerados" />
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Depósito</Th>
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
                  <Link href={`${B}/inventario/sku/${l.productId}?lote=${l.id}`} className="text-brand-700 hover:underline">
                    {state.products.find((x) => x.id === l.productId)?.sku}
                  </Link>
                </Td>
                <Td>{state.warehouses.find((w) => w.id === l.warehouseId)?.name}</Td>
                <Td>{LOT_SOURCE_LABEL[l.sourceType]}</Td>
                <Td>{l.receivedAt ? formatDate(l.receivedAt) : "N/D"}</Td>
                <Td align="right">{l.quantityReceived}</Td>
                <Td align="right">{l.quantityRemaining}</Td>
                <Td align="right">{l.quantityTransferredOut || "—"}</Td>
              </Tr>
            ))}
            {!lots.length && (
              <tr>
                <Td colSpan={7}>
                  <EmptyState title="Nenhum lote ainda" description="Os lotes são criados no recebimento efetivo." />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Parcelas e pagamentos" subtitle="Pagamentos parciais e múltiplos são aceitos; pagamento acima do saldo é bloqueado" />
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
            {p.installments.map((i) => {
              const paid = i.payments.filter((x) => x.paidAt <= ref).reduce((a, x) => a + x.amountCents, 0);
              const open = i.amountCents - paid;
              return (
                <Tr key={i.id}>
                  <Td>{i.number}ª</Td>
                  <Td className="whitespace-nowrap">
                    {formatDate(i.dueDate)}
                    <span className="block text-[11px] text-ink-3">{i.dueDate < ref ? `há ${daysBetween(i.dueDate, ref)} dias` : `em ${daysBetween(ref, i.dueDate)} dias`}</span>
                  </Td>
                  <Td align="right">{formatBRL(i.amountCents)}</Td>
                  <Td align="right">{formatBRL(paid)}</Td>
                  <Td align="right">{formatBRL(Math.max(0, open))}</Td>
                  <Td>
                    <SupplierBadge status={installmentStatus({ dueDate: i.dueDate, amountCents: i.amountCents, paidCents: paid }, ref)} />
                  </Td>
                  <Td className="text-xs text-ink-2">
                    {i.payments.length === 0 && <span className="text-ink-3">Nenhum</span>}
                    {i.payments.map((x) => (
                      <span key={x.id} className="block">
                        {formatDate(x.paidAt)} · {formatBRL(x.amountCents)}
                        {x.note && ` — ${x.note}`}
                      </span>
                    ))}
                  </Td>
                  <Td align="right">
                    {write && (
                      <Button size="sm" variant="secondary" onClick={() => setPay({ purchaseId: p.id, installmentId: i.id })}>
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
