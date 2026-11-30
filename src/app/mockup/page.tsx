"use client";

import Link from "next/link";
import { useMemo, useRef } from "react";
import { ChevronRight, Clock3, HeartHandshake, Mail, MessagesSquare, ShoppingCart } from "lucide-react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Notice, Select, Stat, Table, Tabs, Td, Th, Tr, cx } from "@/components/ui";
import { AgingBars, SalesAndSupportChart, SimpleBars } from "@/components/charts";
import { CHANNELS, CHANNEL_LABEL, EMAIL_STATE_LABEL, PRIORITY_GROUP_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { addDays, dateKey, daysBetween, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { dashboard, inventory, periodFromPreset } from "@/mockup/selectors";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { can, customerName } from "@/mockup/logic";
import { openSyncIssues } from "@/mockup/extra-automacoes";
import { smartAlerts } from "@/mockup/extra-estoque-inteligente";
import { ValidationTab } from "./ValidationTab";
import { Count, useHeroEntrance } from "@/mockup/motion";
import { priceTag, useSkin } from "@/mockup/skin";

const PERIODS = [
  { key: "hoje", label: "Hoje", short: "Hoje" },
  { key: "7d", label: "Últimos 7 dias", short: "7 dias" },
  { key: "30d", label: "Últimos 30 dias", short: "30 dias" },
  { key: "90d", label: "Últimos 90 dias", short: "90 dias" },
];

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const ENTITY_LABEL: Record<string, string> = { ENVIO_EMAIL: "Envio de e-mail" };
/** Códigos internos da auditoria viram texto legível. */
const humanize = (e: string) => (/^[A-Z0-9_]+$/.test(e) ? ENTITY_LABEL[e] ?? e.charAt(0) + e.slice(1).toLowerCase().replace(/_/g, " ") : e);

export default function DashboardPage() {
  const { state } = useMock();
  const [tab, setTab] = useQueryParam("tab", "visao");
  const [periodKey, setPeriod] = useQueryParam("periodo", "30d");
  const [channel, setChannel] = useQueryParam("canal", "");
  const period = periodFromPreset(state, periodKey);
  const d = useMemo(() => dashboard(state, period, channel || null), [state, period.from, period.to, channel]); // eslint-disable-line react-hooks/exhaustive-deps
  const inv = inventory(state);
  const costs = can(state, "inventory:costs");
  const heroRef = useRef<HTMLElement>(null);
  const skin = useSkin();
  const unslop = skin === "unslop";
  const jett = skin === "jett";
  useHeroEntrance(heroRef);

  // "Para resolver": pessoas e produtos pelo nome, uma frase e a ação. Ordem: cliente esperando,
  // falta de estoque, dinheiro parado, risco com fornecedor, estoque baixo, tarefas.
  type Todo = { tone: "danger" | "warning" | "info"; kind: string; title: string; short: string; detail: string; action: string; href: string };
  const alerts = useMemo(() => {
    const out: Todo[] = [];
    const pname = (id: string) => state.products.find((p) => p.id === id)?.name ?? "Produto";
    for (const i of openSyncIssues(state))
      out.push({ tone: "danger", kind: "Loja virtual", title: `Loja virtual: ${i.title}`, short: "tente de novo nas automações", detail: i.detail, action: "Resolver", href: `${B}/agentes?tab=automacoes&a=SYNC_FALHA` });
    for (const c of state.conversations.filter((x) => x.status === "WAITING_HUMAN"))
      out.push({ tone: "info", kind: "Atendimento", title: `${c.customerId ? customerName(state, c.customerId) : "Cliente"} espera resposta`, short: c.subject, detail: c.handoffReason ?? c.subject, action: "Responder", href: `${B}/atendimento?c=${c.id}` });
    const gaps = (state.gaps ?? []).filter((g) => g.status === "ABERTA").length;
    if (gaps)
      out.push({ tone: "info", kind: "IA", title: plural(gaps, "pergunta ficou", "perguntas ficaram") + " sem resposta da IA", short: "cadastre a resposta na base", detail: "Perguntas de clientes que a IA não encontrou no cadastro.", action: "Cadastrar", href: `${B}/configuracoes?tab=conhecimento` });
    const smart = smartAlerts(state);
    for (const r of smart.check.slice(0, 3))
      out.push({ tone: "warning", kind: "Conferir saldo", title: `Confira ${r.product.name} na prateleira`, short: "o número pode estar errado", detail: r.confidenceWhy, action: "Contar", href: `${B}/inventario?tab=avisos&p=${r.product.id}` });
    for (const r of smart.out)
      out.push({ tone: "danger", kind: "Sem estoque", title: `${r.product.name} acabou`, short: r.perDay > 0 ? `cerca de ${formatBRL(r.lostPerDayCents)} por dia sem vender` : `mínimo de ${r.product.minQuantity} un.`, detail: r.why, action: "Repor", href: `${B}/inventario?tab=avisos&p=${r.product.id}` });
    for (const r of smart.now)
      out.push({ tone: "danger", kind: "Comprar agora", title: `${r.product.name} vai acabar`, short: r.rangeText && r.perDay > 0 ? `${r.rangeText}; compras levam ${r.leadDays} dias` : `restam ${r.product.quantity} un.`, detail: r.why, action: "Ver", href: `${B}/inventario?tab=avisos&p=${r.product.id}` });
    if (costs) {
      const lots = [...inv.lots].filter((l) => l.priorityGroup != null && l.priorityGroup <= 3).sort((a, b) => a.priorityGroup! - b.priorityGroup! || (b.capitalCents ?? 0) - (a.capitalCents ?? 0));
      for (const l of lots.slice(0, 4))
        out.push({ tone: "warning", kind: PRIORITY_GROUP_LABEL[l.priorityGroup!], title: pname(l.productId), short: l.priorityGroup === 1 ? `${formatBRL(l.capitalCents ?? 0)} pagos e parados há ${l.ageDays ?? "?"} dias` : PRIORITY_GROUP_LABEL[l.priorityGroup!].toLowerCase(), detail: l.priorityReason ?? "", action: "Ver lote", href: `${B}/inventario/sku/${l.productId}?lote=${l.lotId}` });
    }
    for (const r of smart.week)
      out.push({ tone: "warning", kind: "Comprar esta semana", title: `${r.product.name} está acabando`, short: r.rangeText ?? "está acabando", detail: r.why, action: "Ver", href: `${B}/inventario?tab=avisos&p=${r.product.id}` });
    if (smart.stuck.length)
      out.push({ tone: "warning", kind: "Empacados", title: plural(smart.stuck.length, "produto empacado", "produtos empacados"), short: costs ? `${formatBRL(smart.stuckCents)} parados no estoque` : "sem vender há tempo", detail: "Produtos sem vender no tempo combinado, com sugestão do que fazer.", action: "Ver", href: `${B}/inventario?tab=avisos&ver=empacados` });
    const overdueTasks = state.tasks.filter((t) => t.status === "ABERTA" && t.dueAt < inv.ref).length;
    if (overdueTasks) out.push({ tone: "warning", kind: "Pós-venda", title: plural(overdueTasks, "retorno a cliente atrasado", "retornos a clientes atrasados"), short: "tarefas de pós-venda", detail: "Contatos de acompanhamento que passaram do prazo.", action: "Ver tarefas", href: `${B}/crm?tab=tarefas` });
    return out;
  }, [inv, state, costs]);

  const pendingApprovals = state.approvals.filter((a) => a.state === "PENDENTE");

  const today = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const firstName = state.users.find((u) => u.id === state.currentUserId)?.name.split(" ")[0] ?? "";
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: state.org.timezone, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  // comparação com o mesmo intervalo imediatamente antes
  const span = daysBetween(period.from, period.to) + 1;
  const prevPeriod = { from: addDays(period.from, -span), to: addDays(period.from, -1) };
  const prev = useMemo(() => dashboard(state, prevPeriod, channel || null), [state, prevPeriod.from, prevPeriod.to, channel]); // eslint-disable-line react-hooks/exhaustive-deps
  const antes = periodKey === "hoje" ? "ontem" : `nos ${span} dias anteriores`;
  // o dia de hoje, contado do jeito que a dona da loja conta
  const tz = state.org.timezone;
  const todays = state.orders.filter((o) => o.status === "CONFIRMED" && o.confirmedAt && dateKey(new Date(o.confirmedAt), tz) === inv.ref);
  const todaysTotal = todays.reduce((a, o) => a + o.totalCents, 0);
  const todaysConvs = state.conversations.filter((c) => dateKey(new Date(c.createdAt), tz) === inv.ref).length;
  const hojeFrase =
    todays.length || todaysConvs
      ? `Hoje: ${plural(todays.length, "venda", "vendas")}${todays.length ? ` (${formatBRL(todaysTotal)})` : ""} e ${plural(todaysConvs, "conversa nova", "conversas novas")}.`
      : "Hoje ainda não entrou venda nem conversa.";
  /** Variação escrita por extenso: "R$ 9.424,70 a mais que nos 30 dias anteriores". */
  const compare = (now: number, before: number, fmt: (n: number) => string) => {
    if (!before && !now) return `nada ${antes} também`;
    if (!before) return `nada ${antes}`;
    const diff = now - before;
    if (Math.abs(diff) < 0.005 * Math.abs(before)) return `igual ${antes}`;
    return `${fmt(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"} que ${antes}`;
  };
  const brl = (n: number) => formatBRL(Math.round(n));
  // qualidade da IA: respostas avaliadas pela equipe no período (adequada × corrigida)
  const reviews = state.conversations.flatMap((c) => c.messages).filter((m) => m.author === "AI" && m.review && dateKey(new Date(m.at), tz) >= period.from && dateKey(new Date(m.at), tz) <= period.to);
  const reviewedOk = reviews.filter((m) => m.review!.status === "OK").length;
  const okPct = reviews.length ? Math.round((reviewedOk / reviews.length) * 100) : null;
  const top = d.topProducts.slice(0, 5);

  const periodLabel = PERIODS.find((p) => p.key === periodKey)?.label.toLowerCase() ?? "";
  const when = (iso: string) => {
    const k = dateKey(new Date(iso), tz);
    const hm = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    if (k === inv.ref) return `Hoje, ${hm}`;
    if (k === addDays(inv.ref, -1)) return `Ontem, ${hm}`;
    return `${k.slice(8, 10)}/${k.slice(5, 7)}, ${hm}`;
  };

  return (
    <div className="mx-auto max-w-[1280px]">
      {/* abertura do sistema, mais baixa: o dia de hoje à esquerda, o que fazer à direita */}
      <section ref={heroRef} aria-labelledby="hoje" className="mb-6 rounded-3xl bg-sidebar text-white">
        <div className="grid gap-6 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12">
          <div className="flex flex-col">
            {!jett && <p data-anim="hello" className="text-sm text-sidebar-text first-letter:uppercase">{unslop ? `${greeting}, ${firstName}` : today}</p>}
            <h1 data-anim="hello" id="hoje" className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px] first-letter:uppercase un:font-medium un:tracking-normal jt:mt-0">
              {unslop ? today : `${greeting}, ${firstName}.`}
            </h1>
            <p data-anim="hello" className="mt-2 text-[15px] leading-relaxed text-sidebar-text">
              {jett && <span className="first-letter:uppercase inline-block">{today}.</span>} {hojeFrase}
            </p>
            <div className="mt-5 flex flex-wrap gap-2 lg:mt-auto lg:pt-6 jt:grid jt:grid-cols-1 jt:sm:flex jt:lg:mt-6 jt:lg:pt-0 jt:[&>*]:justify-center">
              <ButtonLink href={`${B}/vendas/nova`} variant="primary" className="jt:bg-[var(--jett-sky)] jt:font-semibold jt:text-sidebar jt:hover:bg-[#4aaae4] jt:active:bg-[#2591d2]" icon={<ShoppingCart className="size-4" aria-hidden />}>
                Registrar venda
              </ButtonLink>
              <Link href={`${B}/atendimento?nova=1`} className="inline-flex h-10 items-center rounded-lg border border-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10 jt:border-white/30">
                Abrir atendimento
              </Link>
            </div>
          </div>
          <div>
            {jett ? (
              <h2 data-anim="hello" className="text-[15px] font-semibold text-white">
                Para hoje
              </h2>
            ) : (
              <p data-anim="hello" className="text-sm font-semibold text-white/70">Para hoje</p>
            )}
            {alerts.length === 0 && pendingApprovals.length === 0 ? (
              <p className="mt-2 text-[15px] text-sidebar-text">Tudo em dia.</p>
            ) : (
              <ul className="mt-1 divide-y divide-white/10">
                {pendingApprovals.length > 0 && (
                  <li data-anim="item">
                    <Link href={`${B}/configuracoes?tab=aprovacoes`} className="group flex items-center gap-3 py-2.5">
                      <span className="size-1.5 shrink-0 rounded-full bg-[#b9a6ff] un:bg-white/40 jt:bg-[var(--jett-sky-soft)]" aria-hidden />
                      <span className="min-w-0 flex-1 text-[15px] text-white/90 group-hover:text-white">{plural(pendingApprovals.length, "aprovação espera", "aprovações esperam")} sua decisão</span>
                      <ChevronRight className="size-4 shrink-0 text-white/30 transition-[color,transform] duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:text-white/80 motion-safe:group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                )}
                {alerts.slice(0, pendingApprovals.length ? 4 : 5).map((a, i) => (
                  <li key={i} data-anim="item">
                    <Link href={a.href} className="group flex items-center gap-3 py-2.5">
                      <span className={cx("size-1.5 shrink-0 rounded-full", a.tone === "danger" ? "bg-[#ff8a80]" : a.tone === "warning" ? "bg-[#f6c26b]" : "bg-[#b9a6ff] un:bg-white/40 jt:bg-[var(--jett-sky-soft)]")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="text-[15px] text-white/90 group-hover:text-white">{a.title}</span>
                        <span className="block text-[13px] text-white/45 sm:ml-2 sm:inline jt:text-white/65">{a.short}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-white/30 transition-[color,transform] duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:text-white/80 motion-safe:group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <Tabs
          className="min-w-0 flex-1"
          active={tab}
          onChange={setTab}
          items={[
            { key: "visao", label: "Visão geral" },
            { key: "relatorios", label: "Relatórios" },
          ]}
        />
        <div className="flex items-center gap-2 pb-1">
          <label htmlFor="f-periodo" className="sr-only">
            Período
          </label>
          <Select id="f-periodo" value={periodKey} onChange={(e) => setPeriod(e.target.value)} className="!h-9 !w-40">
            {PERIODS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </Select>
          <label htmlFor="f-canal" className="sr-only">
            Canal de venda
          </label>
          <Select id="f-canal" value={channel} onChange={(e) => setChannel(e.target.value)} className="!h-9 !w-48" title="O canal filtra só as vendas; estoque e atendimento ficam de fora.">
            <option value="">Todos os canais</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {tab === "visao" && (
        <>
          <section aria-labelledby="sec-vendas">
            <SectionHead id="sec-vendas" title="Vendas" aside={periodLabel} />
            <Figures
              items={[
                { label: "Faturamento", value: formatBRL(d.revenue), num: d.revenue, fmt: formatBRL, hint: compare(d.revenue, prev.revenue, brl), href: `${B}/vendas?status=CONFIRMED` },
                { label: "Vendas", value: String(d.ordersCount), num: d.ordersCount, hint: compare(d.ordersCount, prev.ordersCount, (n) => plural(n, "venda", "vendas")), href: `${B}/vendas?status=CONFIRMED` },
                { label: "Ticket médio", value: d.avgTicket != null ? formatBRL(d.avgTicket) : "—", num: d.avgTicket ?? undefined, fmt: formatBRL, hint: d.avgTicket != null ? compare(d.avgTicket, prev.avgTicket ?? 0, brl) : "sem vendas no período", href: `${B}?tab=relatorios` },
                { label: "Clientes ativos", value: String(d.activeCustomers), num: d.activeCustomers, hint: "compraram ou conversaram", href: `${B}/crm` },
              ]}
            />
            <div className="mt-6 grid gap-5 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Por dia" subtitle={unslop && d.series.length > 7 ? "Últimos 7 dias em destaque" : undefined} />
                <CardBody className="pt-0">{d.series.some((x) => x.vendas || x.atendimentos) ? <SalesAndSupportChart data={d.series} highlightLast={unslop ? 7 : undefined} /> : <EmptyState title="Sem vendas ou atendimentos no período" />}</CardBody>
              </Card>
              <Card>
                <CardHeader title="Mais vendidos" />
                {top.length ? (
                  <ol className="px-5 pb-4">
                    {top.map((p, i) => (
                      <li key={p.sku} className="flex items-baseline gap-3 border-t border-line-2 py-2.5 text-sm first:border-t-0 first:pt-0">
                        <span className="w-4 shrink-0 text-xs font-semibold text-ink-3 tabular">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-ink">{p.name}</span>
                          <span className="text-xs text-ink-3 tabular">{plural(p.qty, "unidade", "unidades")}</span>
                        </span>
                        <span className="shrink-0 text-right font-medium tabular">{formatBRL(p.cents)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <EmptyState title="Sem vendas no período" />
                )}
              </Card>
            </div>
          </section>

          <section aria-labelledby="sec-atend" className="mt-12">
            <SectionHead id="sec-atend" title="Atendimento" aside={<TextLink href={`${B}/atendimento`}>Abrir atendimento</TextLink>} />
            <Figures
              items={[
                { label: "Conversas", value: String(d.conversations), num: d.conversations, hint: periodLabel, href: `${B}/atendimento` },
                { label: "Esperando a equipe", value: String(d.waitingHuman), num: d.waitingHuman, hint: d.waitingHuman ? "responda estas primeiro" : "ninguém esperando", tone: d.waitingHuman ? "warning" : "neutral", href: `${B}/atendimento?tab=humano` },
                { label: "Resolvidas só pela IA", value: d.resolvedCount ? `${d.aiOnly} de ${d.resolvedCount}` : "—", hint: "o resto passou pela equipe", href: `${B}/atendimento?tab=resolvidos` },
                {
                  label: "Respostas da IA aprovadas",
                  value: okPct == null ? "—" : `${okPct}%`,
                  num: okPct ?? undefined,
                  fmt: (n: number) => `${n}%`,
                  hint: okPct == null ? "dados insuficientes: avalie respostas no Atendimento" : `${reviewedOk} de ${reviews.length} sem correção${reviews.length < 5 ? " · amostra pequena" : ""}`,
                  href: `${B}/atendimento`,
                },
              ]}
            />
          </section>

          {costs ? (
            <section aria-labelledby="sec-estoque" className="mt-12">
              <SectionHead id="sec-estoque" title="Estoque e fornecedores" aside={<TextLink href={`${B}/inventario?tab=visao`}>Ver estoque</TextLink>} />
              <Figures
                items={[
                  { label: "Mercadoria em estoque", value: formatBRL(inv.cards.capitalTotal), hint: inv.cards.unknownCostLots ? `fora ${inv.cards.unknownCostUnits} un. sem custo` : "pelo custo de compra", href: `${B}/inventario?tab=visao` },
                  { label: "Parada", value: formatBRL(inv.cards.stagnantCapital), hint: inv.cards.paidStagnantCapital ? `${formatBRL(inv.cards.paidStagnantCapital)} já pagos` : plural(inv.cards.stagnantLots, "lote sem giro", "lotes sem giro"), tone: inv.cards.stagnantCapital ? "warning" : "neutral", href: `${B}/inventario?tab=parado` },
                  { label: "A pagar a fornecedores", value: formatBRL(inv.cards.dueOpen), hint: "parcelas a vencer", href: `${B}/inventario?tab=prazos` },
                  { label: "Parcelas vencidas", value: formatBRL(inv.cards.overdueOpen), hint: inv.cards.overdueOpen ? "pague ou renegocie" : "nada vencido", tone: inv.cards.overdueOpen ? "danger" : "neutral", href: `${B}/inventario?tab=prazos` },
                ]}
              />
              <Card className="mt-6">
                <CardHeader title="Há quanto tempo está parado" actions={inv.aging[4].units > 0 ? <span className="text-xs text-ink-3">mais {inv.aging[4].units} un. antigas sem data de entrada</span> : undefined} />
                <CardBody className="pt-0">
                  <AgingBars data={inv.aging.slice(0, 4)} height={220} />
                </CardBody>
              </Card>
            </section>
          ) : (
            <Notice className="mt-10" tone="info" title="Os valores de estoque ficam com a gestão">
              Custos, pagamentos e mercadoria parada aparecem só para gestores e administradores.
            </Notice>
          )}

          <section aria-labelledby="sec-ativ" className="mt-12">
            <SectionHead id="sec-ativ" title="Últimas movimentações" aside={<TextLink href={`${B}?tab=relatorios#atividades`}>Ver tudo</TextLink>} />
            <Card>
              <ul className="divide-y divide-line-2">
                {state.audit.slice(0, 7).map((a) => (
                  <li key={a.id} className="grid gap-x-6 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
                    <span className="text-xs text-ink-3 tabular sm:pt-0.5">{when(a.at)}</span>
                    <span className="min-w-0">
                      <span className="text-ink">
                        <span className="font-semibold">{a.actorType === "AI" ? "Assistente" : a.actor}</span> · {humanize(a.entity)}
                      </span>
                      {a.detail && <span className="block truncate text-[13px] text-ink-3">{a.detail}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </>
      )}

      {tab === "relatorios" && (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader title="Vendas por canal" subtitle="Valor líquido de vendas confirmadas no período" />
              <CardBody>{d.byChannel.length ? <SimpleBars data={d.byChannel.map((c) => ({ canal: CHANNEL_LABEL[c.channel as keyof typeof CHANNEL_LABEL] ?? c.channel, valor: c.cents / 100 }))} dataKey="valor" nameKey="canal" label="Valor por canal" money horizontal /> : <EmptyState title="Sem vendas no período" />}</CardBody>
            </Card>
            <Card>
              <CardHeader title="Produtos mais vendidos" subtitle="Unidades líquidas no período" />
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
                  {!d.topProducts.length && (
                    <tr>
                      <Td colSpan={4}>
                        <EmptyState title="Sem vendas no período" />
                      </Td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </Card>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Conversas resolvidas" value={d.resolvedCount} hint={`${d.aiOnly} só pela IA`} icon={<MessagesSquare className="size-4" />} />
            <Stat label="Fila humana (agora)" value={d.waitingHuman} icon={<HeartHandshake className="size-4" />} />
            <Stat label="Tempo de atendimento" value="N/D" hint="sem medição de tempo registrada na demonstração" icon={<Clock3 className="size-4" />} />
            <Stat label="E-mails por estado" value={Object.values(d.emailsByState).reduce((a, b) => a + b, 0)} hint={Object.entries(d.emailsByState).map(([k, v]) => `${EMAIL_STATE_LABEL[k]}: ${v}`).join(" · ")} icon={<Mail className="size-4" />} />
          </div>
          {costs && (
            <Card className="mt-5">
              <CardHeader title="Fila de prioridades do inventário" subtitle="Motivos exibidos em texto; critérios configuráveis em Configurações → Inventário" actions={<ButtonLink size="sm" href={`${B}/inventario?tab=parado`}>Abrir</ButtonLink>} />
              <Table>
                <thead>
                  <tr>
                    <Th>Prioridade</Th>
                    <Th>SKU / lote</Th>
                    <Th>Motivo</Th>
                    <Th align="right">Capital a custo</Th>
                  </tr>
                </thead>
                <tbody>
                  {inv.lots
                    .filter((l) => l.priorityGroup != null)
                    .sort((a, b) => a.priorityGroup! - b.priorityGroup!)
                    .map((l) => (
                      <Tr key={l.lotId}>
                        <Td>
                          <Badge tone={l.priorityGroup! <= 3 ? "danger" : "warning"}>{PRIORITY_GROUP_LABEL[l.priorityGroup!]}</Badge>
                        </Td>
                        <Td>
                          <Link className="font-medium text-brand-700 hover:underline" href={`${B}/inventario/sku/${l.productId}?lote=${l.lotId}`}>
                            {l.sku}
                          </Link>
                          <span className="block text-xs text-ink-3">{l.warehouseName}</span>
                        </Td>
                        <Td className="text-ink-2">{l.priorityReason}</Td>
                        <Td align="right">{formatBRL(l.capitalCents)}</Td>
                      </Tr>
                    ))}
                </tbody>
              </Table>
            </Card>
          )}
          <Card className="mt-5" id="atividades">
            <CardHeader title="Relatório de atividades" subtitle="Data, autor, entidade e ação (últimos 50 registros)" />
            <Table>
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th>Autor</Th>
                  <Th>Entidade</Th>
                  <Th>Ação</Th>
                  <Th>Detalhe</Th>
                </tr>
              </thead>
              <tbody>
                {state.audit.slice(0, 50).map((a) => (
                  <Tr key={a.id}>
                    <Td className="whitespace-nowrap text-ink-3">{formatDateTime(a.at)}</Td>
                    <Td className="whitespace-nowrap">{a.actor}</Td>
                    <Td className="whitespace-nowrap">{a.entity}</Td>
                    <Td className="whitespace-nowrap font-mono text-xs">{a.action}</Td>
                    <Td className="text-ink-2">{a.detail}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}

      {tab === "validacao" && <ValidationTab />}
    </div>
  );
}

function SectionHead({ id, title, aside }: { id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-[17px] font-bold text-ink">
        {title}
      </h2>
      {aside && <div className="text-sm text-ink-3">{aside}</div>}
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="font-semibold text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

/** Números soltos no fundo, sem caixa: rótulo, valor e uma frase. */
type FigureItem = {
  label: string;
  value: string;
  /** quando há número, o valor conta até o novo ao trocar período ou canal */
  num?: number;
  fmt?: (n: number) => string;
  hint?: string;
  href?: string;
  tone?: "neutral" | "warning" | "danger";
};
function Figures({ items }: { items: FigureItem[] }) {
  const unslop = useSkin() === "unslop";
  const show = (text: string) => (unslop ? priceTag(text) : text);
  const tone = { neutral: "text-ink", warning: "text-warn", danger: "text-bad" };
  return (
    <div className={cx("grid gap-x-8 gap-y-6", items.length === 3 ? "grid-cols-1 sm:grid-cols-3 jt:max-sm:grid-cols-2" : "grid-cols-2 lg:grid-cols-4")}>
      {items.map((it) => {
        const body = (
          <>
            <p className="text-[13px] font-medium text-ink-3">{it.label}</p>
            <p className={cx("mt-1 text-[26px] font-bold leading-tight tracking-tight tabular decoration-line underline-offset-4 un:text-[28px] un:font-medium un:tracking-normal", it.href && "group-hover:underline", tone[it.tone ?? "neutral"])}>{it.num != null ? <Count value={it.num} fmt={it.fmt ?? String} render={show} /> : show(it.value)}</p>
            {it.hint && <p className="mt-0.5 text-[13px] leading-snug text-ink-3">{it.hint}</p>}
          </>
        );
        return it.href ? (
          <Link key={it.label} href={it.href} className="group block min-w-0 rounded-lg">
            {body}
          </Link>
        ) : (
          <div key={it.label} className="min-w-0">
            {body}
          </div>
        );
      })}
    </div>
  );
}
