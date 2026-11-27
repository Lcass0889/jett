"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FileText, Plus, Search, ShoppingCart, Trash2, ArrowRightLeft } from "lucide-react";
import {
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
  Th,
  Tr,
} from "@/components/ui";
import { SimpleBars } from "@/components/charts";
import { CHANNELS, CHANNEL_LABEL, FULFILLMENT, FULFILLMENT_LABEL, OPPORTUNITY_STAGES, OPPORTUNITY_STAGE_LABEL, QUOTE_STATE_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { addDays, dateKey, formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { convertQuote, createQuote, customerName, orderNetTotal, today } from "@/mockup/logic";
import { dashboard, periodFromPreset } from "@/mockup/selectors";
import { createOpportunity, moveOpportunity } from "@/mockup/extra-vendas-crm";
import { FulfillmentBadge, OrderStatusBadge } from "./_components/badges";

const PAGE = 15;

export default function VendasPage() {
  const [tab, setTab] = useQueryParam("tab", "pedidos");
  const { state } = useMock();
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Vendas"
        actions={
          <ButtonLink href={`${B}/vendas/nova`} variant="primary" icon={<ShoppingCart className="size-4" />}>
            Nova venda
          </ButtonLink>
        }
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={setTab}
        items={[
          { key: "pedidos", label: "Pedidos", count: state.orders.length },
          { key: "orcamentos", label: "Orçamentos", count: state.quotes.length },
          { key: "pipeline", label: "Pipeline", count: state.opportunities.length },
          { key: "desempenho", label: "Desempenho" },
        ]}
      />
      {tab === "pedidos" && <OrdersTab />}
      {tab === "orcamentos" && <QuotesTab />}
      {tab === "pipeline" && <PipelineTab />}
      {tab === "desempenho" && <PerformanceTab />}
    </div>
  );
}

function OrdersTab() {
  const { state } = useMock();
  const [status, setStatus] = useQueryParam("status", "");
  const [channel, setChannel] = useQueryParam("canal", "");
  const [period, setPeriod] = useQueryParam("periodo", "todos");
  const [fulfillment, setFulfillment] = useQueryParam("entrega", "");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const ref = today(state);
  const tz = state.org.timezone;

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    const days = period === "7d" ? 7 : period === "30d" ? 30 : period === "90d" ? 90 : null;
    const from = days ? addDays(ref, -days + 1) : null;
    return state.orders.filter((o) => {
      if (status && o.status !== status) return false;
      if (channel && o.channel !== channel) return false;
      if (fulfillment && (o.status !== "CONFIRMED" || o.fulfillment !== fulfillment)) return false;
      if (from && dateKey(new Date(o.confirmedAt ?? o.createdAt), tz) < from) return false;
      if (n) {
        const hay = `${o.number} #${o.number} ${customerName(state, o.customerId)}`.toLowerCase();
        if (!hay.includes(n.replace(/^#/, "")) && !hay.includes(n)) return false;
      }
      return true;
    });
  }, [state, q, status, channel, period, fulfillment, ref, tz]);

  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const total = rows.filter((o) => o.status === "CONFIRMED").reduce((a, o) => a + orderNetTotal(o), 0);

  return (
    <Card>
      <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Buscar" htmlFor="v-busca">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input
              id="v-busca"
              className="pl-9"
              placeholder="Nº do pedido ou cliente"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </Field>
        <Field label="Status" htmlFor="v-status">
          <Select id="v-status" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))}>
            <option value="">Todos</option>
            <option value="DRAFT">Rascunho</option>
            <option value="CONFIRMED">Confirmada</option>
            <option value="CANCELLED">Cancelada</option>
          </Select>
        </Field>
        <Field label="Canal" htmlFor="v-canal">
          <Select id="v-canal" value={channel} onChange={(e) => (setChannel(e.target.value), setPage(1))}>
            <option value="">Todos</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Período" htmlFor="v-periodo">
          <Select id="v-periodo" value={period} onChange={(e) => (setPeriod(e.target.value), setPage(1))}>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="90d">Últimos 90 dias</option>
            <option value="todos">Todo o histórico</option>
          </Select>
        </Field>
        <Field label="Entrega" htmlFor="v-entrega">
          <Select id="v-entrega" value={fulfillment} onChange={(e) => (setFulfillment(e.target.value), setPage(1))}>
            <option value="">Todas</option>
            {FULFILLMENT.map((f) => (
              <option key={f} value={f}>
                {FULFILLMENT_LABEL[f]}
              </option>
            ))}
          </Select>
        </Field>
      </CardBody>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px] text-ink-3">
        <span>
          {rows.length === 1 ? "1 pedido" : `${rows.length} pedidos`}, somando <strong className="text-ink">{formatBRL(total)}</strong> em vendas confirmadas
        </span>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Nº</Th>
            <Th>Data</Th>
            <Th>Cliente</Th>
            <Th>Canal</Th>
            <Th align="right">Itens</Th>
            <Th align="right">Total</Th>
            <Th>Status</Th>
            <Th>Entrega</Th>
            <Th align="right">Recebido</Th>
          </tr>
        </thead>
        <tbody>
          {pageRows.map((o) => {
            const received = o.receipts.reduce((a, r) => a + r.amountCents, 0);
            const net = orderNetTotal(o);
            return (
              <Tr key={o.id}>
                <Td>
                  <Link href={`${B}/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                    #{o.number}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap text-ink-3">{formatDateTime(o.confirmedAt ?? o.createdAt)}</Td>
                <Td className="whitespace-nowrap">
                  {o.customerId ? (
                    <Link href={`${B}/crm/clientes/${o.customerId}`} className="hover:underline">
                      {customerName(state, o.customerId)}
                    </Link>
                  ) : (
                    <span className="text-ink-3">Venda anônima</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
                <Td align="right">{o.items.reduce((a, i) => a + i.quantity, 0)}</Td>
                <Td align="right" className="font-medium">
                  {formatBRL(o.totalCents)}
                </Td>
                <Td>
                  <OrderStatusBadge status={o.status} />
                </Td>
                <Td>{o.status === "CONFIRMED" ? <FulfillmentBadge status={o.fulfillment} /> : <span className="text-ink-3">—</span>}</Td>
                <Td align="right" className="whitespace-nowrap">
                  {o.status !== "CONFIRMED" ? (
                    <span className="text-ink-3">—</span>
                  ) : o.receiptTracking === "UNKNOWN" ? (
                    <span className="text-ink-3">não acompanhado</span>
                  ) : received >= net ? (
                    <span className="text-ok">pago</span>
                  ) : (
                    <span className="text-warn">
                      falta {formatBRL(net - received)}
                    </span>
                  )}
                </Td>
              </Tr>
            );
          })}
          {!pageRows.length && (
            <tr>
              <Td colSpan={9}>
                <EmptyState icon={<ShoppingCart className="size-5" />} title="Nenhum pedido encontrado" description="Ajuste os filtros ou registre uma nova venda." action={<ButtonLink href={`${B}/vendas/nova`} variant="primary">Nova venda</ButtonLink>} />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
    </Card>
  );
}

function QuotesTab() {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [validDays, setValidDays] = useState("10");
  const [lines, setLines] = useState<{ productId: string; quantity: string }[]>([{ productId: "", quantity: "1" }]);
  const products = state.products.filter((p) => p.active);
  const ref = today(state);

  const preview = lines.reduce((a, l) => {
    const p = products.find((x) => x.id === l.productId);
    return a + (p ? p.priceCents * (Number(l.quantity) || 0) : 0);
  }, 0);

  const save = () => {
    const r = run(
      (d) =>
        createQuote(d, {
          customerId,
          items: lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: Math.floor(Number(l.quantity)) })),
          validDays: Math.max(1, Math.floor(Number(validDays) || 1)),
        }),
      (q) => `Orçamento #${q.number} criado e oportunidade registrada no pipeline.`,
    );
    if (r) {
      setOpen(false);
      setLines([{ productId: "", quantity: "1" }]);
      setCustomerId("");
    }
  };

  return (
    <>
      <Notice className="mb-4" tone="info">
        Converter um orçamento cria um <strong>pedido em rascunho</strong>: o estoque só é baixado quando o pedido for confirmado. A conversão é idempotente (repetir abre o mesmo pedido).
      </Notice>
      <Card>
        <CardHeader title="Orçamentos" subtitle="Propostas vinculadas a cliente e itens" actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Novo orçamento</Button>} />
        <Table>
          <thead>
            <tr>
              <Th>Nº</Th>
              <Th>Cliente</Th>
              <Th>Itens</Th>
              <Th align="right">Total</Th>
              <Th>Validade</Th>
              <Th>Situação</Th>
              <Th align="right">Ações</Th>
            </tr>
          </thead>
          <tbody>
            {state.quotes.map((q) => {
              const expired = !q.convertedOrderId && q.expirationDate < ref;
              const order = q.convertedOrderId ? state.orders.find((o) => o.id === q.convertedOrderId) : null;
              return (
                <Tr key={q.id}>
                  <Td className="font-semibold">#{q.number}</Td>
                  <Td>
                    <Link href={`${B}/crm/clientes/${q.customerId}`} className="hover:underline">
                      {customerName(state, q.customerId)}
                    </Link>
                  </Td>
                  <Td className="text-ink-2">{q.items.map((i) => `${i.quantity}× ${i.sku}`).join(", ")}</Td>
                  <Td align="right">{formatBRL(q.totalCents)}</Td>
                  <Td className="whitespace-nowrap">{formatDate(q.expirationDate)}</Td>
                  <Td>
                    {expired ? <Badge tone="warning">Expirado</Badge> : <Badge tone={q.state === "CONVERTIDO" ? "success" : "info"} withIcon={q.state === "CONVERTIDO"}>{QUOTE_STATE_LABEL[q.state] ?? q.state}</Badge>}
                  </Td>
                  <Td align="right">
                    {order ? (
                      <ButtonLink size="sm" href={`${B}/vendas/${order.id}`}>
                        Pedido #{order.number}
                      </ButtonLink>
                    ) : (
                      <Button
                        size="sm"
                        variant="subtle"
                        disabled={expired}
                        icon={<ArrowRightLeft className="size-4" />}
                        onClick={() => run((d) => convertQuote(d, q.id), (o) => `Pedido #${o.number} criado em rascunho (sem baixa de estoque).`)}
                      >
                        Converter em pedido
                      </Button>
                    )}
                  </Td>
                </Tr>
              );
            })}
            {!state.quotes.length && (
              <tr>
                <Td colSpan={7}>
                  <EmptyState icon={<FileText className="size-5" />} title="Nenhum orçamento" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
      </Card>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo orçamento"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={save} disabled={!customerId}>
              Salvar orçamento
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cliente" htmlFor="q-cli" required>
              <Select id="q-cli" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Selecione…</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Validade (dias)" htmlFor="q-val">
              <Input id="q-val" type="number" min={1} value={validDays} onChange={(e) => setValidDays(e.target.value)} />
            </Field>
          </div>
          {lines.map((l, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_90px_auto] items-end gap-2">
              <Field label={`Item ${idx + 1}`} htmlFor={`q-p${idx}`}>
                <Select id={`q-p${idx}`} value={l.productId} onChange={(e) => setLines(lines.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x)))}>
                  <option value="">Produto…</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({formatBRL(p.priceCents)})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Qtd." htmlFor={`q-q${idx}`}>
                <Input id={`q-q${idx}`} type="number" min={1} value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))} />
              </Field>
              <Button variant="ghost" aria-label="Remover item" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== idx))} icon={<Trash2 className="size-4" />} />
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => setLines([...lines, { productId: "", quantity: "1" }])}>
              Adicionar item
            </Button>
            <p className="text-sm">
              Total estimado: <strong>{formatBRL(preview)}</strong>
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}

function PipelineTab() {
  const { state, run } = useMock();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customerId: "", title: "", value: "" });
  const save = () => {
    const cents = parseBRL(form.value || "0");
    const r = run((d) => createOpportunity(d, { customerId: form.customerId, title: form.title, estimatedValueCents: cents ?? -1 }), "Oportunidade criada.");
    if (r) {
      setOpen(false);
      setForm({ customerId: "", title: "", value: "" });
    }
  };
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
          Nova oportunidade
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {OPPORTUNITY_STAGES.map((stage) => {
          const items = state.opportunities.filter((o) => o.stage === stage);
          const sum = items.reduce((a, o) => a + o.estimatedValueCents, 0);
          return (
            <Card key={stage} className="flex flex-col bg-canvas/40">
              <div className="flex items-center justify-between border-b border-line-2 px-4 py-3">
                <p className="text-sm font-semibold">{OPPORTUNITY_STAGE_LABEL[stage]}</p>
                <span className="text-xs text-ink-3">
                  {items.length} · {formatBRL(sum)}
                </span>
              </div>
              <div className="space-y-2 p-3">
                {items.length === 0 && <p className="py-4 text-center text-xs text-ink-3">Sem oportunidades</p>}
                {items.map((o) => {
                  const order = o.relatedOrderId ? state.orders.find((x) => x.id === o.relatedOrderId) : null;
                  return (
                    <div key={o.id} className="rounded-lg border border-line bg-surface p-3 shadow-[var(--shadow-card)]">
                      <p className="text-sm font-medium text-ink">{o.title}</p>
                      <Link href={`${B}/crm/clientes/${o.customerId}`} className="text-xs text-brand-700 hover:underline">
                        {customerName(state, o.customerId)}
                      </Link>
                      <p className="mt-1 text-sm tabular">{formatBRL(o.estimatedValueCents)}</p>
                      {order && (
                        <Link href={`${B}/vendas/${order.id}`} className="mt-1 block text-xs text-ink-3 hover:underline">
                          Pedido #{order.number} · {order.status === "CONFIRMED" ? "confirmado" : order.status === "DRAFT" ? "rascunho" : "cancelado"}
                        </Link>
                      )}
                      <label className="sr-only" htmlFor={`st-${o.id}`}>
                        Mover estágio
                      </label>
                      <Select id={`st-${o.id}`} className="mt-2 h-8 text-xs" value={o.stage} onChange={(e) => run((d) => moveOpportunity(d, o.id, e.target.value), `Oportunidade movida para “${OPPORTUNITY_STAGE_LABEL[e.target.value]}”.`)}>
                        {OPPORTUNITY_STAGES.map((s) => (
                          <option key={s} value={s}>
                            Mover para: {OPPORTUNITY_STAGE_LABEL[s]}
                          </option>
                        ))}
                      </Select>
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nova oportunidade"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={save}>Criar</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Cliente" htmlFor="op-c" required>
            <Select id="op-c" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
              <option value="">Selecione…</option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Título" htmlFor="op-t" required>
            <Input id="op-t" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex.: Reposição de uniformes" />
          </Field>
          <Field label="Valor estimado (R$)" htmlFor="op-v" hint="Ex.: 1.250,00">
            <Input id="op-v" inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

function PerformanceTab() {
  const { state } = useMock();
  const [periodKey, setPeriodKey] = useState("30d");
  const d = dashboard(state, periodFromPreset(state, periodKey), null);
  return (
    <>
      <div className="mb-4 w-48">
        <Field label="Período" htmlFor="perf-p">
          <Select id="perf-p" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)}>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="90d">Últimos 90 dias</option>
          </Select>
        </Field>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendas confirmadas" value={d.ordersCount} />
        <Stat label="Faturamento líquido" value={formatBRL(d.revenue)} />
        <Stat label="Ticket médio" value={d.avgTicket != null ? formatBRL(d.avgTicket) : "sem dados"} />
        <Stat label="Canais com venda" value={d.byChannel.length} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Desempenho por canal" subtitle="Valor líquido de vendas confirmadas" />
          <CardBody>
            {d.byChannel.length ? (
              <SimpleBars data={d.byChannel.map((c) => ({ canal: CHANNEL_LABEL[c.channel as keyof typeof CHANNEL_LABEL] ?? c.channel, valor: c.cents / 100 }))} dataKey="valor" nameKey="canal" label="Valor por canal" money horizontal />
            ) : (
              <EmptyState title="Sem vendas no período" />
            )}
          </CardBody>
          <Table>
            <thead>
              <tr>
                <Th>Canal</Th>
                <Th align="right">Pedidos</Th>
                <Th align="right">Valor</Th>
                <Th align="right">Ticket médio</Th>
              </tr>
            </thead>
            <tbody>
              {d.byChannel.map((c) => (
                <Tr key={c.channel}>
                  <Td>{CHANNEL_LABEL[c.channel as keyof typeof CHANNEL_LABEL] ?? c.channel}</Td>
                  <Td align="right">{c.count}</Td>
                  <Td align="right">{formatBRL(c.cents)}</Td>
                  <Td align="right">{formatBRL(Math.round(c.cents / c.count))}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Produtos mais vendidos" subtitle="Unidades líquidas de devoluções" />
          <CardBody>
            {d.topProducts.length ? <SimpleBars data={d.topProducts.map((p) => ({ sku: p.sku, unidades: p.qty }))} dataKey="unidades" nameKey="sku" label="Unidades vendidas" /> : <EmptyState title="Sem vendas no período" />}
          </CardBody>
          <Table>
            <thead>
              <tr>
                <Th>SKU</Th>
                <Th>Produto</Th>
                <Th align="right">Unidades</Th>
                <Th align="right">Valor</Th>
              </tr>
            </thead>
            <tbody>
              {d.topProducts.map((p) => (
                <Tr key={p.sku}>
                  <Td className="font-medium">{p.sku}</Td>
                  <Td>{p.name}</Td>
                  <Td align="right">{p.qty}</Td>
                  <Td align="right">{formatBRL(p.cents)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
