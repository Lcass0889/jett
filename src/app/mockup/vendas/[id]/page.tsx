"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Ban, CheckCircle2, LifeBuoy, Mail, PackageCheck, Receipt, Undo2, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  KeyValue,
  Modal,
  Notice,
  PageHeader,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  Tr,
} from "@/components/ui";
import { CHANNEL_LABEL, EMAIL_STATE_LABEL, EMAIL_TYPE_LABEL, FULFILLMENT_LABEL, PAYMENT_METHOD_LABEL, TASK_STATUS_LABEL, TICKET_STATUS_LABEL, TICKET_TYPES, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { allowedFulfillment, can, cancelOrder, confirmOrder, createTicket, customerName, lotLabel, orderNetTotal, registerReceipt, registerReturn, setFulfillment, today } from "@/mockup/logic";
import { FulfillmentBadge, OrderStatusBadge } from "../_components/badges";

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const o = state.orders.find((x) => x.id === id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [recOpen, setRecOpen] = useState(false);
  const [rec, setRec] = useState({ amount: "", date: today(state) });
  const [fulOpen, setFulOpen] = useState(false);
  const [ful, setFul] = useState({ to: "", note: "" });
  const [retOpen, setRetOpen] = useState(false);
  const [ret, setRet] = useState({ itemId: "", quantity: "1", condition: "VENDAVEL" as "VENDAVEL" | "AVARIADO", restock: true });
  const [tkOpen, setTkOpen] = useState(false);
  const [tk, setTk] = useState({ type: "SUPORTE", description: "" });
  const costs = can(state, "inventory:costs");

  const timeline = useMemo(() => {
    if (!o) return [];
    const ev: { at: string; text: string; by: string }[] = [];
    ev.push({ at: o.createdAt, text: "Pedido criado (rascunho)", by: o.createdBy });
    for (const h of o.history) ev.push({ at: h.at, text: h.from ? `Entrega: ${FULFILLMENT_LABEL[h.from] ?? h.from} → ${FULFILLMENT_LABEL[h.to] ?? h.to}${h.note ? ` — ${h.note}` : ""}` : `${h.note ?? "Confirmado"} · ${FULFILLMENT_LABEL[h.to] ?? h.to}`, by: h.by });
    for (const r of o.receipts) ev.push({ at: `${r.at}T12:00:00.000Z`, text: `${r.amountCents >= 0 ? "Recebimento registrado" : "Reversão registrada"}: ${formatBRL(r.amountCents)}${r.note ? ` (${r.note})` : ""}`, by: "—" });
    if (o.cancelledAt) ev.push({ at: o.cancelledAt, text: "Pedido cancelado — estoque revertido", by: "—" });
    for (const a of state.audit.filter((x) => x.entity === `Pedido #${o.number}` && !["pedido.criar", "pedido.status", "pedido.recebimento"].includes(x.action))) ev.push({ at: a.at, text: `${a.action}: ${a.detail}`, by: a.actor });
    return ev.sort((a, b) => b.at.localeCompare(a.at));
  }, [o, state.audit]);

  if (!o)
    return (
      <Card>
        <EmptyState title="Pedido não encontrado" description="Ele pode ter sido removido ao restaurar os dados de demonstração." action={<ButtonLink href={`${B}/vendas`}>Voltar às vendas</ButtonLink>} />
      </Card>
    );

  const received = o.receipts.reduce((a, r) => a + r.amountCents, 0);
  const net = orderNetTotal(o);
  const customer = o.customerId ? state.customers.find((c) => c.id === o.customerId) : null;
  const emails = state.emails.filter((e) => e.orderId === o.id);
  const tickets = state.tickets.filter((t) => t.orderId === o.id);
  const tasks = state.tasks.filter((t) => t.orderId === o.id);
  const sat = state.satisfaction.find((s) => s.orderId === o.id);
  const next = allowedFulfillment(o.fulfillment);
  const retItem = o.items.find((i) => i.id === ret.itemId);

  const doConfirm = () =>
    run(
      (d) => confirmOrder(d, o.id),
      (r) => (r.already ? "Esta venda já estava confirmada — nenhuma baixa adicional." : `Venda #${o.number} confirmada. Estoque baixado.`),
    );

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href={`${B}/vendas`} className="hover:underline">
            Vendas
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            Pedido #{o.number} <OrderStatusBadge status={o.status} />
            {o.status === "CONFIRMED" && <FulfillmentBadge status={o.fulfillment} />}
          </span>
        }
        subtitle={`${customerName(state, o.customerId)} · ${CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel} · criado por ${o.createdBy} em ${formatDateTime(o.createdAt)}`}
        actions={
          <>
            {o.status !== "CANCELLED" && (
              <Button onClick={doConfirm} icon={<CheckCircle2 className="size-4" />} variant={o.status === "DRAFT" ? "primary" : "secondary"}>
                {o.status === "DRAFT" ? "Confirmar venda" : "Confirmar novamente"}
              </Button>
            )}
            {o.status === "CONFIRMED" && (
              <>
                <Button variant="secondary" icon={<PackageCheck className="size-4" />} disabled={!next.length} onClick={() => (setFul({ to: next[0] ?? "", note: "" }), setFulOpen(true))}>
                  Atualizar entrega
                </Button>
                <Button variant="secondary" icon={<Wallet className="size-4" />} disabled={o.receiptTracking === "UNKNOWN" || received >= net} onClick={() => (setRec({ amount: ((net - received) / 100).toFixed(2).replace(".", ","), date: today(state) }), setRecOpen(true))}>
                  Registrar recebimento
                </Button>
                <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => (setRet({ itemId: o.items[0]?.id ?? "", quantity: "1", condition: "VENDAVEL", restock: true }), setRetOpen(true))}>
                  Registrar devolução
                </Button>
              </>
            )}
            {customer && (
              <ButtonLink href={`${B}/mailx?novo=1&cliente=${customer.id}&pedido=${o.id}`} icon={<Mail className="size-4" />}>
                Gerar e-mail
              </ButtonLink>
            )}
            {customer && (
              <Button variant="secondary" icon={<LifeBuoy className="size-4" />} onClick={() => setTkOpen(true)}>
                Abrir solicitação
              </Button>
            )}
            {o.status !== "CANCELLED" && (
              <Button variant="danger" icon={<Ban className="size-4" />} onClick={() => setCancelOpen(true)} disabled={o.status === "CONFIRMED" && !can(state, "orders:cancel")} title={o.status === "CONFIRMED" && !can(state, "orders:cancel") ? "Cancelar venda confirmada exige gestor ou administrador" : undefined}>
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
                {o.items.map((it) => (
                  <Tr key={it.id}>
                    <Td className="font-medium">
                      <Link href={`${B}/inventario/sku/${it.productId}`} className="hover:underline">
                        {it.sku}
                      </Link>
                    </Td>
                    <Td>
                      {it.name}
                      {!it.tracksStock && <span className="block text-xs text-ink-3">Serviço — sem movimentação de estoque</span>}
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

          {o.status !== "DRAFT" && o.items.some((i) => i.allocations.length) && (
            <Card>
              <CardHeader title="Alocação por lote (FIFO)" subtitle="Hipótese operacional do MVP — não confirma o fluxo físico sem rastreio real" />
              <Table>
                <thead>
                  <tr>
                    <Th>SKU</Th>
                    <Th>Lote</Th>
                    <Th align="right">Qtd.</Th>
                    {costs && <Th align="right">Custo unit.</Th>}
                    <Th align="right">Receita líquida</Th>
                    <Th>Situação</Th>
                  </tr>
                </thead>
                <tbody>
                  {o.items.flatMap((it) =>
                    it.allocations.map((a) => (
                      <Tr key={a.id}>
                        <Td className="font-medium">{it.sku}</Td>
                        <Td className="text-ink-2">{lotLabel(state, a.lotId)}</Td>
                        <Td align="right">{a.quantity}</Td>
                        {costs && <Td align="right">{a.unitCostCents != null ? formatBRL(a.unitCostCents) : "N/D"}</Td>}
                        <Td align="right">{formatBRL(a.netRevenueCents - a.returnedRevenueCents)}</Td>
                        <Td>{a.reversed ? <Badge tone="danger">Revertida</Badge> : a.returnedQuantity ? <Badge tone="warning">{a.returnedQuantity} devolvida(s)</Badge> : <Badge tone="success">Ativa</Badge>}</Td>
                      </Tr>
                    )),
                  )}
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
                      {formatDateTime(e.at)}
                      {e.by !== "—" ? ` · ${e.by}` : ""}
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
                  ["Cliente", customer ? <Link href={`${B}/crm/clientes/${customer.id}`} className="text-brand-700 hover:underline">{customer.name}</Link> : "Venda anônima"],
                  ["Forma de pagamento", PAYMENT_METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod],
                  ["Confirmada em", o.confirmedAt ? formatDateTime(o.confirmedAt) : "—"],
                  ["Depósito de saída", state.warehouses.find((w) => w.id === o.warehouseId)?.name ?? "—"],
                  ["Venda líquida registrada", formatBRL(net)],
                  ["Recebido (efetivo)", o.receiptTracking === "UNKNOWN" ? <Badge withIcon={false}>Desconhecido</Badge> : `${formatBRL(received)} de ${formatBRL(net)}`],
                  ["Atribuição de campanha", o.campaignId ? state.campaigns.find((c) => c.id === o.campaignId)?.name ?? "—" : "—"],
                ]}
              />
              <p className="mt-3 text-xs text-ink-3">Venda registrada não presume recebimento. Nenhum pagamento ou estorno real é processado pelo MVP.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Recebimentos" icon={<Receipt className="size-4" />} />
            <div className="divide-y divide-line-2 text-sm">
              {o.receivables.map((r, i) => (
                <div key={`p${i}`} className="flex justify-between px-5 py-2.5">
                  <span className="text-ink-3">Previsto {formatDate(r.dueDate)}</span>
                  <span className="tabular">{formatBRL(r.amountCents)}</span>
                </div>
              ))}
              {o.receipts.map((r) => (
                <div key={r.id} className="flex justify-between gap-2 px-5 py-2.5">
                  <span>
                    {formatDate(r.at)}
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
              {emails.map((e) => (
                <Link key={e.id} href={`${B}/mailx/${e.id}`} className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas">
                  <span className="min-w-0 truncate">
                    <Mail className="mr-1.5 inline size-3.5 text-ink-3" aria-hidden />
                    {EMAIL_TYPE_LABEL[e.type] ?? e.type}
                  </span>
                  <Badge tone={e.state === "ENVIADO_SIMULADO" ? "success" : e.state === "AGUARDANDO_APROVACAO" ? "warning" : "neutral"} withIcon={false}>
                    {EMAIL_STATE_LABEL[e.state]}
                  </Badge>
                </Link>
              ))}
              {tickets.map((t) => (
                <Link key={t.id} href={`${B}/crm?tab=suporte`} className="flex items-center justify-between gap-2 px-5 py-2.5 hover:bg-canvas">
                  <span>
                    #{t.number} · {TICKET_TYPE_LABEL[t.type]}
                  </span>
                  <Badge withIcon={false}>{TICKET_STATUS_LABEL[t.status]}</Badge>
                </Link>
              ))}
              {tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <span className="min-w-0">{t.title}</span>
                  <Badge tone={t.status === "CONCLUIDA" ? "success" : "neutral"} withIcon={false}>
                    {TASK_STATUS_LABEL[t.status]}
                  </Badge>
                </div>
              ))}
              {sat && (
                <div className="px-5 py-2.5">
                  Satisfação: <strong>{sat.score}/5</strong> {sat.comment && <span className="text-ink-3">— “{sat.comment}”</span>}
                  {sat.source === "SIMULADO" && <Badge className="ml-2" tone="warning" withIcon={false}>simulada</Badge>}
                </div>
              )}
              {!emails.length && !tickets.length && !tasks.length && !sat && <p className="px-5 py-4 text-ink-3">Nada relacionado ainda.</p>}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={`Cancelar pedido #${o.number}?`}
        danger
        confirmLabel="Cancelar pedido"
        onConfirm={() => {
          const r = run(
            (d) => cancelOrder(d, o.id, cancelReason.trim() || "Sem motivo informado"),
            (x) => (x.already ? "Pedido já estava cancelado — nenhuma reversão adicional." : "Pedido cancelado. Estoque revertido uma única vez."),
          );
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
              onClick={() => {
                const cents = parseBRL(rec.amount);
                const r = run((d) => {
                  registerReceipt(d, o.id, cents ?? 0, rec.date);
                  return true;
                }, "Recebimento registrado.");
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
        description={`Status atual: ${FULFILLMENT_LABEL[o.fulfillment]}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFulOpen(false)}>
              Voltar
            </Button>
            <Button
              onClick={() => {
                const r = run(
                  (d) => setFulfillment(d, o.id, ful.to, ful.note || undefined),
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
        title="Registrar devolução"
        description="Reverte a receita do item; retorna ao estoque vendável somente se autorizado e em condições de venda."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRetOpen(false)}>
              Voltar
            </Button>
            <Button
              disabled={!can(state, "returns:approve")}
              onClick={() => {
                const r = run(
                  (d) => {
                    registerReturn(d, { orderId: o.id, itemId: ret.itemId, quantity: Math.floor(Number(ret.quantity)), condition: ret.condition, restock: ret.restock });
                    return true;
                  },
                  "Devolução registrada.",
                );
                if (r) setRetOpen(false);
              }}
            >
              Aprovar e registrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {!can(state, "returns:approve") && (
            <Notice tone="warning" title="Exige aprovação de gestor">
              Seu perfil pode abrir a solicitação de devolução, mas o registro precisa ser aprovado por gestor ou administrador.
            </Notice>
          )}
          <Field label="Item" htmlFor="d-it">
            <Select id="d-it" value={ret.itemId} onChange={(e) => setRet({ ...ret, itemId: e.target.value })}>
              {o.items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.sku} — vendido {it.quantity}, devolvido {it.returnedQuantity}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantidade" htmlFor="d-q" hint={retItem ? `Máximo: ${retItem.quantity - retItem.returnedQuantity}` : undefined}>
            <Input id="d-q" type="number" min={1} value={ret.quantity} onChange={(e) => setRet({ ...ret, quantity: e.target.value })} />
          </Field>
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
            hint={ret.condition === "AVARIADO" ? "Itens avariados não retornam ao estoque vendável." : retItem && !retItem.tracksStock ? "Serviço: não há estoque." : undefined}
          />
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
              onClick={() => {
                const r = run((d) => createTicket(d, { customerId: o.customerId!, orderId: o.id, type: tk.type, description: tk.description }), (t) => `Solicitação #${t.number} aberta.`);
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
