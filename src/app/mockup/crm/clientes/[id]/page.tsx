"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ClipboardList, LifeBuoy, Mail, MessagesSquare, Pencil, ShoppingCart, Sparkles } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  KeyValue,
  Notice,
  PageHeader,
  Stat,
  Table,
  Tabs,
  Td,
  Th,
  Tr,
} from "@/components/ui";
import { CHANNEL_LABEL, CONVERSATION_CHANNEL_LABEL, CONVERSATION_STATUS_LABEL, EMAIL_STATE_LABEL, EMAIL_TYPE_LABEL, TASK_STATUS_LABEL, TICKET_STATUS_LABEL, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { aiAssistant } from "@/mockup/ai";
import { customerStats, orderNetTotal, setTaskStatus, upsertCustomer } from "@/mockup/logic";
import { CustomerFormModal, PREFERRED_LABEL, TaskFormModal, TicketFormModal } from "../../_components/forms";
import { TagBadges } from "../../_components/tags";
import { FulfillmentBadge, OrderStatusBadge } from "../../../vendas/_components/badges";

export default function CustomerProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const c = state.customers.find((x) => x.id === id);
  const [tab, setTab] = useState("timeline");
  const [editOpen, setEditOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<{ text: string; links?: { label: string; href: string }[] } | null>(null);

  const data = useMemo(() => {
    if (!c) return null;
    const orders = state.orders.filter((o) => o.customerId === c.id).sort((a, b) => (b.confirmedAt ?? b.createdAt).localeCompare(a.confirmedAt ?? a.createdAt));
    const convs = state.conversations.filter((x) => x.customerId === c.id);
    const tickets = state.tickets.filter((x) => x.customerId === c.id);
    const emails = state.emails.filter((x) => x.customerId === c.id);
    const tasks = state.tasks.filter((x) => x.customerId === c.id);
    const sat = state.satisfaction.filter((x) => x.customerId === c.id);
    const returns = orders.flatMap((o) => o.items.filter((i) => i.returnedQuantity > 0).map((i) => ({ o, i })));
    const timeline: { at: string; kind: string; text: string; href?: string }[] = [
      ...orders.map((o) => ({ at: o.confirmedAt ?? o.createdAt, kind: "Compra", text: `Pedido #${o.number} — ${formatBRL(o.totalCents)} (${o.status === "CONFIRMED" ? "confirmado" : o.status === "DRAFT" ? "rascunho" : "cancelado"})`, href: `${B}/vendas/${o.id}` })),
      ...convs.map((x) => ({ at: x.createdAt, kind: "Conversa", text: `${x.subject} · ${CONVERSATION_STATUS_LABEL[x.status]}`, href: `${B}/atendimento?c=${x.id}` })),
      ...tickets.map((t) => ({ at: t.createdAt, kind: "Pós-venda", text: `Solicitação #${t.number} · ${TICKET_TYPE_LABEL[t.type]} · ${TICKET_STATUS_LABEL[t.status]}`, href: `${B}/crm?tab=suporte` })),
      ...emails.map((e) => ({ at: e.sentAt ?? e.createdAt, kind: "E-mail", text: `${EMAIL_TYPE_LABEL[e.type] ?? e.type}: ${e.subject} · ${EMAIL_STATE_LABEL[e.state]}`, href: `${B}/mailx/${e.id}` })),
      ...tasks.map((t) => ({ at: t.createdAt, kind: "Tarefa", text: `${t.title} · ${TASK_STATUS_LABEL[t.status]}` })),
      ...sat.map((s) => ({ at: s.createdAt, kind: "Satisfação", text: `Nota ${s.score}/5${s.comment ? ` — “${s.comment}”` : ""}${s.source === "SIMULADO" ? " (simulada)" : ""}` })),
      ...state.audit.filter((a) => a.entity === `Cliente ${c.name}` && a.action === "cliente.consentimento").map((a) => ({ at: a.at, kind: "Consentimento", text: `${a.detail} (por ${a.actor})` })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    return { orders, convs, tickets, emails, tasks, sat, returns, timeline };
  }, [c, state]);

  if (!c || !data)
    return (
      <Card>
        <EmptyState title="Cliente não encontrado" action={<ButtonLink href={`${B}/crm`}>Voltar ao CRM</ButtonLink>} />
      </Card>
    );

  const st = customerStats(state, c);
  const satAvg = data.sat.length ? (data.sat.reduce((a, s) => a + s.score, 0) / data.sat.length).toFixed(1) : null;

  const toggleConsent = (v: boolean) =>
    run((d) => upsertCustomer(d, { id: c.id, name: c.name, marketingAllowed: v }), v ? "Permissão de marketing registrada." : "Permissão de marketing revogada.");

  const suggest = () => {
    const r = run((d) => aiAssistant(d, "Resuma o histórico da cliente", { customerId: c.id }));
    if (!r) return;
    const tips: string[] = [];
    if (st.tags.includes("Inativo")) tips.push(c.marketingAllowed ? "Cliente inativo com permissão de marketing: considere um rascunho de reativação no MailX (exige aprovação)." : "Cliente inativo sem permissão de marketing: não enviar ofertas; use apenas contato operacional ou tarefa de relacionamento.");
    if (data.tickets.some((t) => t.status !== "ENCERRADA")) tips.push("Há solicitação de pós-venda em aberto: priorize a resolução antes de qualquer oferta.");
    if (st.tags.includes("Recorrente") || st.tags.includes("VIP")) tips.push(c.marketingAllowed ? "Cliente recorrente/VIP: avalie oferta personalizada de produto complementar à última compra." : "Cliente recorrente/VIP sem permissão de marketing: agradeça pelo canal preferido sem conteúdo promocional.");
    if (!tips.length) tips.push("Crie uma tarefa de acompanhamento após a próxima entrega para registrar a satisfação.");
    setSuggestion({ text: `${r.text}\n\nSugestões (baseadas apenas no histórico registrado):\n${tips.map((t) => `• ${t}`).join("\n")}`, links: r.links });
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href={`${B}/crm`} className="hover:underline">
            Clientes
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Avatar name={c.name} size={40} />
            {c.name}
            <TagBadges tags={st.tags} />
          </span>
        }
        subtitle={`${c.type === "PJ" ? `Pessoa jurídica · ${c.companyName ?? ""}` : "Pessoa física"} · cliente desde ${formatDate(c.createdAt)}`}
        actions={
          <>
            <ButtonLink href={`${B}/vendas/nova?cliente=${c.id}`} variant="primary" icon={<ShoppingCart className="size-4" />}>
              Nova venda
            </ButtonLink>
            <Button variant="secondary" icon={<ClipboardList className="size-4" />} onClick={() => setTaskOpen(true)}>
              Nova tarefa
            </Button>
            <ButtonLink href={`${B}/mailx?novo=1&cliente=${c.id}`} icon={<Mail className="size-4" />}>
              Novo e-mail
            </ButtonLink>
            <Button variant="secondary" icon={<LifeBuoy className="size-4" />} onClick={() => setTicketOpen(true)}>
              Abrir solicitação
            </Button>
            <Button variant="ghost" icon={<Pencil className="size-4" />} onClick={() => setEditOpen(true)}>
              Editar
            </Button>
          </>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total comprado" value={formatBRL(st.totalCents)} hint="líquido de devoluções" />
        <Stat label="Compras confirmadas" value={st.orders} />
        <Stat label="Última compra" value={st.lastPurchase ? formatDate(st.lastPurchase) : "—"} />
        <Stat label="Satisfação" value={satAvg ?? "N/D"} hint={`${data.sat.length} resposta(s)`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Tabs
            active={tab}
            onChange={setTab}
            items={[
              { key: "timeline", label: "Linha do tempo", count: data.timeline.length },
              { key: "compras", label: "Compras", count: data.orders.length },
              { key: "conversas", label: "Conversas", count: data.convs.length },
              { key: "posvenda", label: "Pós-venda", count: data.tickets.length + data.returns.length },
              { key: "emails", label: "E-mails", count: data.emails.length },
              { key: "tarefas", label: "Tarefas", count: data.tasks.length },
            ]}
          />
          <Card>
            {tab === "timeline" && (
              <ol className="divide-y divide-line-2">
                {data.timeline.map((e, i) => (
                  <li key={i} className="flex gap-3 px-5 py-3 text-sm">
                    <Badge withIcon={false} className="mt-0.5 shrink-0">
                      {e.kind}
                    </Badge>
                    <div className="min-w-0">
                      {e.href ? (
                        <Link href={e.href} className="text-ink hover:underline">
                          {e.text}
                        </Link>
                      ) : (
                        <p className="text-ink">{e.text}</p>
                      )}
                      <p className="text-xs text-ink-3">{formatDateTime(e.at)}</p>
                    </div>
                  </li>
                ))}
                {!data.timeline.length && <EmptyState title="Sem histórico registrado" />}
              </ol>
            )}
            {tab === "compras" && (
              <Table>
                <thead>
                  <tr>
                    <Th>Pedido</Th>
                    <Th>Data</Th>
                    <Th>Canal</Th>
                    <Th>Itens</Th>
                    <Th align="right">Total líquido</Th>
                    <Th>Status</Th>
                    <Th>Entrega</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.orders.map((o) => (
                    <Tr key={o.id}>
                      <Td>
                        <Link href={`${B}/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                          #{o.number}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap">{formatDate(o.confirmedAt ?? o.createdAt)}</Td>
                      <Td>{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                      <Td className="text-ink-2">{o.items.map((i) => `${i.quantity}× ${i.sku}`).join(", ")}</Td>
                      <Td align="right">{formatBRL(orderNetTotal(o))}</Td>
                      <Td>
                        <OrderStatusBadge status={o.status} />
                      </Td>
                      <Td>{o.status === "CONFIRMED" ? <FulfillmentBadge status={o.fulfillment} /> : "—"}</Td>
                    </Tr>
                  ))}
                  {!data.orders.length && (
                    <tr>
                      <Td colSpan={7}>
                        <EmptyState title="Nenhuma compra" action={<ButtonLink href={`${B}/vendas/nova?cliente=${c.id}`} variant="primary">Registrar venda</ButtonLink>} />
                      </Td>
                    </tr>
                  )}
                </tbody>
              </Table>
            )}
            {tab === "conversas" && (
              <div className="divide-y divide-line-2">
                {data.convs.map((x) => (
                  <Link key={x.id} href={`${B}/atendimento?c=${x.id}`} className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <MessagesSquare className="size-4 text-ink-3" aria-hidden /> {x.subject}
                      </span>
                      <span className="block truncate text-xs text-ink-3">{x.messages.at(-1)?.content}</span>
                      <span className="block text-xs text-ink-3">
                        {CONVERSATION_CHANNEL_LABEL[x.channel] ?? x.channel} · {formatDateTime(x.updatedAt)}
                      </span>
                    </span>
                    <Badge tone={x.status === "RESOLVED" ? "success" : x.status === "WAITING_HUMAN" ? "warning" : "info"} withIcon={false}>
                      {CONVERSATION_STATUS_LABEL[x.status]}
                    </Badge>
                  </Link>
                ))}
                {!data.convs.length && <EmptyState title="Nenhuma conversa" />}
              </div>
            )}
            {tab === "posvenda" && (
              <div className="divide-y divide-line-2">
                {data.tickets.map((t) => (
                  <div key={t.id} className="px-5 py-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      #{t.number} · {TICKET_TYPE_LABEL[t.type]} <Badge withIcon={false}>{TICKET_STATUS_LABEL[t.status]}</Badge>
                    </p>
                    <p className="text-ink-2">{t.description}</p>
                    <ul className="mt-1 space-y-0.5 text-xs text-ink-3">
                      {t.history.map((h, i) => (
                        <li key={i}>
                          {formatDateTime(h.at)} — {h.text} ({h.by})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {data.returns.map(({ o, i }) => (
                  <div key={i.id} className="px-5 py-3 text-sm">
                    Devolução: {i.returnedQuantity}× {i.sku} do{" "}
                    <Link href={`${B}/vendas/${o.id}`} className="text-brand-700 hover:underline">
                      pedido #{o.number}
                    </Link>{" "}
                    <span className="text-xs text-ink-3">(registro gerencial, sem estorno real)</span>
                  </div>
                ))}
                {!data.tickets.length && !data.returns.length && <EmptyState title="Nenhum registro de pós-venda" />}
              </div>
            )}
            {tab === "emails" && (
              <div className="divide-y divide-line-2">
                {data.emails.map((e) => (
                  <Link key={e.id} href={`${B}/mailx/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{e.subject}</span>
                      <span className="block text-xs text-ink-3">
                        {EMAIL_TYPE_LABEL[e.type] ?? e.type} · {formatDateTime(e.sentAt ?? e.updatedAt)}
                        {e.createdByAi ? " · rascunho da IA" : ""}
                      </span>
                    </span>
                    <Badge tone={e.state === "ENVIADO_SIMULADO" ? "success" : e.state === "AGUARDANDO_APROVACAO" ? "warning" : "neutral"} withIcon={false}>
                      {EMAIL_STATE_LABEL[e.state]}
                    </Badge>
                  </Link>
                ))}
                {!data.emails.length && <EmptyState title="Nenhum e-mail" />}
              </div>
            )}
            {tab === "tarefas" && (
              <div className="divide-y divide-line-2">
                {data.tasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span>
                      {t.title}
                      <span className="block text-xs text-ink-3">
                        Vence {formatDate(t.dueAt)} · {t.assignedTo}
                      </span>
                    </span>
                    {t.status === "ABERTA" ? (
                      <Button size="sm" variant="subtle" onClick={() => run((d) => setTaskStatus(d, t.id, "CONCLUIDA"), "Tarefa concluída.")}>
                        Concluir
                      </Button>
                    ) : (
                      <Badge withIcon={false}>{TASK_STATUS_LABEL[t.status]}</Badge>
                    )}
                  </div>
                ))}
                {!data.tasks.length && <EmptyState title="Nenhuma tarefa" />}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Contato" />
            <CardBody className="space-y-4">
              <KeyValue
                className="sm:grid-cols-1"
                items={[
                  ["E-mail", c.email ?? "—"],
                  ["Telefone", c.phone ?? "—"],
                  ["Canal preferido", PREFERRED_LABEL[c.preferredChannel] ?? c.preferredChannel],
                  ...(c.notes ? ([["Observações", c.notes]] as [string, string][]) : []),
                ]}
              />
              <div className="rounded-lg border border-line-2 p-3">
                <Checkbox checked={c.marketingAllowed} onChange={toggleConsent} label="Permite comunicações de marketing" hint="Alteração registrada na auditoria. O consentimento não é condição para atender dúvidas do cliente; e-mails operacionais seguem regras próprias." />
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Sugestão da IA" subtitle="IA simulada — baseada só no histórico registrado" icon={<Sparkles className="size-4" />} />
            <CardBody className="space-y-3">
              {suggestion ? (
                <>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{suggestion.text}</p>
                  {suggestion.links?.map((l) => (
                    <ButtonLink key={l.href} size="sm" href={l.href}>
                      {l.label}
                    </ButtonLink>
                  ))}
                </>
              ) : (
                <p className="text-sm text-ink-3">Peça um resumo e sugestões de relacionamento. Nenhuma ação é executada automaticamente.</p>
              )}
              <Button variant="subtle" icon={<Sparkles className="size-4" />} onClick={suggest} className="w-full">
                Sugerir ação com IA
              </Button>
              {!c.marketingAllowed && (
                <Notice tone="info">Sem permissão de marketing: sugestões não incluem ofertas ou campanhas para este cliente.</Notice>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <CustomerFormModal open={editOpen} onClose={() => setEditOpen(false)} customer={c} />
      <TaskFormModal open={taskOpen} onClose={() => setTaskOpen(false)} customerId={c.id} />
      <TicketFormModal open={ticketOpen} onClose={() => setTicketOpen(false)} customerId={c.id} />
    </div>
  );
}
