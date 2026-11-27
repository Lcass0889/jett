"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, LifeBuoy, Mail, Plus, Search, Smile, Star, Users, XCircle } from "lucide-react";
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  Select,
  Stat,
  Table,
  Tabs,
  Td,
  Textarea,
  Th,
  Tr,
  cx,
} from "@/components/ui";
import { CHANNEL_LABEL, FULFILLMENT, FULFILLMENT_LABEL, TASK_STATUS_LABEL, TICKET_STATUS, TICKET_STATUS_LABEL, TICKET_TYPES, TICKET_TYPE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { addSatisfaction, allowedFulfillment, customerName, customerStats, previewRecipients, setFulfillment, setTaskStatus, setTicketStatus, today } from "@/mockup/logic";
import type { MCampaign } from "@/mockup/types";
import { CustomerFormModal, PREFERRED_LABEL, TaskFormModal, TicketFormModal } from "./_components/forms";
import { FulfillmentBadge } from "../vendas/_components/badges";
import { TagBadges } from "./_components/tags";

export default function CrmPage() {
  const [tab, setTab] = useQueryParam("tab", "clientes");
  const { state } = useMock();
  const openTickets = state.tickets.filter((t) => t.status !== "ENCERRADA").length;
  const openTasks = state.tasks.filter((t) => t.status === "ABERTA").length;
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader title="Clientes" />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={setTab}
        items={[
          { key: "clientes", label: "Clientes", count: state.customers.length },
          { key: "pedidos", label: "Pedidos e entregas" },
          { key: "suporte", label: "Suporte", count: openTickets },
          { key: "tarefas", label: "Tarefas", count: openTasks },
          { key: "satisfacao", label: "Satisfação" },
          { key: "segmentos", label: "Segmentos" },
        ]}
      />
      {tab === "clientes" && <CustomersTab />}
      {tab === "pedidos" && <OrdersTab />}
      {tab === "suporte" && <SupportTab />}
      {tab === "tarefas" && <TasksTab />}
      {tab === "satisfacao" && <SatisfactionTab />}
      {tab === "segmentos" && <SegmentsTab />}
    </div>
  );
}

function CustomersTab() {
  const { state } = useMock();
  const [q, setQ] = useState("");
  const [tag, setTag] = useQueryParam("etiqueta", "");
  const [type, setType] = useState("");
  const [mkt, setMkt] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const cfg = state.settings.crm;
  const rows = useMemo(
    () =>
      state.customers
        .map((c) => ({ c, st: customerStats(state, c) }))
        .filter(({ c, st }) => {
          const n = q.trim().toLowerCase();
          if (n && !`${c.name} ${c.email ?? ""} ${c.companyName ?? ""} ${c.phone ?? ""}`.toLowerCase().includes(n)) return false;
          if (tag && !st.tags.includes(tag)) return false;
          if (type && c.type !== type) return false;
          if (mkt === "sim" && !c.marketingAllowed) return false;
          if (mkt === "nao" && c.marketingAllowed) return false;
          return true;
        }),
    [state, q, tag, type, mkt],
  );
  const PAGE = 12;
  return (
    <>
      <Card>
        <CardHeader title="Clientes" subtitle="Pessoa física e jurídica" actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Novo cliente</Button>} />
        <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Buscar" htmlFor="c-busca">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
              <Input id="c-busca" className="pl-9" placeholder="Nome, e-mail, empresa…" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
            </div>
          </Field>
          <Field label="Etiqueta" htmlFor="c-tag">
            <Select id="c-tag" value={tag} onChange={(e) => (setTag(e.target.value), setPage(1))}>
              <option value="">Todas</option>
              {["Novo", "Recorrente", "Inativo", "VIP"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo" htmlFor="c-tipo">
            <Select id="c-tipo" value={type} onChange={(e) => (setType(e.target.value), setPage(1))}>
              <option value="">PF e PJ</option>
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </Select>
          </Field>
          <Field label="Marketing" htmlFor="c-mkt">
            <Select id="c-mkt" value={mkt} onChange={(e) => (setMkt(e.target.value), setPage(1))}>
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
            {rows.slice((page - 1) * PAGE, page * PAGE).map(({ c, st }) => (
              <Tr key={c.id}>
                <Td>
                  <Link href={`${B}/crm/clientes/${c.id}`} className="flex items-center gap-2.5">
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
                <Td>{st.tags.length ? <TagBadges tags={st.tags} /> : <span className="text-ink-3">—</span>}</Td>
                <Td align="right">{st.orders}</Td>
                <Td align="right">{formatBRL(st.totalCents)}</Td>
                <Td className="whitespace-nowrap">{st.lastPurchase ? formatDate(st.lastPurchase) : "—"}</Td>
                <Td>{c.marketingAllowed ? <Badge tone="success">Permitido</Badge> : <Badge withIcon={false}>Não permitido</Badge>}</Td>
              </Tr>
            ))}
            {!rows.length && (
              <tr>
                <Td colSpan={7}>
                  <EmptyState icon={<Users className="size-5" />} title="Nenhum cliente encontrado" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
      </Card>
      <Notice className="mt-4" tone="info" title="Critérios das etiquetas (configuráveis em Configurações)">
        <strong>Novo</strong>: até 1 compra e cadastro há ≤ {cfg.newCustomerDays} dias · <strong>Recorrente</strong>: ≥ {cfg.recurringMinOrders} compras confirmadas · <strong>Inativo</strong>: sem compra há mais de {cfg.inactiveDays} dias (ou sem compras e cadastro mais antigo) · <strong>VIP</strong>: marcação manual ou total comprado ≥ {formatBRL(cfg.vipMinTotalCents)}.
      </Notice>
      <CustomerFormModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function OrdersTab() {
  const { state, run } = useMock();
  const [ful, setFul] = useQueryParam("entrega", "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const rows = state.orders.filter((o) => {
    if (o.status !== "CONFIRMED") return false;
    if (ful && o.fulfillment !== ful) return false;
    const n = q.trim().toLowerCase();
    if (n && !`${o.number} ${customerName(state, o.customerId)}`.toLowerCase().includes(n.replace("#", ""))) return false;
    return true;
  });
  const PAGE = 15;
  return (
    <Card>
      <CardHeader title="Pedidos confirmados e entregas" subtitle="Acompanhamento separado do status comercial. Sem integração com transportadora: sem rastreamento em tempo real." />
      <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Buscar" htmlFor="po-q">
          <Input id="po-q" placeholder="Nº ou cliente" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
        </Field>
        <Field label="Status de entrega" htmlFor="po-f">
          <Select id="po-f" value={ful} onChange={(e) => (setFul(e.target.value), setPage(1))}>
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
          {rows.slice((page - 1) * PAGE, page * PAGE).map((o) => {
            const next = allowedFulfillment(o.fulfillment);
            return (
              <Tr key={o.id}>
                <Td>
                  <Link href={`${B}/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                    #{o.number}
                  </Link>
                  <span className="block text-xs text-ink-3">{formatDateTime(o.confirmedAt)}</span>
                </Td>
                <Td>{o.customerId ? <Link href={`${B}/crm/clientes/${o.customerId}`} className="hover:underline">{customerName(state, o.customerId)}</Link> : <span className="text-ink-3">Venda anônima</span>}</Td>
                <Td>{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                <Td align="right">{formatBRL(o.totalCents)}</Td>
                <Td>
                  <FulfillmentBadge status={o.fulfillment} />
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
                        onChange={(e) =>
                          e.target.value &&
                          run(
                            (d) => setFulfillment(d, o.id, e.target.value),
                            (r) => (r.already ? "Status já era esse." : e.target.value === "CONCLUIDO" ? "Concluído: tarefa de acompanhamento e rascunho de satisfação criados." : "Status atualizado."),
                          )
                        }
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
          {!rows.length && (
            <tr>
              <Td colSpan={6}>
                <EmptyState title="Nenhum pedido neste filtro" />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
    </Card>
  );
}

function SupportTab() {
  const { state, run } = useMock();
  const [type, setType] = useState("");
  const [status, setStatus] = useQueryParam("status", "");
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState<{ id: string; text: string } | null>(null);
  const rows = state.tickets.filter((t) => (!type || t.type === type) && (!status || t.status === status));
  return (
    <>
      <Card>
        <CardHeader title="Solicitações de suporte" subtitle="Trocas, devoluções, reclamações e suporte. Devoluções aprovadas são registradas no pedido (sem estorno real)." actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Nova solicitação</Button>} />
        <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-3">
          <Field label="Tipo" htmlFor="s-t">
            <Select id="s-t" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Todos</option>
              {TICKET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TICKET_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="s-s">
            <Select id="s-s" value={status} onChange={(e) => setStatus(e.target.value)}>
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
          {rows.map((t) => {
            const order = t.orderId ? state.orders.find((o) => o.id === t.orderId) : null;
            return (
              <div key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                <div className="min-w-0 max-w-2xl">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    #{t.number} · {TICKET_TYPE_LABEL[t.type]}
                    <Badge tone={t.status === "ENCERRADA" ? "success" : t.status === "EM_ANALISE" ? "info" : "warning"} withIcon={t.status === "ENCERRADA"}>
                      {TICKET_STATUS_LABEL[t.status]}
                    </Badge>
                  </p>
                  <p className="mt-1 text-sm text-ink-2">{t.description}</p>
                  {t.resolution && <p className="mt-1 text-xs text-ok">Resolução: {t.resolution}</p>}
                  <p className="mt-1 text-xs text-ink-3">
                    <Link href={`${B}/crm/clientes/${t.customerId}`} className="hover:underline">
                      {customerName(state, t.customerId)}
                    </Link>
                    {order && (
                      <>
                        {" · "}
                        <Link href={`${B}/vendas/${order.id}`} className="hover:underline">
                          Pedido #{order.number}
                        </Link>
                      </>
                    )}
                    {" · "}aberta em {formatDateTime(t.createdAt)} · {t.history.length} registro(s) no histórico
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {t.status === "ABERTA" && (
                    <Button size="sm" variant="secondary" onClick={() => run((d) => setTicketStatus(d, t.id, "EM_ANALISE"), "Solicitação em análise.")}>
                      Iniciar análise
                    </Button>
                  )}
                  {t.status !== "ENCERRADA" && (
                    <Button size="sm" variant="subtle" onClick={() => setClosing({ id: t.id, text: "" })}>
                      Encerrar
                    </Button>
                  )}
                  {order && (t.type === "DEVOLUCAO" || t.type === "TROCA") && t.status !== "ENCERRADA" && (
                    <ButtonLink size="sm" href={`${B}/vendas/${order.id}`}>
                      Registrar devolução no pedido
                    </ButtonLink>
                  )}
                </div>
              </div>
            );
          })}
          {!rows.length && <EmptyState icon={<LifeBuoy className="size-5" />} title="Nenhuma solicitação neste filtro" />}
        </div>
      </Card>
      <TicketFormModal open={open} onClose={() => setOpen(false)} />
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
              onClick={() => {
                const r = run((d) => {
                  setTicketStatus(d, closing!.id, "ENCERRADA", closing!.text.trim() || undefined);
                  return true;
                }, "Solicitação encerrada.");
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

function TasksTab() {
  const { state, run } = useMock();
  const [status, setStatus] = useQueryParam("status", "ABERTA");
  const [open, setOpen] = useState(false);
  const ref = today(state);
  const rows = state.tasks.filter((t) => !status || t.status === status).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const overdue = state.tasks.filter((t) => t.status === "ABERTA" && t.dueAt < ref).length;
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
              <Select id="t-st" value={status} onChange={(e) => setStatus(e.target.value)}>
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
            {rows.map((t) => {
              const late = t.status === "ABERTA" && t.dueAt < ref;
              const order = t.orderId ? state.orders.find((o) => o.id === t.orderId) : null;
              return (
                <Tr key={t.id} className={cx(late && "bg-warn-50/50")}>
                  <Td>
                    <span className="font-medium">{t.title}</span>
                    {order && (
                      <Link href={`${B}/vendas/${order.id}`} className="block text-xs text-ink-3 hover:underline">
                        Pedido #{order.number}
                      </Link>
                    )}
                    {t.eventKey && <span className="block text-xs text-ink-3">Gerada automaticamente por evento</span>}
                  </Td>
                  <Td>
                    <Link href={`${B}/crm/clientes/${t.customerId}`} className="hover:underline">
                      {customerName(state, t.customerId)}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {formatDate(t.dueAt)} {late && <Badge tone="warning">Atrasada</Badge>}
                  </Td>
                  <Td>{t.assignedTo}</Td>
                  <Td>
                    <Badge tone={t.status === "CONCLUIDA" ? "success" : t.status === "CANCELADA" ? "neutral" : "info"} withIcon={t.status === "CONCLUIDA"}>
                      {TASK_STATUS_LABEL[t.status]}
                    </Badge>
                  </Td>
                  <Td align="right">
                    {t.status === "ABERTA" ? (
                      <span className="inline-flex gap-1">
                        <Button size="sm" variant="subtle" icon={<CheckCircle2 className="size-4" />} onClick={() => run((d) => setTaskStatus(d, t.id, "CONCLUIDA"), "Tarefa concluída.")}>
                          Concluir
                        </Button>
                        <Button size="sm" variant="ghost" aria-label="Cancelar tarefa" icon={<XCircle className="size-4" />} onClick={() => run((d) => setTaskStatus(d, t.id, "CANCELADA"), "Tarefa cancelada.")} />
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => run((d) => setTaskStatus(d, t.id, "ABERTA"), "Tarefa reaberta.")}>
                        Reabrir
                      </Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
            {!rows.length && (
              <tr>
                <Td colSpan={6}>
                  <EmptyState icon={<ClipboardList className="size-5" />} title="Nenhuma tarefa neste filtro" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <TaskFormModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SatisfactionTab() {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ orderId: "", score: "5", comment: "", source: "MANUAL" as "MANUAL" | "SIMULADO" });
  const rows = state.satisfaction;
  const avg = rows.length ? rows.reduce((a, r) => a + r.score, 0) / rows.length : null;
  const eligible = state.orders.filter((o) => o.status === "CONFIRMED" && o.fulfillment === "CONCLUIDO" && o.customerId && !rows.some((r) => r.orderId === o.id));
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: rows.filter((r) => r.score === n).length }));
  const save = () => {
    const r = run((d) => {
      addSatisfaction(d, { orderId: f.orderId, score: Number(f.score), comment: f.comment.trim(), source: f.source });
      return true;
    }, "Resposta registrada.");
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
        <Stat label="Pesquisas enviadas (simulado)" value={state.emails.filter((e) => e.type === "PESQUISA_SATISFACAO" && e.state === "ENVIADO_SIMULADO").length} icon={<Mail className="size-4" />} />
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
              {rows.map((r) => {
                const o = state.orders.find((x) => x.id === r.orderId);
                return (
                  <Tr key={r.id}>
                    <Td className="whitespace-nowrap text-ink-3">{formatDate(r.createdAt)}</Td>
                    <Td>
                      <Link href={`${B}/crm/clientes/${r.customerId}`} className="hover:underline">
                        {customerName(state, r.customerId)}
                      </Link>
                    </Td>
                    <Td>{o ? <Link href={`${B}/vendas/${o.id}`} className="hover:underline">#{o.number}</Link> : "—"}</Td>
                    <Td align="center" className="font-semibold">
                      {r.score}/5
                    </Td>
                    <Td className="text-ink-2">{r.comment || "—"}</Td>
                    <Td>{r.source === "SIMULADO" ? <Badge tone="warning">Simulada</Badge> : <Badge withIcon={false}>Manual</Badge>}</Td>
                  </Tr>
                );
              })}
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
            <Button onClick={save} disabled={!f.orderId}>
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
                  #{o.number} — {customerName(state, o.customerId)}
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

function SegmentsTab() {
  const { state } = useMock();
  const [type, setType] = useState<MCampaign["segment"]["type"]>("INTERESSE_PRODUTO");
  const [productId, setProductId] = useState(state.products.find((p) => p.sku === "TRAIL-X-40")?.id ?? state.products[0]?.id ?? "");
  const [tag, setTag] = useState("VIP");
  const [days, setDays] = useState(String(state.settings.crm.inactiveDays));
  const seg: MCampaign["segment"] = type === "INTERESSE_PRODUTO" ? { type, productId } : type === "TAG" ? { type, tag } : type === "INATIVOS" ? { type, days: Number(days) || 90 } : { type };
  const pv = previewRecipients(state, seg);
  const product = state.products.find((p) => p.id === productId);
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      <Card>
        <CardHeader title="Definir segmento" subtitle="Sem inferir atributos sensíveis: apenas compras, interações e etiquetas." />
        <CardBody className="space-y-3">
          <Field label="Critério" htmlFor="sg-t">
            <Select id="sg-t" value={type} onChange={(e) => setType(e.target.value as MCampaign["segment"]["type"])}>
              <option value="INTERESSE_PRODUTO">Interesse em produto (compras na mesma linha/categoria ou conversas)</option>
              <option value="INATIVOS">Clientes inativos</option>
              <option value="TAG">Por etiqueta</option>
              <option value="TODOS_COM_PERMISSAO">Todos os clientes</option>
            </Select>
          </Field>
          {type === "INTERESSE_PRODUTO" && (
            <Field label="Produto" htmlFor="sg-p" hint="Útil para mercadoria parada identificada no Estoque.">
              <Select id="sg-p" value={productId} onChange={(e) => setProductId(e.target.value)}>
                {state.products.map((p) => (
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
          <ButtonLink variant="primary" className="w-full" href={`${B}/mailx?tab=campanhas&novo=${type === "INTERESSE_PRODUTO" ? productId : ""}`} icon={<Mail className="size-4" />}>
            Criar campanha no MailX
          </ButtonLink>
          <p className="text-xs text-ink-3">A campanha passa por revisão e aprovação; o consentimento é revalidado no momento do envio simulado.</p>
        </CardBody>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader title="Prévia do público" subtitle={type === "INTERESSE_PRODUTO" && product ? `Interessados em ${product.name}` : undefined} />
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Stat label="Elegíveis (com permissão de marketing)" value={pv.eligible.length} tone="success" icon={<CheckCircle2 className="size-4" />} />
          <Stat label="Bloqueados" value={pv.blocked.length} hint="sem permissão ou sem e-mail" tone="warning" icon={<XCircle className="size-4" />} />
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
            {pv.eligible.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <Link href={`${B}/crm/clientes/${c.id}`} className="hover:underline">
                    {c.name}
                  </Link>
                </Td>
                <Td className="text-ink-2">{c.email}</Td>
                <Td>
                  <Badge tone="success">Elegível</Badge>
                </Td>
              </Tr>
            ))}
            {pv.blocked.map(({ customer, reason }) => (
              <Tr key={customer.id}>
                <Td>
                  <Link href={`${B}/crm/clientes/${customer.id}`} className="hover:underline">
                    {customer.name}
                  </Link>
                </Td>
                <Td className="text-ink-2">{customer.email ?? "—"}</Td>
                <Td>
                  <Badge tone="warning">Bloqueado: {reason}</Badge>
                </Td>
              </Tr>
            ))}
            {!pv.eligible.length && !pv.blocked.length && (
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
