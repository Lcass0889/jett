"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, LifeBuoy, Mail, Plus, Search, Smile, Star, Users, XCircle } from "lucide-react";
import { Avatar, Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, Spinner, Stat, Table, Tabs, Td, Textarea, Th, Tr, cx } from "@/components/ui";
import { CHANNEL_LABEL, FULFILLMENT, FULFILLMENT_LABEL, TASK_STATUS_LABEL, TICKET_STATUS, TICKET_STATUS_LABEL, TICKET_TYPES, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDate, formatDateTime, dateKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { FulfillmentBadge, TagBadges, useUrlParams } from "../vendas/_components/shared";
import { CustomerFormModal, PREFERRED_LABEL, TaskFormModal, TicketFormModal, type CrmOptions } from "./_components/forms";

type Any = any;
type CrmCfg = { newCustomerDays: number; recurringMinOrders: number; inactiveDays: number; vipMinTotalCents: number };

export function CrmView({ tab, counts, crm, today, data }: { tab: string; counts: { customers: number; tickets: number; tasks: number }; crm: CrmCfg; today: string; data: Any }) {
  const url = useUrlParams();
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader title="Pós-venda e CRM" subtitle="Tudo o que acontece depois da venda: entregas, trocas, suporte, tarefas de retorno e a opinião de cada cliente." />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={(k) => url.set({ tab: k === "clientes" ? null : k, q: null, status: null, tipo: null, etiqueta: null, marketing: null, entrega: null })}
        items={[
          { key: "clientes", label: "Clientes", count: counts.customers },
          { key: "pedidos", label: "Pedidos e entregas" },
          { key: "suporte", label: "Suporte", count: counts.tickets },
          { key: "tarefas", label: "Tarefas", count: counts.tasks },
          { key: "satisfacao", label: "Satisfação" },
          { key: "segmentos", label: "Segmentos" },
        ]}
      />
      {tab === "clientes" && data.customers && <CustomersTab rows={data.customers} crm={crm} />}
      {tab === "pedidos" && data.orders && <OrdersTab orders={data.orders} transitions={data.transitions} />}
      {tab === "suporte" && data.tickets && <SupportTab tickets={data.tickets} options={data.options} />}
      {tab === "tarefas" && data.tasks && <TasksTab tasks={data.tasks} options={data.options} statusFilter={data.statusFilter} today={today} />}
      {tab === "satisfacao" && data.satisfaction && <SatisfactionTab s={data.satisfaction} surveysSent={data.surveysSent} />}
      {tab === "segmentos" && data.products && <SegmentsTab products={data.products} crm={crm} />}
    </div>
  );
}

function SearchField({ id, placeholder }: { id: string; placeholder: string }) {
  const url = useUrlParams();
  const [q, setQ] = useState(url.get("q"));
  useEffect(() => {
    const t = setTimeout(() => q !== url.get("q") && url.set({ q }), 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Field label="Buscar" htmlFor={id}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <Input id={id} className="pl-9" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
    </Field>
  );
}

function CustomersTab({ rows, crm }: { rows: Any; crm: CrmCfg }) {
  const url = useUrlParams();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card>
        <CardHeader title="Clientes" subtitle="Pessoa física e jurídica" actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Novo cliente</Button>} />
        <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-4">
          <SearchField id="c-busca" placeholder="Nome, e-mail, empresa, telefone…" />
          <Field label="Etiqueta" htmlFor="c-tag">
            <Select id="c-tag" value={url.get("etiqueta")} onChange={(e) => url.set({ etiqueta: e.target.value })}>
              <option value="">Todas</option>
              {["Novo", "Recorrente", "Inativo", "VIP"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo" htmlFor="c-tipo">
            <Select id="c-tipo" value={url.get("tipo")} onChange={(e) => url.set({ tipo: e.target.value })}>
              <option value="">PF e PJ</option>
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </Select>
          </Field>
          <Field label="Marketing" htmlFor="c-mkt">
            <Select id="c-mkt" value={url.get("marketing")} onChange={(e) => url.set({ marketing: e.target.value })}>
              <option value="">Todos</option>
              <option value="sim">Com permissão</option>
              <option value="nao">Sem permissão</option>
            </Select>
          </Field>
        </CardBody>
        <Table>
          <thead>
            <tr>
              <Th>Cliente</Th>
              <Th>Contato</Th>
              <Th>Etiquetas</Th>
              <Th align="right">Compras</Th>
              <Th align="right">Total comprado</Th>
              <Th>Última compra</Th>
              <Th>Marketing</Th>
            </tr>
          </thead>
          <tbody>
            {rows.items.map((c: Any) => (
              <Tr key={c.id}>
                <Td>
                  <Link href={`/crm/clientes/${c.id}`} className="flex items-center gap-2.5">
                    <Avatar name={c.name} />
                    <span className="min-w-0">
                      <span className="block font-medium text-brand-700 hover:underline">{c.name}</span>
                      <span className="block text-xs text-ink-3">{c.type === "PJ" ? `PJ · ${c.companyName ?? ""}` : "Pessoa física"}</span>
                    </span>
                  </Link>
                </Td>
                <Td className="text-ink-2">
                  <span className="block">{c.email ?? "—"}</span>
                  <span className="block text-xs text-ink-3">Prefere: {PREFERRED_LABEL[c.preferredChannel] ?? c.preferredChannel}</span>
                </Td>
                <Td>{c.tags.length ? <TagBadges tags={c.tags} /> : <span className="text-ink-3">—</span>}</Td>
                <Td align="right">{c.stats.orders}</Td>
                <Td align="right">{formatBRL(c.stats.totalCents)}</Td>
                <Td className="whitespace-nowrap">{c.stats.lastPurchase ? formatDate(c.stats.lastPurchase) : "—"}</Td>
                <Td>{c.marketingAllowed ? <Badge tone="success">Permitido</Badge> : <Badge withIcon={false}>Não permitido</Badge>}</Td>
              </Tr>
            ))}
            {!rows.items.length && (
              <tr>
                <Td colSpan={7}>
                  <EmptyState icon={<Users className="size-5" />} title="Nenhum cliente encontrado" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={rows.page} pageSize={rows.pageSize} total={rows.total} onPage={(p) => url.set({ pagina: p })} />
      </Card>
      <Notice className="mt-4" tone="info" title="Critérios das etiquetas (configuráveis em Configurações)">
        <strong>Novo</strong>: até 1 compra e cadastro há ≤ {crm.newCustomerDays} dias · <strong>Recorrente</strong>: ≥ {crm.recurringMinOrders} compras confirmadas · <strong>Inativo</strong>: sem compra há mais de {crm.inactiveDays} dias (ou sem compras e cadastro mais antigo) · <strong>VIP</strong>: marcação manual ou total comprado ≥ {formatBRL(crm.vipMinTotalCents)}.
      </Notice>
      <CustomerFormModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function OrdersTab({ orders, transitions }: { orders: Any; transitions: Record<string, string[]> }) {
  const url = useUrlParams();
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title="Pedidos confirmados e entregas" subtitle="Acompanhamento separado do status comercial. Sem integração com transportadora: sem rastreamento em tempo real." />
      <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-3">
        <SearchField id="po-q" placeholder="Nº ou cliente" />
        <Field label="Status de entrega" htmlFor="po-f">
          <Select id="po-f" value={url.get("entrega")} onChange={(e) => url.set({ entrega: e.target.value })}>
            <option value="">Todos</option>
            {FULFILLMENT.map((f) => (
              <option key={f} value={f}>
                {FULFILLMENT_LABEL[f]}
              </option>
            ))}
          </Select>
        </Field>
      </CardBody>
      <Table>
        <thead>
          <tr>
            <Th>Pedido</Th>
            <Th>Cliente</Th>
            <Th>Canal</Th>
            <Th align="right">Total</Th>
            <Th>Entrega</Th>
            <Th>Atualizar</Th>
          </tr>
        </thead>
        <tbody>
          {orders.items.map((o: Any) => {
            const next = transitions[o.fulfillmentStatus] ?? [];
            return (
              <Tr key={o.id}>
                <Td>
                  <Link href={`/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                    #{o.number}
                  </Link>
                  <span className="block text-xs text-ink-3">{formatDateTime(o.confirmedAt)}</span>
                </Td>
                <Td>
                  {o.customer ? (
                    <Link href={`/crm/clientes/${o.customer.id}`} className="hover:underline">
                      {o.customer.name}
                    </Link>
                  ) : (
                    <span className="text-ink-3">Venda anônima</span>
                  )}
                </Td>
                <Td>{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                <Td align="right">{formatBRL(o.totalCents)}</Td>
                <Td>
                  <FulfillmentBadge status={o.fulfillmentStatus} />
                </Td>
                <Td>
                  {next.length ? (
                    <>
                      <label htmlFor={`pf-${o.id}`} className="sr-only">
                        Atualizar entrega do pedido {o.number}
                      </label>
                      <Select
                        id={`pf-${o.id}`}
                        className="h-8 w-48 text-xs"
                        value=""
                        disabled={pending}
                        onChange={(e) => {
                          const to = e.target.value;
                          if (to) run(() => api<{ already: boolean }>(`/api/orders/${o.id}/fulfillment`, { body: { to } }), (r) => (r.already ? "Status já era esse." : to === "CONCLUIDO" ? "Concluído: tarefa de acompanhamento e rascunho de satisfação criados." : "Status atualizado."));
                        }}
                      >
                        <option value="">Mover para…</option>
                        {next.map((s) => (
                          <option key={s} value={s}>
                            {FULFILLMENT_LABEL[s]}
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : (
                    <span className="text-xs text-ink-3">Finalizado</span>
                  )}
                </Td>
              </Tr>
            );
          })}
          {!orders.items.length && (
            <tr>
              <Td colSpan={6}>
                <EmptyState title="Nenhum pedido neste filtro" />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={orders.page} pageSize={orders.pageSize} total={orders.total} onPage={(p) => url.set({ pagina: p })} />
    </Card>
  );
}

function SupportTab({ tickets, options }: { tickets: Any[]; options: CrmOptions }) {
  const url = useUrlParams();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState<{ id: string; text: string } | null>(null);
  const orderNum = new Map(options.orders.map((o) => [o.id, o.number]));
  return (
    <>
      <Card>
        <CardHeader title="Solicitações de suporte" subtitle="Trocas, devoluções, reclamações e suporte. Devoluções aprovadas são registradas no pedido (sem estorno real)." actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Nova solicitação</Button>} />
        <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-3">
          <Field label="Tipo" htmlFor="s-t">
            <Select id="s-t" value={url.get("tipo")} onChange={(e) => url.set({ tipo: e.target.value })}>
              <option value="">Todos</option>
              {TICKET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TICKET_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="s-s">
            <Select id="s-s" value={url.get("status")} onChange={(e) => url.set({ status: e.target.value })}>
              <option value="">Todos</option>
              {TICKET_STATUS.map((t) => (
                <option key={t} value={t}>
                  {TICKET_STATUS_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
        </CardBody>
        <div className="divide-y divide-line-2">
          {tickets.map((t) => (
            <div key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
              <div className="min-w-0 max-w-2xl">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  #{t.number} · {TICKET_TYPE_LABEL[t.type] ?? t.type}
                  <Badge tone={t.status === "ENCERRADA" ? "success" : t.status === "EM_ANALISE" ? "info" : "warning"} withIcon={t.status === "ENCERRADA"}>
                    {TICKET_STATUS_LABEL[t.status] ?? t.status}
                  </Badge>
                </p>
                <p className="mt-1 text-sm text-ink-2">{t.description}</p>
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
                  <Link href={`/crm/clientes/${t.customer.id}`} className="hover:underline">
                    {t.customer.name}
                  </Link>
                  {t.orderId && (
                    <>
                      {" · "}
                      <Link href={`/vendas/${t.orderId}`} className="hover:underline">
                        Pedido #{orderNum.get(t.orderId) ?? "—"}
                      </Link>
                    </>
                  )}
                  {" · "}aberta em {formatDateTime(t.createdAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.status === "ABERTA" && (
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => api(`/api/tickets/${t.id}/status`, { body: { status: "EM_ANALISE" } }), "Solicitação em análise.")}>
                    Iniciar análise
                  </Button>
                )}
                {t.status !== "ENCERRADA" && (
                  <Button size="sm" variant="subtle" onClick={() => setClosing({ id: t.id, text: "" })}>
                    Encerrar
                  </Button>
                )}
                {t.orderId && (t.type === "DEVOLUCAO" || t.type === "TROCA") && t.status !== "ENCERRADA" && (
                  <ButtonLink size="sm" href={`/vendas/${t.orderId}`}>
                    Registrar devolução no pedido
                  </ButtonLink>
                )}
              </div>
            </div>
          ))}
          {!tickets.length && <EmptyState icon={<LifeBuoy className="size-5" />} title="Nenhuma solicitação neste filtro" />}
        </div>
      </Card>
      <TicketFormModal open={open} onClose={() => setOpen(false)} options={options} />
      <Modal
        open={!!closing}
        onClose={() => setClosing(null)}
        title="Encerrar solicitação"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setClosing(null)}>
              Voltar
            </Button>
            <Button
              loading={pending}
              onClick={async () => {
                const r = await run(() => api(`/api/tickets/${closing!.id}/status`, { body: { status: "ENCERRADA", resolution: closing!.text.trim() || undefined } }), "Solicitação encerrada.");
                if (r) setClosing(null);
              }}
            >
              Encerrar
            </Button>
          </>
        }
      >
        <Field label="Resolução" htmlFor="tk-res">
          <Textarea id="tk-res" value={closing?.text ?? ""} onChange={(e) => setClosing((c) => (c ? { ...c, text: e.target.value } : c))} placeholder="Como foi resolvido?" />
        </Field>
      </Modal>
    </>
  );
}

function TasksTab({ tasks, options, statusFilter, today }: { tasks: Any[]; options: CrmOptions; statusFilter: string; today: string }) {
  const url = useUrlParams();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const orderNum = new Map(options.orders.map((o) => [o.id, o.number]));
  const isLate = (t: Any) => t.status === "ABERTA" && dateKey(new Date(t.dueAt)) < today;
  const overdue = tasks.filter(isLate).length;
  const set = (id: string, status: string, msg: string) => run(() => api(`/api/tasks/${id}/status`, { body: { status } }), msg);
  return (
    <>
      {overdue > 0 && (
        <Notice className="mb-4" tone="warning">
          {overdue} tarefa(s) aberta(s) com vencimento já passado.
        </Notice>
      )}
      <Card>
        <CardHeader title="Tarefas de acompanhamento" subtitle="Criadas manualmente, pela IA (com permissão) ou ao concluir pedidos — no máximo uma por evento." actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Nova tarefa</Button>} />
        <CardBody className="border-b border-line-2">
          <div className="w-48">
            <Field label="Status" htmlFor="t-st">
              <Select id="t-st" value={statusFilter} onChange={(e) => url.set({ status: e.target.value === "ABERTA" ? null : e.target.value || "" })}>
                <option value="">Todas</option>
                <option value="ABERTA">Abertas</option>
                <option value="CONCLUIDA">Concluídas</option>
                <option value="CANCELADA">Canceladas</option>
              </Select>
            </Field>
          </div>
        </CardBody>
        <Table>
          <thead>
            <tr>
              <Th>Tarefa</Th>
              <Th>Cliente</Th>
              <Th>Vencimento</Th>
              <Th>Responsável</Th>
              <Th>Status</Th>
              <Th align="right">Ações</Th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => {
              const late = isLate(t);
              return (
                <Tr key={t.id} className={cx(late && "bg-warn-50/50")}>
                  <Td>
                    <span className="font-medium">{t.title}</span>
                    {t.orderId && (
                      <Link href={`/vendas/${t.orderId}`} className="block text-xs text-ink-3 hover:underline">
                        Pedido #{orderNum.get(t.orderId) ?? "—"}
                      </Link>
                    )}
                    {t.eventKey && <span className="block text-xs text-ink-3">Gerada automaticamente por evento</span>}
                  </Td>
                  <Td>
                    <Link href={`/crm/clientes/${t.customer.id}`} className="hover:underline">
                      {t.customer.name}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {formatDate(t.dueAt)} {late && <Badge tone="warning">Atrasada</Badge>}
                  </Td>
                  <Td>{t.assignedName}</Td>
                  <Td>
                    <Badge tone={t.status === "CONCLUIDA" ? "success" : t.status === "CANCELADA" ? "neutral" : "info"} withIcon={t.status === "CONCLUIDA"}>
                      {TASK_STATUS_LABEL[t.status] ?? t.status}
                    </Badge>
                  </Td>
                  <Td align="right">
                    {t.status === "ABERTA" ? (
                      <span className="inline-flex gap-1">
                        <Button size="sm" variant="subtle" disabled={pending} icon={<CheckCircle2 className="size-4" />} onClick={() => set(t.id, "CONCLUIDA", "Tarefa concluída.")}>
                          Concluir
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} aria-label="Cancelar tarefa" icon={<XCircle className="size-4" />} onClick={() => set(t.id, "CANCELADA", "Tarefa cancelada.")} />
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => set(t.id, "ABERTA", "Tarefa reaberta.")}>
                        Reabrir
                      </Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
            {!tasks.length && (
              <tr>
                <Td colSpan={6}>
                  <EmptyState icon={<ClipboardList className="size-5" />} title="Nenhuma tarefa neste filtro" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <TaskFormModal open={open} onClose={() => setOpen(false)} options={options} />
    </>
  );
}

function SatisfactionTab({ s, surveysSent }: { s: Any; surveysSent: number }) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ orderId: "", score: "5", comment: "", source: "MANUAL" as "MANUAL" | "SIMULADO" });
  const rows: Any[] = s.responses;
  const eligible: Any[] = s.eligible;
  const avg = rows.length ? rows.reduce((a, r) => a + r.score, 0) / rows.length : null;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: rows.filter((r) => r.score === n).length }));
  const save = async () => {
    const r = await run(() => api("/api/satisfaction", { body: { orderId: f.orderId, score: Number(f.score), comment: f.comment.trim() || undefined, source: f.source } }), "Resposta registrada.");
    if (r) {
      setOpen(false);
      setF({ orderId: "", score: "5", comment: "", source: "MANUAL" });
    }
  };
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Nota média" value={avg != null ? avg.toFixed(1) : "N/D"} hint="escala de 1 a 5" icon={<Star className="size-4" />} tone="purple" />
        <Stat label="Respostas" value={rows.length} hint={`${rows.filter((r) => r.source === "SIMULADO").length} simulada(s)`} icon={<Smile className="size-4" />} />
        <Stat label="Pedidos concluídos sem resposta" value={eligible.length} icon={<ClipboardList className="size-4" />} />
        <Stat label="Pesquisas enviadas" value={surveysSent} icon={<Mail className="size-4" />} />
      </div>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Respostas de satisfação" subtitle="Registro manual ou simulado (identificado). Não há coleta automática real." actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)} disabled={!eligible.length}>Registrar resposta</Button>} />
          <Table>
            <thead>
              <tr>
                <Th>Data</Th>
                <Th>Cliente</Th>
                <Th>Pedido</Th>
                <Th align="center">Nota</Th>
                <Th>Comentário</Th>
                <Th>Origem</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="whitespace-nowrap text-ink-3">{formatDate(r.createdAt)}</Td>
                  <Td>
                    <Link href={`/crm/clientes/${r.customer.id}`} className="hover:underline">
                      {r.customer.name}
                    </Link>
                  </Td>
                  <Td>
                    <Link href={`/vendas/${r.orderId}`} className="hover:underline">
                      #{r.orderNumber ?? "—"}
                    </Link>
                  </Td>
                  <Td align="center" className="font-semibold">
                    {r.score}/5
                  </Td>
                  <Td className="text-ink-2">{r.comment || "—"}</Td>
                  <Td>{r.source === "SIMULADO" ? <Badge tone="warning">Simulada</Badge> : <Badge withIcon={false}>Manual</Badge>}</Td>
                </Tr>
              ))}
              {!rows.length && (
                <tr>
                  <Td colSpan={6}>
                    <EmptyState title="Nenhuma resposta registrada" />
                  </Td>
                </tr>
              )}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Distribuição das notas" />
          <CardBody className="space-y-2">
            {dist.map((d) => (
              <div key={d.n} className="flex items-center gap-3 text-sm">
                <span className="w-8 tabular">{d.n} ★</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-line-2" aria-hidden>
                  <div className="h-full rounded-full bg-brand" style={{ width: `${rows.length ? (d.c / rows.length) * 100 : 0}%` }} />
                </div>
                <span className="w-6 text-right tabular text-ink-3">{d.c}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Registrar resposta de satisfação"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={!f.orderId} loading={pending}>
              Registrar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Pedido concluído" htmlFor="sat-o" required>
            <Select id="sat-o" value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })}>
              <option value="">Selecione…</option>
              {eligible.map((o) => (
                <option key={o.id} value={o.id}>
                  #{o.number} — {o.customerName}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nota (1 a 5)" htmlFor="sat-n">
              <Select id="sat-n" value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })}>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Origem" htmlFor="sat-src">
              <Select id="sat-src" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as "MANUAL" | "SIMULADO" })}>
                <option value="MANUAL">Manual (informada pelo cliente)</option>
                <option value="SIMULADO">Simulada (demonstração)</option>
              </Select>
            </Field>
          </div>
          <Field label="Comentário" htmlFor="sat-c">
            <Textarea id="sat-c" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

type Preview = { eligible: { id: string; name: string; email: string | null }[]; blocked: { customer: { id: string; name: string; email: string | null }; reason: string }[] };

function SegmentsTab({ products, crm }: { products: { id: string; sku: string; name: string }[]; crm: CrmCfg }) {
  const [type, setType] = useState<"INTERESSE_PRODUTO" | "INATIVOS" | "TAG" | "TODOS_COM_PERMISSAO">("INTERESSE_PRODUTO");
  const [productId, setProductId] = useState(products.find((p) => p.sku === "TRAIL-X-40")?.id ?? products[0]?.id ?? "");
  const [tag, setTag] = useState("VIP");
  const [days, setDays] = useState(String(crm.inactiveDays));
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const seg = type === "INTERESSE_PRODUTO" ? { type, productId } : type === "TAG" ? { type, tag } : type === "INATIVOS" ? { type, days: Math.max(1, Number(days) || 90) } : { type };
    if (type === "INTERESSE_PRODUTO" && !productId) return;
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      api<Preview>("/api/segments/preview", { body: seg })
        .then((r) => alive && (setPv(r), setErr(null)))
        .catch((e) => alive && setErr(e instanceof Error ? e.message : "Falha ao calcular o segmento."))
        .finally(() => alive && setLoading(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [type, productId, tag, days]);
  const product = products.find((p) => p.id === productId);
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <Card>
        <CardHeader title="Definir segmento" subtitle="Sem inferir atributos sensíveis: apenas compras, interações e etiquetas." />
        <CardBody className="space-y-3">
          <Field label="Critério" htmlFor="sg-t">
            <Select id="sg-t" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              <option value="INTERESSE_PRODUTO">Interesse em produto (compras na mesma linha/categoria ou conversas)</option>
              <option value="INATIVOS">Clientes inativos</option>
              <option value="TAG">Por etiqueta</option>
              <option value="TODOS_COM_PERMISSAO">Todos os clientes</option>
            </Select>
          </Field>
          {type === "INTERESSE_PRODUTO" && (
            <Field label="Produto" htmlFor="sg-p" hint="Útil para mercadoria parada identificada no Inventário inteligente.">
              <Select id="sg-p" value={productId} onChange={(e) => setProductId(e.target.value)}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {type === "INATIVOS" && (
            <Field label="Sem compra há mais de (dias)" htmlFor="sg-d">
              <Input id="sg-d" type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
          )}
          {type === "TAG" && (
            <Field label="Etiqueta" htmlFor="sg-tag">
              <Select id="sg-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                {["Novo", "Recorrente", "Inativo", "VIP"].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <ButtonLink variant="primary" className="w-full" href={`/mailx?tab=campanhas&novo=${type === "INTERESSE_PRODUTO" ? productId : ""}`} icon={<Mail className="size-4" />}>
            Criar campanha no MailX
          </ButtonLink>
          <p className="text-xs text-ink-3">A campanha passa por revisão e aprovação; o consentimento é revalidado no momento do envio.</p>
        </CardBody>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader title="Prévia do público" subtitle={type === "INTERESSE_PRODUTO" && product ? `Interessados em ${product.name}` : undefined} actions={loading ? <Spinner className="size-4" /> : undefined} />
        {err && (
          <CardBody>
            <Notice tone="danger">{err}</Notice>
          </CardBody>
        )}
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Stat label="Elegíveis (com permissão de marketing)" value={pv ? pv.eligible.length : "—"} tone="success" icon={<CheckCircle2 className="size-4" />} />
          <Stat label="Bloqueados" value={pv ? pv.blocked.length : "—"} hint="sem permissão ou sem e-mail" tone="warning" icon={<XCircle className="size-4" />} />
        </CardBody>
        <Table>
          <thead>
            <tr>
              <Th>Cliente</Th>
              <Th>E-mail</Th>
              <Th>Situação</Th>
            </tr>
          </thead>
          <tbody>
            {pv?.eligible.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <Link href={`/crm/clientes/${c.id}`} className="hover:underline">
                    {c.name}
                  </Link>
                </Td>
                <Td className="text-ink-2">{c.email}</Td>
                <Td>
                  <Badge tone="success">Elegível</Badge>
                </Td>
              </Tr>
            ))}
            {pv?.blocked.map(({ customer, reason }) => (
              <Tr key={customer.id}>
                <Td>
                  <Link href={`/crm/clientes/${customer.id}`} className="hover:underline">
                    {customer.name}
                  </Link>
                </Td>
                <Td className="text-ink-2">{customer.email ?? "—"}</Td>
                <Td>
                  <Badge tone="warning">Bloqueado: {reason}</Badge>
                </Td>
              </Tr>
            ))}
            {pv && !pv.eligible.length && !pv.blocked.length && (
              <tr>
                <Td colSpan={3}>
                  <EmptyState title="Nenhum cliente neste segmento" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
