"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Ban, CheckCircle2, LifeBuoy, Mail, PackageCheck, Receipt, Undo2, Wallet } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, Input, KeyValue, Modal, Notice, PageHeader, Select, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { CHANNEL_LABEL, EMAIL_STATE_LABEL, EMAIL_TYPE_LABEL, FULFILLMENT_LABEL, PAYMENT_METHOD_LABEL, TASK_STATUS_LABEL, TICKET_STATUS_LABEL, TICKET_TYPES, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { FulfillmentBadge, OrderStatusBadge, newRequestId } from "../_components/shared";

type Any = any;

const ACTION_LABEL: Record<string, string> = {
  "pedido.criar": "Pedido criado (rascunho)",
  "pedido.confirmar": "Venda confirmada — estoque baixado (FIFO)",
  "pedido.cancelar": "Pedido cancelado",
  "pedido.recebimento": "Recebimento registrado",
  "pedido.recebimento_rastreamento": "Rastreamento de recebimento alterado",
  "pedido.status_entrega": "Status de entrega alterado",
  "pedido.desconto_aprovado": "Desconto aprovado aplicado",
  "devolucao.registrar": "Devolução registrada",
  "satisfacao.registrar": "Satisfação registrada",
};

const TRACKING_LABEL: Record<string, string> = { TRACKED: "acompanhado", UNKNOWN: "desconhecido" };

/** Detalhe legível de cada registro do pedido (o que o histórico guardou). */
function auditDetail(action: string, metadata: string): string {
  let m: Record<string, Any> = {};
  try {
    m = JSON.parse(metadata || "{}");
  } catch {
    return "";
  }
  const brl = (v: unknown) => (typeof v === "number" ? formatBRL(v) : "");
  switch (action) {
    case "pedido.criar":
      return [m.total !== undefined && `total ${brl(m.total)}`, m.canal && `canal ${CHANNEL_LABEL[m.canal as keyof typeof CHANNEL_LABEL] ?? m.canal}`, m.loja && `pedido #${m.loja} da loja virtual`].filter(Boolean).join(" · ");
    case "pedido.confirmar":
      return m.total !== undefined ? `total ${brl(m.total)}` : "";
    case "pedido.cancelar":
      return [m.motivo && `motivo: ${m.motivo}`, m.statusAnterior === "CONFIRMED" && "estoque revertido"].filter(Boolean).join(" · ");
    case "pedido.recebimento_rastreamento":
      return m.tracking ? `agora ${TRACKING_LABEL[m.tracking] ?? m.tracking}` : "";
    case "pedido.desconto_aprovado":
      return [m.pct !== undefined && `${m.pct}%`, m.desconto !== undefined && brl(m.desconto)].filter(Boolean).join(" · ");
    case "devolucao.registrar":
      return [
        m.quantidade && m.item && `${m.quantidade}× ${m.item}`,
        m.condicao && (m.condicao === "AVARIADO" ? "avariado" : "em condição de venda"),
        m.retornouEstoque ? "voltou ao estoque" : m.retornouEstoque === false && "não voltou ao estoque",
        m.receitaRevertida !== undefined && `${brl(m.receitaRevertida)} a menos na venda`,
      ]
        .filter(Boolean)
        .join(" · ");
    case "satisfacao.registrar":
      return m.nota !== undefined ? `nota ${m.nota}` : "";
    default:
      return "";
  }
}

export function OrderDetailView({
  o,
  lotLabels,
  warehouseName,
  campaignName,
  next,
  today,
  perms,
}: {
  o: Any;
  lotLabels: Record<string, string>;
  warehouseName: string;
  campaignName: string | null;
  next: string[];
  today: string;
  perms: { costs: boolean; cancel: boolean; returns: boolean };
}) {
  const { run, pending } = useAction();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [recOpen, setRecOpen] = useState(false);
  const [rec, setRec] = useState({ amount: "", date: today, requestId: "" });
  const [fulOpen, setFulOpen] = useState(false);
  const [ful, setFul] = useState({ to: "", note: "" });
  const [retOpen, setRetOpen] = useState(false);
  const [ret, setRet] = useState({ itemId: "", quantity: "1", condition: "VENDAVEL" as "VENDAVEL" | "AVARIADO", restock: true, reason: "", ticketId: "" });
  const [tkOpen, setTkOpen] = useState(false);
  const [tk, setTk] = useState({ type: "SUPORTE", description: "" });

  const name = (id: string | null) => (id ? o.userNames[id] ?? "—" : "Sistema");
  const timeline = useMemo(() => {
    const ev: { at: string; text: string; by: string }[] = [];
    for (const e of o.events) ev.push({ at: e.createdAt, text: e.fromStatus ? `Entrega: ${FULFILLMENT_LABEL[e.fromStatus] ?? e.fromStatus} → ${FULFILLMENT_LABEL[e.toStatus] ?? e.toStatus}${e.note ? ` — ${e.note}` : ""}` : `${e.note ?? "Confirmado"} · ${FULFILLMENT_LABEL[e.toStatus] ?? e.toStatus}`, by: name(e.actorId) });
    for (const r of o.receipts) ev.push({ at: r.receivedAt, text: `${r.amountCents >= 0 ? "Recebimento registrado" : "Reversão registrada"}: ${formatBRL(r.amountCents)}${r.note ? ` (${r.note})` : ""}`, by: name(r.createdById) });
    for (const a of o.auditEvents) if (!["pedido.status_entrega", "pedido.recebimento"].includes(a.action)) ev.push({ at: a.createdAt, text: [ACTION_LABEL[a.action] ?? a.action, auditDetail(a.action, a.metadata)].filter(Boolean).join(": "), by: a.actorType === "AI" ? "IA" : name(a.actorId) });
    return ev.sort((a, b) => b.at.localeCompare(a.at));
  }, [o]); // eslint-disable-line react-hooks/exhaustive-deps

  const received = o.receipts.reduce((a: number, r: Any) => a + r.amountCents, 0);
  const returned = o.returns.reduce((a: number, r: Any) => a + r.revenueCents, 0);
  const net = o.totalCents - returned;
  const customer = o.customer;
  const retItem = o.items.find((i: Any) => i.id === ret.itemId);

  const doConfirm = () => run(() => api<{ already: boolean; number: number }>(`/api/orders/${o.id}/confirm`, { body: {} }), (r) => (r.already ? "Esta venda já estava confirmada — nenhuma baixa adicional." : `Venda #${r.number} confirmada. Estoque baixado.`));

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href="/vendas" className="hover:underline">
            Gestão de vendas
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            Pedido #{o.number} <OrderStatusBadge status={o.status} />
            {o.status === "CONFIRMED" && <FulfillmentBadge status={o.fulfillmentStatus} />}
          </span>
        }
        subtitle={`${customer?.name ?? "Venda anônima"} · ${CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel} · criado por ${name(o.createdById)} em ${formatDateTime(o.createdAt)}`}
        actions={
          <>
            {o.status !== "CANCELLED" && (
              <Button onClick={doConfirm} loading={pending} icon={<CheckCircle2 className="size-4" />} variant={o.status === "DRAFT" ? "primary" : "secondary"}>
                {o.status === "DRAFT" ? "Confirmar venda" : "Confirmar novamente"}
              </Button>
            )}
            {o.status === "CONFIRMED" && (
              <>
                <Button variant="secondary" icon={<PackageCheck className="size-4" />} disabled={!next.length} onClick={() => (setFul({ to: next[0] ?? "", note: "" }), setFulOpen(true))}>
                  Atualizar entrega
                </Button>
                <Button
                  variant="secondary"
                  icon={<Wallet className="size-4" />}
                  disabled={received >= net}
                  onClick={() => (setRec({ amount: ((net - received) / 100).toFixed(2).replace(".", ","), date: today, requestId: newRequestId() }), setRecOpen(true))}
                >
                  Registrar recebimento
                </Button>
                <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => (setRet({ itemId: o.items[0]?.id ?? "", quantity: "1", condition: "VENDAVEL", restock: true, reason: "", ticketId: o.tickets.find((t: Any) => t.status !== "ENCERRADA")?.id ?? "" }), setRetOpen(true))}>
                  {perms.returns ? "Registrar devolução" : "Solicitar devolução"}
                </Button>
              </>
            )}
            {customer && (
              <ButtonLink href={`/mailx?novo=1&cliente=${customer.id}&pedido=${o.id}`} icon={<Mail className="size-4" />}>
                Gerar e-mail
              </ButtonLink>
            )}
            {customer && (
              <Button variant="secondary" icon={<LifeBuoy className="size-4" />} onClick={() => setTkOpen(true)}>
                Abrir solicitação
              </Button>
            )}
            {o.status !== "CANCELLED" && (
              <Button
                variant="danger"
                icon={<Ban className="size-4" />}
                onClick={() => setCancelOpen(true)}
                disabled={o.status === "CONFIRMED" && !perms.cancel}
                title={o.status === "CONFIRMED" && !perms.cancel ? "Cancelar venda confirmada exige gestor ou administrador" : undefined}
              >
                Cancelar
              </Button>
            )}
          </>
        }
      />

      {o.status === "DRAFT" && (
        <Notice className="mb-5" tone="info" title="Rascunho">
          Rascunhos não movimentam estoque. A baixa ocorre uma única vez na confirmação, por FIFO nos lotes do depósito de saída.
        </Notice>
      )}
      {o.status === "CANCELLED" && (
        <Notice className="mb-5" tone="danger" title="Venda cancelada">
          O estoque das alocações originais foi revertido uma única vez. Nenhum estorno real é realizado — reversões de recebimento são apenas registros.
        </Notice>
      )}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Itens" subtitle="Nome e preço preservados no momento da venda" />
            <Table>
              <thead>
                <tr>
                  <Th>SKU</Th>
                  <Th>Produto</Th>
                  <Th align="right">Qtd.</Th>
                  <Th align="right">Preço</Th>
                  <Th align="right">Desconto</Th>
                  <Th align="right">Total</Th>
                  <Th align="right">Devolvido</Th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((it: Any) => (
                  <Tr key={it.id}>
                    <Td className="font-medium">
                      <Link href={`/inventario/sku/${it.productId}`} className="hover:underline">
                        {it.skuSnapshot}
                      </Link>
                    </Td>
                    <Td>
                      {it.nameSnapshot}
                      {!it.tracksStockSnapshot && <span className="block text-xs text-ink-3">Serviço — sem movimentação de estoque</span>}
                    </Td>
                    <Td align="right">{it.quantity}</Td>
                    <Td align="right">{formatBRL(it.unitPriceCents)}</Td>
                    <Td align="right">{it.discountCents ? `− ${formatBRL(it.discountCents)}` : "—"}</Td>
                    <Td align="right" className="font-medium">
                      {formatBRL(it.totalCents)}
                    </Td>
                    <Td align="right">{it.returnedQuantity || "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <CardBody className="flex flex-wrap justify-end gap-6 text-sm">
              <span className="text-ink-3">
                Subtotal <strong className="ml-1 text-ink tabular">{formatBRL(o.subtotalCents)}</strong>
              </span>
              <span className="text-ink-3">
                Desconto <strong className="ml-1 text-ink tabular">− {formatBRL(o.discountCents)}</strong>
              </span>
              <span className="text-ink-3">
                Total <strong className="ml-1 text-base text-ink tabular">{formatBRL(o.totalCents)}</strong>
              </span>
              {net !== o.totalCents && (
                <span className="text-ink-3">
                  Líquido após devoluções <strong className="ml-1 text-ink tabular">{formatBRL(net)}</strong>
                </span>
              )}
            </CardBody>
          </Card>

          {o.status !== "DRAFT" && o.items.some((i: Any) => i.allocations.length) && (
            <Card>
              <CardHeader title="Alocação por lote (FIFO)" subtitle="Hipótese operacional do MVP — não confirma o fluxo físico sem rastreio real" />
              <Table>
                <thead>
                  <tr>
                    <Th>SKU</Th>
                    <Th>Lote</Th>
                    <Th align="right">Qtd.</Th>
                    {perms.costs && <Th align="right">Custo unit.</Th>}
                    <Th align="right">Receita líquida</Th>
                    <Th>Situação</Th>
                  </tr>
                </thead>
                <tbody>
                  {o.items.flatMap((it: Any) =>
                    it.allocations.map((a: Any) => (
                      <Tr key={a.id}>
                        <Td className="font-medium">{it.skuSnapshot}</Td>
                        <Td className="text-ink-2">{lotLabels[a.lotId] ?? a.lotId}</Td>
                        <Td align="right">{a.quantity}</Td>
                        {perms.costs && <Td align="right">{a.unitCostCents != null ? formatBRL(a.unitCostCents) : "N/D"}</Td>}
                        <Td align="right">{formatBRL(a.netRevenueCents - a.returnedRevenueCents)}</Td>
                        <Td>{a.reversedAt ? <Badge tone="danger">Revertida</Badge> : a.returnedQuantity ? <Badge tone="warning">{a.returnedQuantity} devolvida(s)</Badge> : <Badge tone="success">Ativa</Badge>}</Td>
                      </Tr>
                    )),
                  )}
                </tbody>
              </Table>
            </Card>
          )}

          {o.returns.length > 0 && (
            <Card>
              <CardHeader title="Devoluções" subtitle="Registros gerenciais — nenhum estorno real é realizado" />
              <Table>
                <thead>
                  <tr>
                    <Th>Data</Th>
                    <Th>Item</Th>
                    <Th align="right">Qtd.</Th>
                    <Th>Condição</Th>
                    <Th>Estoque</Th>
                    <Th align="right">Receita revertida</Th>
                  </tr>
                </thead>
                <tbody>
                  {o.returns.map((r: Any) => (
                    <Tr key={r.id}>
                      <Td className="whitespace-nowrap text-ink-3">{formatDateTime(r.createdAt)}</Td>
                      <Td>{o.items.find((i: Any) => i.id === r.orderItemId)?.skuSnapshot ?? "—"}</Td>
                      <Td align="right">{r.quantity}</Td>
                      <Td>{r.condition === "VENDAVEL" ? "Vendável" : "Avariado"}</Td>
                      <Td>{r.restocked ? <Badge tone="success">Retornou ao lote original</Badge> : <Badge withIcon={false}>Não retornou</Badge>}</Td>
                      <Td align="right">{formatBRL(r.revenueCents)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          <Card>
            <CardHeader title="Linha do tempo" subtitle="Histórico de status, recebimentos e auditoria" />
            <ol className="divide-y divide-line-2">
              {timeline.map((e, i) => (
                <li key={i} className="flex gap-3 px-5 py-3 text-sm">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-ink">{e.text}</p>
                    <p className="text-xs text-ink-3">
                      {formatDateTime(e.at)} · {e.by}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Comercial e financeiro" />
            <CardBody>
              <KeyValue
                className="sm:grid-cols-1"
                items={[
                  [
                    "Cliente",
                    customer ? (
                      <Link href={`/crm/clientes/${customer.id}`} className="text-brand-700 hover:underline">
                        {customer.name}
                      </Link>
                    ) : (
                      "Venda anônima"
                    ),
                  ],
                  ["Forma de pagamento", o.paymentMethod ? PAYMENT_METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod : "—"],
                  ["Confirmada em", o.confirmedAt ? formatDateTime(o.confirmedAt) : "—"],
                  ["Depósito de saída", warehouseName],
                  ["Venda líquida registrada", formatBRL(net)],
                  ["Recebido (efetivo)", o.receiptTracking === "UNKNOWN" ? <Badge withIcon={false}>Desconhecido</Badge> : `${formatBRL(received)} de ${formatBRL(net)}`],
                  ["Atribuição de campanha", campaignName ? `${campaignName} (informada, sem causalidade)` : "—"],
                ]}
              />
              {o.status === "CONFIRMED" && (
                <div className="mt-3">
                  <Checkbox
                    checked={o.receiptTracking === "UNKNOWN"}
                    onChange={(v) => run(() => api(`/api/orders/${o.id}/tracking`, { body: { tracking: v ? "UNKNOWN" : "TRACKED" } }), v ? "Recebimento marcado como desconhecido (recuperação financeira não mensurada)." : "Recebimentos voltam a ser acompanhados.")}
                    label="Recebimento desconhecido"
                    hint="Ex.: histórico importado sem dados de pagamento. A recuperação financeira fica “não mensurada”."
                  />
                </div>
              )}
              <p className="mt-3 text-xs text-ink-3">Venda registrada não presume recebimento. Nenhum pagamento ou estorno real é processado pelo MVP.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Recebimentos" icon={<Receipt className="size-4" />} />
            <div className="divide-y divide-line-2 text-sm">
              {o.receivables.map((r: Any) => (
                <div key={r.id} className="flex justify-between px-5 py-2.5">
                  <span className="text-ink-3">Previsto {formatDate(r.dueDate)}</span>
                  <span className="tabular">{formatBRL(r.amountCents)}</span>
                </div>
              ))}
              {o.receipts.map((r: Any) => (
                <div key={r.id} className="flex justify-between gap-2 px-5 py-2.5">
                  <span>
                    {formatDate(r.receivedAt)}
                    {r.note && <span className="block text-xs text-ink-3">{r.note}</span>}
                  </span>
                  <span className={r.amountCents < 0 ? "tabular text-bad" : "tabular text-ok"}>{formatBRL(r.amountCents)}</span>
                </div>
              ))}
              {!o.receipts.length && !o.receivables.length && <p className="px-5 py-4 text-ink-3">Nenhum recebimento registrado.</p>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Pós-venda relacionado" />
            <div className="divide-y divide-line-2 text-sm">
              {o.emails.map((e: Any) => (
                <Link key={e.id} href={`/mailx/${e.id}`} className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas">
                  <span className="min-w-0 truncate">
                    <Mail className="mr-1.5 inline size-3.5 text-ink-3" aria-hidden />
                    {EMAIL_TYPE_LABEL[e.type] ?? e.type}
                  </span>
                  <Badge tone={e.state === "ENVIADO" ? "success" : e.state === "AGUARDANDO_APROVACAO" ? "warning" : "neutral"} withIcon={false}>
                    {EMAIL_STATE_LABEL[e.state] ?? e.state}
                  </Badge>
                </Link>
              ))}
              {o.tickets.map((t: Any) => (
                <Link key={t.id} href="/crm?tab=suporte" className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas">
                  <span>
                    #{t.number} · {TICKET_TYPE_LABEL[t.type] ?? t.type}
                  </span>
                  <Badge withIcon={false}>{TICKET_STATUS_LABEL[t.status] ?? t.status}</Badge>
                </Link>
              ))}
              {o.tasks.map((t: Any) => (
                <Link key={t.id} href="/crm?tab=tarefas" className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas">
                  <span className="min-w-0">{t.title}</span>
                  <Badge tone={t.status === "CONCLUIDA" ? "success" : "neutral"} withIcon={false}>
                    {TASK_STATUS_LABEL[t.status] ?? t.status}
                  </Badge>
                </Link>
              ))}
              {o.satisfaction && (
                <div className="px-5 py-2.5">
                  Satisfação: <strong>{o.satisfaction.score}/5</strong> {o.satisfaction.comment && <span className="text-ink-3">— “{o.satisfaction.comment}”</span>}
                  {o.satisfaction.source === "SIMULADO" && (
                    <Badge className="ml-2" tone="warning" withIcon={false}>
                      simulada
                    </Badge>
                  )}
                </div>
              )}
              {!o.emails.length && !o.tickets.length && !o.tasks.length && !o.satisfaction && <p className="px-5 py-4 text-ink-3">Nada relacionado ainda.</p>}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={`Cancelar pedido #${o.number}?`}
        danger
        loading={pending}
        confirmLabel="Cancelar pedido"
        onConfirm={async () => {
          const r = await run(() => api<{ already: boolean }>(`/api/orders/${o.id}/cancel`, { body: { reason: cancelReason.trim() || "Sem motivo informado" } }), (x) => (x.already ? "Pedido já estava cancelado — nenhuma reversão adicional." : "Pedido cancelado. Estoque revertido uma única vez."));
          if (r) setCancelOpen(false);
        }}
        description={
          <div className="space-y-3">
            <p>{o.status === "CONFIRMED" ? "As quantidades voltam aos lotes originais (FIFO revertido). Recebimentos registrados ganham uma reversão apenas como registro — nenhum estorno real é realizado." : "O rascunho será cancelado; não há estoque a reverter."}</p>
            <Field label="Motivo" htmlFor="c-motivo">
              <Textarea id="c-motivo" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Ex.: cliente desistiu da compra" />
            </Field>
          </div>
        }
      />

      <Modal
        open={recOpen}
        onClose={() => setRecOpen(false)}
        title="Registrar recebimento"
        description={`Saldo a receber: ${formatBRL(net - received)}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRecOpen(false)}>
              Voltar
            </Button>
            <Button
              loading={pending}
              onClick={async () => {
                const cents = parseBRL(rec.amount);
                if (cents == null || cents <= 0) return run(async () => Promise.reject(new Error("Informe um valor válido.")), undefined, { refresh: false });
                const r = await run(() => api<{ duplicated: boolean }>(`/api/orders/${o.id}/receipts`, { body: { amountCents: cents, receivedAt: rec.date, requestId: rec.requestId } }), (x) => (x.duplicated ? "Recebimento já registrado (clique repetido ignorado)." : "Recebimento registrado."));
                if (r) setRecOpen(false);
              }}
            >
              Registrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Valor (R$)" htmlFor="r-v">
            <Input id="r-v" inputMode="decimal" value={rec.amount} onChange={(e) => setRec({ ...rec, amount: e.target.value })} />
          </Field>
          <Field label="Data do recebimento efetivo" htmlFor="r-d">
            <Input id="r-d" type="date" value={rec.date} onChange={(e) => setRec({ ...rec, date: e.target.value })} />
          </Field>
          <p className="text-xs text-ink-3">Registro gerencial; o MVP não processa pagamentos.</p>
        </div>
      </Modal>

      <Modal
        open={fulOpen}
        onClose={() => setFulOpen(false)}
        title="Atualizar entrega / execução"
        description={`Status atual: ${FULFILLMENT_LABEL[o.fulfillmentStatus] ?? o.fulfillmentStatus}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFulOpen(false)}>
              Voltar
            </Button>
            <Button
              loading={pending}
              onClick={async () => {
                const r = await run(
                  () => api<{ already: boolean }>(`/api/orders/${o.id}/fulfillment`, { body: { to: ful.to, note: ful.note || undefined } }),
                  (x) => (x.already ? "Status já era esse — nada foi duplicado." : ful.to === "CONCLUIDO" ? "Pedido concluído. Tarefa de acompanhamento e rascunho de pesquisa de satisfação criados (uma única vez)." : "Status atualizado."),
                );
                if (r) setFulOpen(false);
              }}
            >
              Salvar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Novo status" htmlFor="f-to">
            <Select id="f-to" value={ful.to} onChange={(e) => setFul({ ...ful, to: e.target.value })}>
              {next.map((s) => (
                <option key={s} value={s}>
                  {FULFILLMENT_LABEL[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Observação" htmlFor="f-n">
            <Input id="f-n" value={ful.note} onChange={(e) => setFul({ ...ful, note: e.target.value })} placeholder="Opcional" />
          </Field>
          <p className="text-xs text-ink-3">Sem integração com transportadora: não há rastreamento em tempo real.</p>
        </div>
      </Modal>

      <Modal
        open={retOpen}
        onClose={() => setRetOpen(false)}
        title={perms.returns ? "Registrar devolução" : "Solicitar devolução"}
        description="Reverte a receita do item; retorna ao estoque vendável somente se autorizado e em condições de venda."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRetOpen(false)}>
              Voltar
            </Button>
            <Button
              loading={pending}
              onClick={async () => {
                const quantity = Math.floor(Number(ret.quantity));
                const payload = { orderItemId: ret.itemId, quantity, condition: ret.condition, restock: ret.restock && ret.condition === "VENDAVEL", ticketId: ret.ticketId || null };
                const r = perms.returns
                  ? await run(() => api(`/api/orders/${o.id}/returns`, { body: payload }), "Devolução registrada.")
                  : await run(() => api(`/api/orders/${o.id}/return-request`, { body: { ...payload, reason: ret.reason || "Solicitação do cliente" } }), "Solicitação de devolução enviada para aprovação do gestor.");
                if (r) setRetOpen(false);
              }}
            >
              {perms.returns ? "Aprovar e registrar" : "Enviar para aprovação"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {!perms.returns && (
            <Notice tone="warning" title="Exige aprovação de gestor">
              Seu perfil cria uma solicitação de aprovação; o registro da devolução (e a revalidação das quantidades) acontece quando um gestor ou administrador aprovar.
            </Notice>
          )}
          <Field label="Item" htmlFor="d-it">
            <Select id="d-it" value={ret.itemId} onChange={(e) => setRet({ ...ret, itemId: e.target.value })}>
              {o.items.map((it: Any) => (
                <option key={it.id} value={it.id}>
                  {it.skuSnapshot} — vendido {it.quantity}, devolvido {it.returnedQuantity}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantidade" htmlFor="d-q" hint={retItem ? `Máximo: ${retItem.quantity - retItem.returnedQuantity}` : undefined}>
            <Input id="d-q" type="number" min={1} value={ret.quantity} onChange={(e) => setRet({ ...ret, quantity: e.target.value })} />
          </Field>
          {o.tickets.length > 0 && (
            <Field label="Ligada à solicitação de pós-venda" htmlFor="d-tk" hint="Aparece no histórico da solicitação.">
              <Select id="d-tk" value={ret.ticketId} onChange={(e) => setRet({ ...ret, ticketId: e.target.value })}>
                <option value="">Nenhuma</option>
                {o.tickets.map((t: Any) => (
                  <option key={t.id} value={t.id}>
                    #{t.number} · {TICKET_TYPE_LABEL[t.type] ?? t.type} ({TICKET_STATUS_LABEL[t.status] ?? t.status})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Condição" htmlFor="d-c">
            <Select id="d-c" value={ret.condition} onChange={(e) => setRet({ ...ret, condition: e.target.value as "VENDAVEL" | "AVARIADO", restock: e.target.value === "VENDAVEL" && ret.restock })}>
              <option value="VENDAVEL">Em condições de venda</option>
              <option value="AVARIADO">Avariado</option>
            </Select>
          </Field>
          <Checkbox
            checked={ret.restock && ret.condition === "VENDAVEL"}
            onChange={(v) => setRet({ ...ret, restock: v })}
            label="Retornar ao estoque vendável (lote original)"
            hint={ret.condition === "AVARIADO" ? "Itens avariados não retornam ao estoque vendável." : retItem && !retItem.tracksStockSnapshot ? "Serviço: não há estoque." : undefined}
          />
          {!perms.returns && (
            <Field label="Motivo" htmlFor="d-m">
              <Input id="d-m" value={ret.reason} onChange={(e) => setRet({ ...ret, reason: e.target.value })} placeholder="Ex.: tamanho errado, sem uso" />
            </Field>
          )}
          <p className="text-xs text-ink-3">Nenhum estorno real é realizado; a reversão de receita é apenas um registro gerencial.</p>
        </div>
      </Modal>

      <Modal
        open={tkOpen}
        onClose={() => setTkOpen(false)}
        title="Abrir solicitação de pós-venda"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTkOpen(false)}>
              Voltar
            </Button>
            <Button
              loading={pending}
              onClick={async () => {
                const r = await run(() => api<{ number: number }>("/api/tickets", { body: { customerId: customer.id, orderId: o.id, type: tk.type, description: tk.description } }), (t) => `Solicitação #${t.number} aberta.`);
                if (r) {
                  setTkOpen(false);
                  setTk({ type: "SUPORTE", description: "" });
                }
              }}
            >
              Abrir
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Tipo" htmlFor="t-tipo">
            <Select id="t-tipo" value={tk.type} onChange={(e) => setTk({ ...tk, type: e.target.value })}>
              {TICKET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TICKET_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Descrição" htmlFor="t-desc" required>
            <Textarea id="t-desc" value={tk.description} onChange={(e) => setTk({ ...tk, description: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
