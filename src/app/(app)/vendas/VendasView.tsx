"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRightLeft, FileText, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, PageHeader, Pagination, Select, Stat, Table, Tabs, Td, Th, Tr } from "@/components/ui";
import { SimpleBars } from "@/components/charts";
import { CHANNELS, CHANNEL_LABEL, FULFILLMENT, FULFILLMENT_LABEL, OPPORTUNITY_STAGES, OPPORTUNITY_STAGE_LABEL, QUOTE_STATE_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { FulfillmentBadge, OrderStatusBadge, useUrlParams } from "./_components/shared";

type Any = any;

export function VendasView({ tab, counts, data }: { tab: string; counts: { orders: number; quotes: number; opportunities: number }; data: Any }) {
  const url = useUrlParams();
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Gestão de vendas"
        subtitle="Pedidos da loja, do site, do WhatsApp e do B2B no mesmo lugar, com orçamentos e negociações em andamento."
        actions={
          <ButtonLink href="/vendas/nova" variant="primary" icon={<ShoppingCart className="size-4" />}>
            Nova venda
          </ButtonLink>
        }
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={(k) => url.set({ tab: k === "pedidos" ? null : k, q: null, status: null, canal: null, entrega: null, periodo: null })}
        items={[
          { key: "pedidos", label: "Pedidos", count: counts.orders },
          { key: "orcamentos", label: "Orçamentos", count: counts.quotes },
          { key: "pipeline", label: "Pipeline", count: counts.opportunities },
          { key: "desempenho", label: "Desempenho" },
        ]}
      />
      {tab === "pedidos" && data.orders && <OrdersTab orders={data.orders} />}
      {tab === "orcamentos" && data.quotes && <QuotesTab quotes={data.quotes} options={data.options} />}
      {tab === "pipeline" && data.opportunities && <PipelineTab opportunities={data.opportunities} options={data.options} />}
      {tab === "desempenho" && data.kpis && <PerformanceTab d={data.kpis} periodKey={data.periodKey} />}
    </div>
  );
}

function OrdersTab({ orders }: { orders: Any }) {
  const url = useUrlParams();
  const [q, setQ] = useState(url.get("q"));
  useEffect(() => {
    const t = setTimeout(() => q !== url.get("q") && url.set({ q }), 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <CardBody className="grid gap-3 border-b border-line-2 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Buscar" htmlFor="v-busca">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input id="v-busca" className="pl-9" placeholder="Nº do pedido ou cliente" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Field>
        <Field label="Status" htmlFor="v-status">
          <Select id="v-status" value={url.get("status")} onChange={(e) => url.set({ status: e.target.value })}>
            <option value="">Todos</option>
            <option value="DRAFT">Rascunho</option>
            <option value="CONFIRMED">Confirmada</option>
            <option value="CANCELLED">Cancelada</option>
          </Select>
        </Field>
        <Field label="Canal" htmlFor="v-canal">
          <Select id="v-canal" value={url.get("canal")} onChange={(e) => url.set({ canal: e.target.value })}>
            <option value="">Todos</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Período" htmlFor="v-periodo">
          <Select id="v-periodo" value={url.get("periodo")} onChange={(e) => url.set({ periodo: e.target.value })}>
            <option value="">Todo o histórico</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
            <option value="90d">Últimos 90 dias</option>
          </Select>
        </Field>
        <Field label="Entrega" htmlFor="v-entrega">
          <Select id="v-entrega" value={url.get("entrega")} onChange={(e) => url.set({ entrega: e.target.value })}>
            <option value="">Todas</option>
            {FULFILLMENT.map((f) => (
              <option key={f} value={f}>
                {FULFILLMENT_LABEL[f]}
              </option>
            ))}
          </Select>
        </Field>
      </CardBody>
      <p className="px-5 py-3 text-[13px] text-ink-3">
        {orders.total === 1 ? "1 pedido" : `${orders.total} pedidos`}, somando <strong className="text-ink">{formatBRL(orders.confirmedNetCents ?? 0)}</strong> em vendas confirmadas
      </p>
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
          {orders.items.map((o: Any) => (
            <Tr key={o.id}>
              <Td>
                <Link href={`/vendas/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                  #{o.number}
                </Link>
              </Td>
              <Td className="whitespace-nowrap text-ink-3">{formatDateTime(o.confirmedAt ?? o.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                {o.customer ? (
                  <Link href={`/crm/clientes/${o.customer.id}`} className="hover:underline">
                    {o.customer.name}
                  </Link>
                ) : (
                  <span className="text-ink-3">Venda anônima</span>
                )}
              </Td>
              <Td className="whitespace-nowrap">{CHANNEL_LABEL[o.channel as keyof typeof CHANNEL_LABEL] ?? o.channel}</Td>
              <Td align="right">{o.units}</Td>
              <Td align="right" className="font-medium">
                {formatBRL(o.totalCents)}
              </Td>
              <Td>
                <OrderStatusBadge status={o.status} />
              </Td>
              <Td>{o.status === "CONFIRMED" ? <FulfillmentBadge status={o.fulfillmentStatus} /> : <span className="text-ink-3">—</span>}</Td>
              <Td align="right" className="whitespace-nowrap">
                {o.status !== "CONFIRMED" ? (
                  <span className="text-ink-3">—</span>
                ) : o.receiptTracking === "UNKNOWN" ? (
                  <Badge withIcon={false}>Desconhecido</Badge>
                ) : (
                  <span className={o.receivedCents >= o.netCents ? "text-ok" : "text-warn"} title={o.returnedCents ? `Total depois das devoluções: ${formatBRL(o.netCents)}` : undefined}>
                    {o.receivedCents >= o.netCents ? "pago" : `falta ${formatBRL(o.netCents - o.receivedCents)}`}
                  </span>
                )}
              </Td>
            </Tr>
          ))}
          {!orders.items.length && (
            <tr>
              <Td colSpan={9}>
                <EmptyState icon={<ShoppingCart className="size-5" />} title="Nenhum pedido encontrado" description="Ajuste os filtros ou registre uma nova venda." action={<ButtonLink href="/vendas/nova" variant="primary">Nova venda</ButtonLink>} />
              </Td>
            </tr>
          )}
        </tbody>
      </Table>
      <Pagination page={orders.page} pageSize={orders.pageSize} total={orders.total} onPage={(p) => url.set({ pagina: p })} />
    </Card>
  );
}

function QuotesTab({ quotes, options }: { quotes: Any[]; options: Any }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [validDays, setValidDays] = useState("10");
  const [lines, setLines] = useState<{ productId: string; quantity: string }[]>([{ productId: "", quantity: "1" }]);
  const products: Any[] = options.products;
  const preview = lines.reduce((a, l) => {
    const p = products.find((x) => x.id === l.productId);
    return a + (p ? p.priceCents * (Number(l.quantity) || 0) : 0);
  }, 0);
  const save = async () => {
    const r = await run(
      () => api<{ number: number }>("/api/quotes", { body: { customerId, validDays: Math.max(1, Math.floor(Number(validDays) || 1)), items: lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, quantity: Math.floor(Number(l.quantity)) })) } }),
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
            {quotes.map((q) => (
              <Tr key={q.id}>
                <Td className="font-semibold">#{q.number}</Td>
                <Td>
                  <Link href={`/crm/clientes/${q.customer.id}`} className="hover:underline">
                    {q.customer.name}
                  </Link>
                </Td>
                <Td className="text-ink-2">{q.items.map((i: Any) => `${i.quantity}× ${i.sku}`).join(", ")}</Td>
                <Td align="right">{formatBRL(q.totalCents)}</Td>
                <Td className="whitespace-nowrap">{formatDate(q.expirationDate)}</Td>
                <Td>{q.expired && q.state !== "RECUSADO" ? <Badge tone="warning">Expirado</Badge> : <Badge tone={q.state === "CONVERTIDO" ? "success" : q.state === "RECUSADO" ? "danger" : "info"} withIcon={q.state === "CONVERTIDO"}>{QUOTE_STATE_LABEL[q.state] ?? q.state}</Badge>}</Td>
                <Td align="right">
                  <div className="flex justify-end gap-1.5">
                    {q.order ? (
                      <ButtonLink size="sm" href={`/vendas/${q.order.id}`}>
                        Pedido #{q.order.number}
                      </ButtonLink>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="subtle"
                          disabled={q.expired || q.state === "RECUSADO" || pending}
                          icon={<ArrowRightLeft className="size-4" />}
                          onClick={async () => {
                            const r = await run(() => api<{ orderId: string; number: number }>(`/api/quotes/${q.id}/convert`, { body: {} }), (o) => `Pedido #${o.number} criado em rascunho (sem baixa de estoque).`);
                            if (r) router.push(`/vendas/${r.orderId}`);
                          }}
                        >
                          Converter em pedido
                        </Button>
                        {q.state !== "RECUSADO" && (
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => api(`/api/quotes/${q.id}/state`, { body: { state: "RECUSADO" } }), "Orçamento marcado como recusado.")}>
                            Recusado
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </Td>
              </Tr>
            ))}
            {!quotes.length && (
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
            <Button onClick={save} disabled={!customerId} loading={pending}>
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
                {options.customers.map((c: Any) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Validade (dias)" htmlFor="q-val">
              <Input id="q-val" type="number" min={1} max={180} value={validDays} onChange={(e) => setValidDays(e.target.value)} />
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
          <p className="text-xs text-ink-3">Preços do catálogo; o total final é recalculado no servidor.</p>
        </div>
      </Modal>
    </>
  );
}

function PipelineTab({ opportunities, options }: { opportunities: Any[]; options: Any }) {
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customerId: "", title: "", value: "" });
  const save = async () => {
    const cents = parseBRL(form.value || "0");
    if (cents == null) return run(async () => Promise.reject(new Error("Valor estimado inválido.")));
    const r = await run(() => api("/api/opportunities", { body: { customerId: form.customerId, title: form.title, estimatedValueCents: cents } }), "Oportunidade criada.");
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
          const items = opportunities.filter((o) => o.stage === stage);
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
                {items.map((o) => (
                  <div key={o.id} className="rounded-lg border border-line bg-surface p-3 shadow-[var(--shadow-card)]">
                    <p className="text-sm font-medium text-ink">{o.title}</p>
                    <Link href={`/crm/clientes/${o.customer.id}`} className="text-xs text-brand-700 hover:underline">
                      {o.customer.name}
                    </Link>
                    <p className="mt-1 text-sm tabular">{formatBRL(o.estimatedValueCents)}</p>
                    {o.order && (
                      <Link href={`/vendas/${o.order.id}`} className="mt-1 block text-xs text-ink-3 hover:underline">
                        Pedido #{o.order.number} · {o.order.status === "CONFIRMED" ? "confirmado" : o.order.status === "DRAFT" ? "rascunho" : "cancelado"}
                      </Link>
                    )}
                    <label className="sr-only" htmlFor={`st-${o.id}`}>
                      Mover estágio
                    </label>
                    <Select id={`st-${o.id}`} className="mt-2 h-8 text-xs" value={o.stage} disabled={pending} onChange={(e) => run(() => api(`/api/opportunities/${o.id}`, { body: { stage: e.target.value } }), `Oportunidade movida para “${OPPORTUNITY_STAGE_LABEL[e.target.value]}”.`)}>
                      {OPPORTUNITY_STAGES.map((s) => (
                        <option key={s} value={s}>
                          Mover para: {OPPORTUNITY_STAGE_LABEL[s]}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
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
            <Button onClick={save} loading={pending}>
              Criar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Cliente" htmlFor="op-c" required>
            <Select id="op-c" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value })}>
              <option value="">Selecione…</option>
              {options.customers.map((c: Any) => (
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

function PerformanceTab({ d, periodKey }: { d: Any; periodKey: string }) {
  const url = useUrlParams();
  return (
    <>
      <div className="mb-4 w-48">
        <Field label="Período" htmlFor="perf-p">
          <Select id="perf-p" value={periodKey} onChange={(e) => url.set({ periodo: e.target.value })}>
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
          <CardBody>{d.byChannel.length ? <SimpleBars data={d.byChannel.map((c: Any) => ({ canal: CHANNEL_LABEL[c.channel as keyof typeof CHANNEL_LABEL] ?? c.channel, valor: c.cents / 100 }))} dataKey="valor" nameKey="canal" label="Valor por canal" money horizontal /> : <EmptyState title="Sem vendas no período" />}</CardBody>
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
              {d.byChannel.map((c: Any) => (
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
          <CardBody>{d.topProducts.length ? <SimpleBars data={d.topProducts.map((p: Any) => ({ sku: p.sku, unidades: p.qty }))} dataKey="unidades" nameKey="sku" label="Unidades vendidas" /> : <EmptyState title="Sem vendas no período" />}</CardBody>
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
              {d.topProducts.map((p: Any) => (
                <Tr key={p.productId}>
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
