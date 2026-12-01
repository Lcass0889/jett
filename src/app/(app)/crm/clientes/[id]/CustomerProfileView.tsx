"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ClipboardList, Download, LifeBuoy, Mail, MessagesSquare, Pencil, ShieldAlert, ShoppingCart, Sparkles } from "lucide-react";
import { Avatar, Badge, Button, ButtonLink, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, KeyValue, Modal, Notice, PageHeader, Stat, Table, Tabs, Td, Th, Tr } from "@/components/ui";
import { CHANNEL_LABEL, CONVERSATION_CHANNEL_LABEL, CONVERSATION_STATUS_LABEL, EMAIL_STATE_LABEL, EMAIL_TYPE_LABEL, TASK_STATUS_LABEL, TICKET_STATUS_LABEL, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { FulfillmentBadge, OrderStatusBadge, TagBadges } from "../../../vendas/_components/shared";
import { CustomerFormModal, PREFERRED_LABEL, TaskFormModal, TicketFormModal, type CrmOptions } from "../../_components/forms";

type Any = any;

export function CustomerProfileView({ p, options, returns, consent, userNames, privacy = { canExport: false, canErase: false } }: { p: Any; options: CrmOptions; returns: Any[]; consent: Any[]; userNames: Record<string, string>; privacy?: { canExport: boolean; canErase: boolean } }) {
  const c = p.customer;
  const { run, pending } = useAction();
  const [tab, setTab] = useState("timeline");
  const [editOpen, setEditOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<{ text: string; links?: { label: string; href: string }[] } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const orderNum = new Map<string, number>(p.orders.map((o: Any) => [o.id, o.number]));

  const timeline = useMemo(() => {
    const ev: { at: string; kind: string; text: string; href?: string }[] = [
      ...p.orders.map((o: Any) => ({ at: o.confirmedAt ?? o.createdAt, kind: "Compra", text: `Pedido #${o.number} — ${formatBRL(o.totalCents)} (${o.status === "CONFIRMED" ? "confirmado" : o.status === "DRAFT" ? "rascunho" : "cancelado"})`, href: `/vendas/${o.id}` })),
      ...p.conversations.map((x: Any) => ({ at: x.createdAt, kind: "Conversa", text: `${x.subject ?? "Conversa"} · ${CONVERSATION_STATUS_LABEL[x.status] ?? x.status}`, href: `/atendimento?c=${x.id}` })),
      ...p.tickets.map((t: Any) => ({ at: t.createdAt, kind: "Pós-venda", text: `Solicitação #${t.number} · ${TICKET_TYPE_LABEL[t.type] ?? t.type} · ${TICKET_STATUS_LABEL[t.status] ?? t.status}`, href: "/crm?tab=suporte" })),
      ...p.emails.map((e: Any) => ({ at: e.updatedAt, kind: "E-mail", text: `${EMAIL_TYPE_LABEL[e.type] ?? e.type}: ${e.subject} · ${EMAIL_STATE_LABEL[e.state] ?? e.state}`, href: `/mailx/${e.id}` })),
      ...p.tasks.map((t: Any) => ({ at: t.createdAt, kind: "Tarefa", text: `${t.title} · ${TASK_STATUS_LABEL[t.status] ?? t.status}` })),
      ...p.satisfaction.map((s: Any) => ({ at: s.createdAt, kind: "Satisfação", text: `Nota ${s.score}/5${s.comment ? ` — “${s.comment}”` : ""}${s.source === "SIMULADO" ? " (simulada)" : ""}` })),
      ...returns.map((r: Any) => ({ at: r.createdAt, kind: "Devolução", text: `${r.quantity} un. do pedido #${orderNum.get(r.orderId) ?? "—"} (${r.condition === "VENDAVEL" ? "vendável" : "avariado"}; ${r.restocked ? "retornou ao estoque" : "sem retorno ao estoque"})`, href: `/vendas/${r.orderId}` })),
      ...consent.map((a: Any) => {
        let m: Any = {};
        try {
          m = JSON.parse(a.metadata);
        } catch {}
        return { at: a.createdAt, kind: "Consentimento", text: `${m.marketing ? "Permitiu marketing" : "Revogou marketing"} (por ${a.actorId ? userNames[a.actorId] ?? "—" : "Sistema"})` };
      }),
    ];
    return ev.sort((a, b) => b.at.localeCompare(a.at));
  }, [p, returns, consent, userNames]); // eslint-disable-line react-hooks/exhaustive-deps
  const returnedByOrder = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of returns) m.set(r.orderId, (m.get(r.orderId) ?? 0) + r.revenueCents);
    return m;
  }, [returns]);

  const toggleConsent = (v: boolean) => run(() => api(`/api/customers/${c.id}/consent`, { body: { allowed: v } }), v ? "Permissão de marketing registrada." : "Permissão de marketing revogada.");

  const suggest = async () => {
    setSuggesting(true);
    try {
      const r = await api<{ text: string; links: { label: string; href: string }[] }>("/api/assistant", { body: { message: "Resuma o histórico da cliente", customerId: c.id } });
      const tips: string[] = [];
      if (p.tags.includes("Inativo")) tips.push(c.marketingAllowed ? "Cliente inativo com permissão de marketing: considere um rascunho de reativação no MailX (exige aprovação)." : "Cliente inativo sem permissão de marketing: não enviar ofertas; use apenas contato operacional ou tarefa de relacionamento.");
      if (p.tickets.some((t: Any) => t.status !== "ENCERRADA")) tips.push("Há solicitação de pós-venda em aberto: priorize a resolução antes de qualquer oferta.");
      if (p.tags.includes("Recorrente") || p.tags.includes("VIP")) tips.push(c.marketingAllowed ? "Cliente recorrente/VIP: avalie oferta personalizada de produto complementar à última compra." : "Cliente recorrente/VIP sem permissão de marketing: agradeça pelo canal preferido sem conteúdo promocional.");
      if (!tips.length) tips.push("Crie uma tarefa de acompanhamento após a próxima entrega para registrar a satisfação.");
      setSuggestion({ text: `${r.text}\n\nSugestões (baseadas apenas no histórico registrado):\n${tips.map((t) => `• ${t}`).join("\n")}`, links: r.links });
    } catch (e) {
      setSuggestion({ text: e instanceof Error ? e.message : "Falha ao consultar a IA." });
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href="/crm" className="hover:underline">
            Pós-venda e CRM
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            <Avatar name={c.name} size={40} />
            {c.name}
            <TagBadges tags={p.tags} />
          </span>
        }
        subtitle={`${c.type === "PJ" ? `Pessoa jurídica · ${c.companyName ?? ""}` : "Pessoa física"} · cliente desde ${formatDate(c.createdAt)}`}
        actions={
          <>
            <ButtonLink href={`/vendas/nova?cliente=${c.id}`} variant="primary" icon={<ShoppingCart className="size-4" />}>
              Nova venda
            </ButtonLink>
            <Button variant="secondary" icon={<ClipboardList className="size-4" />} onClick={() => setTaskOpen(true)}>
              Nova tarefa
            </Button>
            <ButtonLink href={`/mailx?novo=1&cliente=${c.id}`} icon={<Mail className="size-4" />}>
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
        <Stat label="Total comprado" value={formatBRL(p.stats.totalCents)} hint="líquido de devoluções" />
        <Stat label="Compras confirmadas" value={p.stats.orders} />
        <Stat label="Última compra" value={p.stats.lastPurchase ? formatDate(p.stats.lastPurchase) : "—"} />
        <Stat label="Satisfação" value={p.stats.satisfactionAvg != null ? Number(p.stats.satisfactionAvg).toFixed(1) : "N/D"} hint={`${p.stats.satisfactionCount} resposta(s)`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-5 xl:col-span-2">
          <Tabs
            active={tab}
            onChange={setTab}
            items={[
              { key: "timeline", label: "Linha do tempo", count: timeline.length },
              { key: "compras", label: "Compras", count: p.orders.length },
              { key: "conversas", label: "Conversas", count: p.conversations.length },
              { key: "posvenda", label: "Pós-venda", count: p.tickets.length + returns.length },
              { key: "emails", label: "E-mails", count: p.emails.length },
              { key: "tarefas", label: "Tarefas", count: p.tasks.length },
            ]}
          />
          <Card>
            {tab === "timeline" && (
              <ol className="divide-y divide-line-2">
                {timeline.map((e, i) => (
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
                {!timeline.length && <EmptyState title="Sem histórico registrado" />}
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
                  {p.orders.map((o: Any) => (
                    <Tr key={o.id}>
                      <Td>
                        <Link href={`/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                          #{o.number}
                        </Link>
                      </Td>
                      <Td className="whitespace-nowrap">{formatDate(o.confirmedAt ?? o.createdAt)}</Td>
                      <Td>{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                      <Td className="text-ink-2">{o.items.map((i: Any) => `${i.quantity}× ${i.skuSnapshot}`).join(", ")}</Td>
                      <Td align="right" className="whitespace-nowrap">
                        {formatBRL(o.totalCents - (returnedByOrder.get(o.id) ?? 0))}
                        {returnedByOrder.get(o.id) ? <span className="block text-xs text-ink-3">de {formatBRL(o.totalCents)}, com devolução</span> : null}
                      </Td>
                      <Td>
                        <OrderStatusBadge status={o.status} />
                      </Td>
                      <Td>{o.status === "CONFIRMED" ? <FulfillmentBadge status={o.fulfillmentStatus} /> : "—"}</Td>
                    </Tr>
                  ))}
                  {!p.orders.length && (
                    <tr>
                      <Td colSpan={7}>
                        <EmptyState title="Nenhuma compra" action={<ButtonLink href={`/vendas/nova?cliente=${c.id}`} variant="primary">Registrar venda</ButtonLink>} />
                      </Td>
                    </tr>
                  )}
                </tbody>
              </Table>
            )}
            {tab === "conversas" && (
              <div className="divide-y divide-line-2">
                {p.conversations.map((x: Any) => (
                  <Link key={x.id} href={`/atendimento?c=${x.id}`} className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <MessagesSquare className="size-4 text-ink-3" aria-hidden /> {x.subject ?? "Conversa"}
                      </span>
                      <span className="block truncate text-xs text-ink-3">{x.messages?.[0]?.content}</span>
                      <span className="block text-xs text-ink-3">
                        {CONVERSATION_CHANNEL_LABEL[x.channel] ?? x.channel} · {formatDateTime(x.updatedAt)}
                      </span>
                    </span>
                    <Badge tone={x.status === "RESOLVED" ? "success" : x.status === "WAITING_HUMAN" ? "warning" : "info"} withIcon={false}>
                      {CONVERSATION_STATUS_LABEL[x.status] ?? x.status}
                    </Badge>
                  </Link>
                ))}
                {!p.conversations.length && <EmptyState title="Nenhuma conversa" />}
              </div>
            )}
            {tab === "posvenda" && (
              <div className="divide-y divide-line-2">
                {p.tickets.map((t: Any) => (
                  <div key={t.id} className="px-5 py-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      #{t.number} · {TICKET_TYPE_LABEL[t.type] ?? t.type} <Badge withIcon={false}>{TICKET_STATUS_LABEL[t.status] ?? t.status}</Badge>
                    </p>
                    <p className="text-ink-2">{t.description}</p>
                    {t.resolution && <p className="mt-1 text-xs text-ok">Resolução: {t.resolution}</p>}
                    {t.history?.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-xs text-ink-3">
                        {t.history.map((h: Any, k: number) => (
                          <li key={k}>
                            {formatDateTime(h.at)} — {h.text} ({h.by})
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-1 text-xs text-ink-3">
                      Aberta em {formatDateTime(t.createdAt)}
                      {t.orderId && (
                        <>
                          {" · "}
                          <Link href={`/vendas/${t.orderId}`} className="hover:underline">
                            pedido #{orderNum.get(t.orderId) ?? "—"}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                ))}
                {returns.map((r: Any) => (
                  <div key={r.id} className="px-5 py-3 text-sm">
                    Devolução: {r.quantity} un. do{" "}
                    <Link href={`/vendas/${r.orderId}`} className="text-brand-700 hover:underline">
                      pedido #{orderNum.get(r.orderId) ?? "—"}
                    </Link>{" "}
                    <span className="text-xs text-ink-3">
                      ({r.condition === "VENDAVEL" ? "vendável" : "avariado"}, {r.restocked ? "retornou ao estoque" : "sem retorno ao estoque"}; registro gerencial, sem estorno real)
                    </span>
                  </div>
                ))}
                {!p.tickets.length && !returns.length && <EmptyState title="Nenhum registro de pós-venda" />}
              </div>
            )}
            {tab === "emails" && (
              <div className="divide-y divide-line-2">
                {p.emails.map((e: Any) => (
                  <Link key={e.id} href={`/mailx/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{e.subject}</span>
                      <span className="block text-xs text-ink-3">
                        {EMAIL_TYPE_LABEL[e.type] ?? e.type} · {formatDateTime(e.updatedAt)}
                        {e.createdByAi ? " · rascunho da IA" : ""}
                      </span>
                    </span>
                    <Badge tone={e.state === "ENVIADO" ? "success" : e.state === "AGUARDANDO_APROVACAO" ? "warning" : "neutral"} withIcon={false}>
                      {EMAIL_STATE_LABEL[e.state] ?? e.state}
                    </Badge>
                  </Link>
                ))}
                {!p.emails.length && <EmptyState title="Nenhum e-mail" />}
              </div>
            )}
            {tab === "tarefas" && (
              <div className="divide-y divide-line-2">
                {p.tasks.map((t: Any) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <span>
                      {t.title}
                      <span className="block text-xs text-ink-3">
                        Vence {formatDate(t.dueAt)} · {t.assignedUserId ? userNames[t.assignedUserId] ?? "—" : "—"}
                      </span>
                    </span>
                    {t.status === "ABERTA" ? (
                      <Button size="sm" variant="subtle" disabled={pending} onClick={() => run(() => api(`/api/tasks/${t.id}/status`, { body: { status: "CONCLUIDA" } }), "Tarefa concluída.")}>
                        Concluir
                      </Button>
                    ) : (
                      <Badge withIcon={false}>{TASK_STATUS_LABEL[t.status] ?? t.status}</Badge>
                    )}
                  </div>
                ))}
                {!p.tasks.length && <EmptyState title="Nenhuma tarefa" />}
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
          {(privacy.canExport || privacy.canErase) && <PrivacyCard customer={c} privacy={privacy} />}
          <Card>
            <CardHeader title="Sugestão da IA" subtitle="Baseada só no histórico registrado; nada é executado automaticamente" icon={<Sparkles className="size-4" />} />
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
              <Button variant="subtle" icon={<Sparkles className="size-4" />} onClick={suggest} loading={suggesting} className="w-full">
                Sugerir ação com IA
              </Button>
              {!c.marketingAllowed && <Notice tone="info">Sem permissão de marketing: sugestões não incluem ofertas ou campanhas para este cliente.</Notice>}
            </CardBody>
          </Card>
        </div>
      </div>

      <CustomerFormModal open={editOpen} onClose={() => setEditOpen(false)} customer={c} />
      <TaskFormModal open={taskOpen} onClose={() => setTaskOpen(false)} options={options} customerId={c.id} />
      <TicketFormModal open={ticketOpen} onClose={() => setTicketOpen(false)} options={options} customerId={c.id} />
    </div>
  );
}

/** Direitos do titular (LGPD): exportar os dados e anonimizar o cadastro. */
function PrivacyCard({ customer, privacy }: { customer: Any; privacy: { canExport: boolean; canErase: boolean } }) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const anonymized = String(customer.name).startsWith("Cliente anonimizado");
  return (
    <Card>
      <CardHeader title="Privacidade (LGPD)" subtitle="Pedidos do próprio cliente sobre os dados dele. Confirme a identidade antes de entregar ou apagar dados." icon={<ShieldAlert className="size-4" />} />
      <CardBody className="space-y-3">
        {anonymized ? (
          <Notice tone="info">Cadastro anonimizado. Pedidos e valores foram mantidos sem dados pessoais, por obrigação legal.</Notice>
        ) : (
          <>
            {privacy.canExport && (
              // link comum (sem pré-carregamento): a exportação só acontece no clique e fica registrada na auditoria
              <a href={`/api/customers/${customer.id}/export`} download className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas">
                <Download className="size-4" /> Exportar dados do cliente (JSON)
              </a>
            )}
            {privacy.canErase && (
              <Button variant="ghost" onClick={() => setOpen(true)} className="text-bad">
                Anonimizar cadastro…
              </Button>
            )}
          </>
        )}
      </CardBody>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Anonimizar os dados deste cliente?"
        description="Não dá para desfazer. Nome, e-mail, telefone, observações, mensagens de conversas, e-mails e comentários serão apagados. Pedidos e valores ficam guardados sem identificação, para obrigações fiscais."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={pending || typed.trim() !== String(customer.name).trim()}
              onClick={async () => {
                const r = await run(() => api<{ label: string }>(`/api/customers/${customer.id}/anonymize`, { body: { confirmName: typed } }), (x) => `Cadastro anonimizado como “${x.label}”.`);
                if (r) setOpen(false);
              }}
            >
              Anonimizar definitivamente
            </Button>
          </>
        }
      >
        <Field label={`Para confirmar, digite o nome: ${customer.name}`} htmlFor="anon-name">
          <Input id="anon-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
      </Modal>
    </Card>
  );
}
