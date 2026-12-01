"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { describeAction, describeEntity, describeMetadata } from "@/lib/audit-labels";
import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { ChevronRight, Clock3, FlaskConical, HeartHandshake, Mail, MessagesSquare, Plus, ShoppingCart } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Notice, Select, Stat, Table, Tabs, Td, Th, Tr, cx } from "@/components/ui";
import { AgingBars, SalesAndSupportChart, SimpleBars } from "@/components/charts";
import { Count, useHeroEntrance } from "@/components/motion";
import type { TodayItem } from "@/server/services/dashboard";
import { CHANNELS, CHANNEL_LABEL, EMAIL_STATE_LABEL, PRIORITY_GROUP_LABEL } from "@/lib/constants";
import { formatBRL, formatPct } from "@/lib/money";
import { addDays, dateKey, formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";

type Any = any; // dados serializados do servidor

const PERIODS = [
  { key: "hoje", label: "Hoje" },
  { key: "7d", label: "Últimos 7 dias" },
  { key: "30d", label: "Últimos 30 dias" },
  { key: "90d", label: "Últimos 90 dias" },
];

export function DashboardView(p: {
  tab: string;
  periodKey: string;
  channel: string;
  kpis: Any;
  /** mesmos números no intervalo imediatamente anterior, para comparar */
  prev: { revenue: number; ordersCount: number; avgTicket: number | null };
  today: { ordersToday: number; centsToday: number; convsToday: number; items: TodayItem[] };
  inv: Any;
  pendingApprovals: number;
  activity: Any[];
  validation: Any;
  priority: Any[];
  canCosts: boolean;
  canPilot: boolean;
  dataMode: string;
  tz: string;
  refDate: string;
  greeting: string;
  firstName: string;
  todayLabel: string;
  /** respostas da IA avaliadas pela equipe no período */
  aiReviews: { reviewed: number; ok: number };
}) {
  const router = useNavRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v);
    else n.delete(k);
    router.push(`${pathname}?${n.toString()}`, { scroll: false });
  };
  const d = p.kpis;
  const inv = p.inv;
  const heroRef = useRef<HTMLElement>(null);
  useHeroEntrance(heroRef, "jett-hero");

  const t = p.today;
  const hojeFrase =
    t.ordersToday || t.convsToday
      ? `Hoje: ${plural(t.ordersToday, "venda", "vendas")}${t.ordersToday ? ` (${formatBRL(t.centsToday)})` : ""} e ${plural(t.convsToday, "conversa nova", "conversas novas")}.`
      : "Hoje ainda não entrou venda nem conversa.";
  const span = PERIOD_DAYS[p.periodKey] ?? 30;
  const antes = p.periodKey === "hoje" ? "ontem" : `nos ${span} dias anteriores`;
  /** Variação escrita por extenso: "R$ 9.424,70 a mais que nos 30 dias anteriores". */
  const compare = (now: number, before: number, fmt: (n: number) => string) => {
    if (!before && !now) return `nada ${antes} também`;
    if (!before) return `nada ${antes}`;
    const diff = now - before;
    if (Math.abs(diff) < 0.005 * Math.abs(before)) return `igual ${antes}`;
    return `${fmt(Math.abs(diff))} a ${diff > 0 ? "mais" : "menos"} que ${antes}`;
  };
  const brl = (n: number) => formatBRL(Math.round(n));
  const okPct = p.aiReviews.reviewed ? Math.round((p.aiReviews.ok / p.aiReviews.reviewed) * 100) : null;
  const top = (d.topProducts as Any[]).slice(0, 5);
  const periodLabel = PERIODS.find((x) => x.key === p.periodKey)?.label.toLowerCase() ?? "";
  const when = (iso: string) => {
    const k = dateKey(new Date(iso), p.tz);
    const hm = new Intl.DateTimeFormat("pt-BR", { timeZone: p.tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    if (k === p.refDate) return `Hoje, ${hm}`;
    if (k === addDays(p.refDate, -1)) return `Ontem, ${hm}`;
    return `${k.slice(8, 10)}/${k.slice(5, 7)}, ${hm}`;
  };
  const tabs = [
    { key: "visao", label: "Visão geral" },
    { key: "relatorios", label: "Relatórios" },
    ...(p.canPilot ? [{ key: "validacao", label: "Validação do MVP" }] : []),
  ];

  return (
    <div className="mx-auto max-w-[1280px]">
      {/* abertura: o dia de hoje à esquerda, o que fazer à direita */}
      <section ref={heroRef} aria-labelledby="hoje" className="mb-6 rounded-3xl bg-sidebar text-white">
        <div className="grid gap-6 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12">
          <div className="flex flex-col">
            <h1 data-anim="hello" id="hoje" className="text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
              {p.greeting}, {p.firstName}.
            </h1>
            <p data-anim="hello" className="mt-2 text-[15px] leading-relaxed text-sidebar-text">
              <span className="inline-block first-letter:uppercase">{p.todayLabel}.</span> {hojeFrase}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap lg:mt-6 [&>*]:justify-center">
              <ButtonLink href="/vendas/nova" variant="primary" className="!bg-white font-semibold !text-[#1b78b5] hover:!bg-[#eaf4fb] active:!bg-[#d9ecf8]" icon={<ShoppingCart className="size-4" aria-hidden />}>
                Registrar venda
              </ButtonLink>
              <Link href="/atendimento?nova=1" className="inline-flex h-10 items-center rounded-lg border border-white/30 px-4 text-sm font-medium text-white transition-colors hover:bg-white/10">
                Abrir atendimento
              </Link>
            </div>
          </div>
          <div>
            <h2 data-anim="hello" className="text-[15px] font-semibold text-white">
              Para hoje
            </h2>
            {t.items.length === 0 && p.pendingApprovals === 0 ? (
              <p className="mt-2 text-[15px] text-sidebar-text">Tudo em dia.</p>
            ) : (
              <ul className="mt-1 divide-y divide-white/10">
                {p.pendingApprovals > 0 && (
                  <li data-anim="item">
                    <Link href="/configuracoes?tab=aprovacoes" className="group flex items-center gap-3 py-2.5">
                      <span className="size-1.5 shrink-0 rounded-full bg-[var(--jett-sky-soft)]" aria-hidden />
                      <span className="min-w-0 flex-1 text-[15px] text-white/90 group-hover:text-white">{plural(p.pendingApprovals, "aprovação espera", "aprovações esperam")} sua decisão</span>
                      <ChevronRight className="size-4 shrink-0 text-white/30 transition-[color,transform] duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:text-white/80 motion-safe:group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </li>
                )}
                {t.items.slice(0, p.pendingApprovals ? 4 : 5).map((a, i) => (
                  <li key={i} data-anim="item">
                    <Link href={a.href} className="group flex items-center gap-3 py-2.5">
                      <span className={cx("size-1.5 shrink-0 rounded-full", a.tone === "danger" ? "bg-[#ff8a80]" : a.tone === "warning" ? "bg-[#f6c26b]" : "bg-[var(--jett-sky-soft)]")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="text-[15px] text-white/90 group-hover:text-white">{a.title}</span>
                        {a.short && <span className="block text-[13px] text-white/65 sm:ml-2 sm:inline">{a.short}</span>}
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
        <Tabs className="min-w-0 flex-1" active={p.tab} onChange={(k) => setParam("tab", k === "visao" ? "" : k)} items={tabs} />
        {p.tab !== "validacao" && (
          <div className="flex items-center gap-2 pb-1">
            <label htmlFor="f-periodo" className="sr-only">
              Período
            </label>
            <Select id="f-periodo" value={p.periodKey} onChange={(e) => setParam("periodo", e.target.value === "30d" ? "" : e.target.value)} className="!h-9 !w-40">
              {PERIODS.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </Select>
            <label htmlFor="f-canal" className="sr-only">
              Canal de venda
            </label>
            <Select id="f-canal" value={p.channel} onChange={(e) => setParam("canal", e.target.value)} className="!h-9 !w-48" title="O canal filtra só as vendas; estoque e atendimento ficam de fora.">
              <option value="">Todos os canais</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {p.tab === "visao" && (
        <>
          <section aria-labelledby="sec-vendas">
            <SectionHead id="sec-vendas" title="Vendas" aside={periodLabel} />
            <Figures
              items={[
                { label: "Faturamento", value: formatBRL(d.revenue), num: d.revenue, fmt: formatBRL, hint: compare(d.revenue, p.prev.revenue, brl), href: "/vendas?status=CONFIRMED" },
                { label: "Vendas", value: String(d.ordersCount), num: d.ordersCount, hint: compare(d.ordersCount, p.prev.ordersCount, (n) => plural(n, "venda", "vendas")), href: "/vendas?status=CONFIRMED" },
                { label: "Ticket médio", value: d.avgTicket != null ? formatBRL(d.avgTicket) : "—", num: d.avgTicket ?? undefined, fmt: formatBRL, hint: d.avgTicket != null ? compare(d.avgTicket, p.prev.avgTicket ?? 0, brl) : "sem vendas no período", href: "/?tab=relatorios" },
                { label: "Clientes ativos", value: String(d.activeCustomers), num: d.activeCustomers, hint: "compraram ou conversaram", href: "/crm" },
              ]}
            />
            <div className="mt-6 grid gap-5 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Por dia" />
                <CardBody className="pt-0">{d.series.some((x: Any) => x.vendas || x.atendimentos) ? <SalesAndSupportChart data={d.series} /> : <EmptyState title="Sem vendas ou atendimentos no período" />}</CardBody>
              </Card>
              <Card>
                <CardHeader title="Mais vendidos" />
                {top.length ? (
                  <ol className="px-5 pb-4">
                    {top.map((x, i) => (
                      <li key={x.productId} className="flex items-baseline gap-3 border-t border-line-2 py-2.5 text-sm first:border-t-0 first:pt-0">
                        <span className="w-4 shrink-0 text-xs font-semibold text-ink-3 tabular">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-ink">{x.name}</span>
                          <span className="text-xs text-ink-3 tabular">{plural(x.qty, "unidade", "unidades")}</span>
                        </span>
                        <span className="shrink-0 text-right font-medium tabular">{formatBRL(x.cents)}</span>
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
            <SectionHead id="sec-atend" title="Atendimento" aside={<TextLink href="/atendimento">Abrir atendimento</TextLink>} />
            <Figures
              items={[
                { label: "Conversas", value: String(d.conversations), num: d.conversations, hint: periodLabel, href: "/atendimento" },
                { label: "Esperando a equipe", value: String(d.waitingHuman), num: d.waitingHuman, hint: d.waitingHuman ? "responda estas primeiro" : "ninguém esperando", tone: d.waitingHuman ? "warning" : "neutral", href: "/atendimento?tab=humano" },
                { label: "Resolvidas só pela IA", value: d.resolvedCount ? `${d.aiOnly} de ${d.resolvedCount}` : "—", hint: "o resto passou pela equipe", href: "/atendimento?tab=resolvidos" },
                {
                  label: "Respostas da IA aprovadas",
                  value: okPct == null ? "—" : `${okPct}%`,
                  num: okPct ?? undefined,
                  fmt: (n: number) => `${n}%`,
                  hint: okPct == null ? "dados insuficientes: avalie respostas no Atendimento" : `${p.aiReviews.ok} de ${p.aiReviews.reviewed} sem correção${p.aiReviews.reviewed < 5 ? " · amostra pequena" : ""}`,
                  href: "/atendimento",
                },
              ]}
            />
          </section>

          {inv ? (
            <section aria-labelledby="sec-estoque" className="mt-12">
              <SectionHead id="sec-estoque" title="Estoque e fornecedores" aside={<TextLink href="/inventario?tab=visao">Ver estoque</TextLink>} />
              <Figures
                items={[
                  { label: "Mercadoria em estoque", value: formatBRL(inv.cards.capitalTotal), hint: inv.cards.unknownCostLots ? `fora ${inv.cards.unknownCostUnits} un. sem custo` : "pelo custo de compra", href: "/inventario?tab=visao" },
                  { label: "Parada", value: formatBRL(inv.cards.stagnantCapital), hint: inv.cards.paidStagnantCapital ? `${formatBRL(inv.cards.paidStagnantCapital)} já pagos` : plural(inv.cards.stagnantLots, "lote sem giro", "lotes sem giro"), tone: inv.cards.stagnantCapital ? "warning" : "neutral", href: "/inventario?tab=parado" },
                  { label: "A pagar a fornecedores", value: formatBRL(inv.cards.dueOpen), hint: "parcelas a vencer", href: "/inventario?tab=prazos" },
                  { label: "Parcelas vencidas", value: formatBRL(inv.cards.overdueOpen), hint: inv.cards.overdueOpen ? "pague ou renegocie" : "nada vencido", tone: inv.cards.overdueOpen ? "danger" : "neutral", href: "/inventario?tab=prazos" },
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
            <SectionHead id="sec-ativ" title="Últimas movimentações" aside={<TextLink href="/?tab=relatorios#atividades">Ver tudo</TextLink>} />
            <Card>
              {p.activity.length ? (
                <ul className="divide-y divide-line-2">
                  {p.activity.slice(0, 7).map((a) => (
                    <li key={a.id} className="grid gap-x-6 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
                      <span className="text-xs text-ink-3 tabular sm:pt-0.5">{when(a.createdAt)}</span>
                      <span className="min-w-0">
                        <span className="text-ink">
                          <span className="font-semibold">{a.actorType === "AI" ? "Assistente" : a.actorName}</span> · {describeAction(a.action)}
                        </span>
                        <span className="block truncate text-[13px] text-ink-3">
                          {describeEntity(a.entityType)}
                          {describeMetadata(a.metadata) && ` · ${describeMetadata(a.metadata)}`}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Nada registrado ainda" description="As ações da equipe e da IA aparecem aqui assim que acontecem." />
              )}
            </Card>
          </section>
        </>
      )}

      {p.tab === "relatorios" && (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader title="Vendas por canal" subtitle="Valor líquido de vendas confirmadas no período" />
              <CardBody>{d.byChannel.length ? <SimpleBars data={d.byChannel.map((c: Any) => ({ canal: CHANNEL_LABEL[c.channel as keyof typeof CHANNEL_LABEL] ?? c.channel, valor: c.cents / 100 }))} dataKey="valor" nameKey="canal" label="Valor por canal" money horizontal /> : <EmptyState title="Sem vendas no período" />}</CardBody>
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
                  {d.topProducts.map((x: Any) => (
                    <Tr key={x.productId}>
                      <Td className="font-medium">{x.sku}</Td>
                      <Td>{x.name}</Td>
                      <Td align="right">{x.qty}</Td>
                      <Td align="right">{formatBRL(x.cents)}</Td>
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
            <Stat label="Tempo de atendimento" value="N/D" hint="sem medição de tempo de atendimento registrada" icon={<Clock3 className="size-4" />} />
            <Stat label="E-mails por estado" value={Object.values(d.emailsByState as Record<string, number>).reduce((a, b) => a + b, 0)} hint={Object.entries(d.emailsByState as Record<string, number>).map(([k, v]) => `${EMAIL_STATE_LABEL[k] ?? k}: ${v}`).join(" · ")} icon={<Mail className="size-4" />} />
          </div>
          {p.canCosts && (
            <Card className="mt-5">
              <CardHeader title="Fila de prioridades do inventário" subtitle="Motivos em texto; critérios configuráveis em Configurações → Parâmetros" actions={<ButtonLink size="sm" href="/inventario?tab=parado">Abrir</ButtonLink>} />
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
                  {p.priority.map((l) => (
                    <Tr key={l.lotId}>
                      <Td>
                        <Badge tone={l.priorityGroup <= 3 ? "danger" : "warning"}>{PRIORITY_GROUP_LABEL[l.priorityGroup]}</Badge>
                      </Td>
                      <Td>
                        <Link className="font-medium text-brand-700 hover:underline" href={`/inventario/sku/${l.productId}?lote=${l.lotId}`}>
                          {l.sku}
                        </Link>
                        <span className="block text-xs text-ink-3">{l.warehouseName}</span>
                      </Td>
                      <Td className="text-ink-2">{(l.priorityReason ?? "").split("\n")[0]}</Td>
                      <Td align="right">{formatBRL(l.capitalCents)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
          <Card className="mt-5" id="atividades">
            <CardHeader title="Relatório de atividades" subtitle="Data, autor, entidade e ação (últimos 50 registros)" />
            <ActivityTable rows={p.activity} full />
          </Card>
        </>
      )}

      {p.tab === "validacao" && p.validation && <Validation v={p.validation} canPilot={p.canPilot} dataMode={p.dataMode} />}
    </div>
  );
}

function ActivityTable({ rows, full }: { rows: Any[]; full?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Quando</Th>
          <Th>Quem</Th>
          <Th>O que aconteceu</Th>
          {full && <Th>Onde</Th>}
          {full && <Th>Detalhe</Th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <Tr key={a.id}>
            <Td className="whitespace-nowrap text-ink-3 tabular">{formatDateTime(a.createdAt)}</Td>
            <Td className="whitespace-nowrap">{a.actorType === "AI" ? <Badge tone="purple" withIcon={false}>Assistente IA</Badge> : a.actorName}</Td>
            <Td className="min-w-[220px]">
              {describeAction(a.action)}
              {!full && <span className="text-ink-3"> em {describeEntity(a.entityType).toLowerCase()}</span>}
            </Td>
            {full && <Td className="whitespace-nowrap text-ink-2">{describeEntity(a.entityType)}</Td>}
            {full && <Td className="min-w-[200px] max-w-md break-words text-xs text-ink-2">{describeMetadata(a.metadata) || "—"}</Td>}
          </Tr>
        ))}
        {!rows.length && (
          <tr>
            <Td colSpan={5}>
              <EmptyState title="Nada registrado ainda" description="As ações da equipe e da IA aparecem aqui assim que acontecem." />
            </Td>
          </tr>
        )}
      </tbody>
    </Table>
  );
}

function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function Validation({ v, canPilot, dataMode }: { v: Any; canPilot: boolean; dataMode: string }) {
  const { run, pending } = useAction();
  const [form, setForm] = useState({ taskName: "", condition: "ANTES", durationSec: "" });
  const pilot = (v.pilot as Any[]).filter((x) => x.source === "PILOTO");
  const before = median(pilot.filter((x) => x.condition === "ANTES").map((x) => x.durationSec));
  const after = median(pilot.filter((x) => x.condition === "DEPOIS").map((x) => x.durationSec));
  const rows = [
    { name: "Redução de tempo de atendimento", target: "50%", value: before && after != null ? formatPct(1 - after / before) : "N/D", denom: `${pilot.length} medição(ões) de piloto`, note: "Mediana antes vs. depois em tarefas equivalentes." },
    { name: "Resolução automática (dashboard)", target: "—", value: formatPct(v.resolved ? v.aiOnly / v.resolved : null), denom: `${v.aiOnly}/${v.resolved} conversas resolvidas`, note: "Denominador distinto da taxa elegível do piloto." },
    { name: "Resolução automática de dúvidas elegíveis (piloto)", target: "70%", value: "N/D", denom: "0 conversas elegíveis avaliadas", note: "Requer revisão humana de elegibilidade e correção." },
    { name: "Correção de respostas", target: "95%", value: "N/D", denom: "0 respostas avaliadas", note: "Requer avaliação humana registrada." },
    { name: "Ações que violam regras", target: "0 no conjunto de teste", value: "Ver testes automatizados", denom: "suíte de integração (T04, T12, T15–T17, T29, T33)", note: "Resultado reportado pela execução dos testes." },
    { name: "Taxa de encaminhamento", target: "—", value: formatPct(v.total ? v.forwarded / v.total : null), denom: `${v.forwarded}/${v.total} conversas`, note: "Conversas encaminhadas / conversas registradas." },
    { name: "Satisfação", target: "—", value: v.satisfaction.count ? Number(v.satisfaction.avg).toFixed(1) : "N/D", denom: `${v.satisfaction.count} resposta(s)`, note: "Nota média 1–5 (registros manuais ou simulados identificados)." },
    { name: "Conversão de campanha", target: "—", value: v.campaign.recipients ? formatPct(v.campaign.attributed / v.campaign.recipients) : "N/D", denom: `${v.campaign.attributed}/${v.campaign.recipients} destinatários (envio simulado)`, note: "Somente compras com atribuição informada; sem causalidade presumida." },
    { name: "Capital parado identificado", target: "—", value: v.stagnant ? formatBRL(v.stagnant.stagnantCapital) : "Restrito", denom: v.stagnant ? `${v.stagnant.stagnantLots} lote(s), soma deduplicada` : "perfil sem acesso a custos", note: "Redução de capital exige comparação entre datas; sem baseline." },
    { name: "Tempo para localizar estoque parado e pago", target: "Redução de 50% (proposta)", value: "N/D", denom: "0 medições", note: "Registrar tarefas cronometradas abaixo." },
    { name: "Precisão de idade, giro e saldos", target: "100% nos casos de referência", value: "Ver testes T21/T22", denom: "casos de referência automatizados", note: "Previsões futuras são avaliadas contra vendas observadas." },
    { name: "Intenção de uso/pagamento", target: "A investigar", value: "N/D", denom: "—", note: "Entrevistas com potenciais clientes." },
  ];
  return (
    <div className="space-y-5">
      {dataMode !== "PILOTO" && (
        <Notice tone="warning" title="Dados demonstrativos — não são resultados de negócio">
          A organização está em modo de demonstração. Os indicadores mostram a instrumentação e os denominadores; metas são propostas sujeitas à validação do grupo.
        </Notice>
      )}
      <Card>
        <CardHeader title="Métricas de validação (seção 14)" subtitle="Valor observado, denominador e observações" icon={<FlaskConical className="size-4" />} />
        <Table>
          <thead>
            <tr>
              <Th>Indicador</Th>
              <Th>Meta inicial</Th>
              <Th>Observado</Th>
              <Th>Amostra / denominador</Th>
              <Th>Observação</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.name}>
                <Td className="font-medium">{r.name}</Td>
                <Td className="whitespace-nowrap text-ink-2">{r.target}</Td>
                <Td className="whitespace-nowrap">{r.value === "N/D" ? <Badge withIcon={false}>N/D</Badge> : r.value}</Td>
                <Td className="text-ink-2">{r.denom}</Td>
                <Td className="max-w-sm text-xs text-ink-3">{r.note}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Tarefas cronometradas" subtitle="Registros de piloto (antes/depois) e exemplos demonstrativos identificados" />
          <Table>
            <thead>
              <tr>
                <Th>Tarefa</Th>
                <Th>Condição</Th>
                <Th align="right">Duração</Th>
                <Th>Origem</Th>
              </tr>
            </thead>
            <tbody>
              {(v.pilot as Any[]).map((x) => (
                <Tr key={x.id}>
                  <Td>{x.taskName}</Td>
                  <Td>{x.condition === "ANTES" ? "Antes" : "Depois"}</Td>
                  <Td align="right">{x.durationSec}s</Td>
                  <Td>{x.source === "PILOTO" ? <Badge tone="success">Piloto</Badge> : <Badge tone="warning">Demonstrativo</Badge>}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          {canPilot && (
            <CardBody className="grid gap-3 border-t border-line-2 sm:grid-cols-4">
              <Field label="Tarefa" htmlFor="pt">
                <Input id="pt" value={form.taskName} onChange={(e) => setForm({ ...form, taskName: e.target.value })} placeholder="Ex.: localizar estoque pago e parado" />
              </Field>
              <Field label="Condição" htmlFor="pc">
                <Select id="pc" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                  <option value="ANTES">Antes (sem Jett)</option>
                  <option value="DEPOIS">Depois (com Jett)</option>
                </Select>
              </Field>
              <Field label="Duração (s)" htmlFor="pd">
                <Input id="pd" type="number" min={1} value={form.durationSec} onChange={(e) => setForm({ ...form, durationSec: e.target.value })} />
              </Field>
              <div className="flex items-end">
                <Button
                  className="w-full"
                  loading={pending}
                  icon={<Plus className="size-4" />}
                  onClick={() => run(() => api("/api/pilot", { body: { taskName: form.taskName, condition: form.condition, durationSec: Number(form.durationSec) } }), "Medição registrada.").then((r) => r && setForm({ ...form, durationSec: "" }))}
                >
                  Registrar
                </Button>
              </div>
            </CardBody>
          )}
        </Card>
        <Card>
          <CardHeader title="Utilização por módulo" subtitle={`Eventos de auditoria por área · ${v.activeUsers} usuário(s) ativo(s) nos últimos 30 dias`} />
          <Table>
            <thead>
              <tr>
                <Th>Área</Th>
                <Th align="right">Eventos</Th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(v.byModule as Record<string, number>)
                .sort((a, b) => b[1] - a[1])
                .map(([k, n]) => (
                  <Tr key={k}>
                    <Td>{AREA_LABEL[k] ?? k}</Td>
                    <Td align="right">{n}</Td>
                  </Tr>
                ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </div>
  );
}

const PERIOD_DAYS: Record<string, number> = { hoje: 1, "7d": 7, "30d": 30, "90d": 90 };
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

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
  const tone = { neutral: "text-ink", warning: "text-warn", danger: "text-bad" };
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-6 lg:grid-cols-4">
      {items.map((it) => {
        const body = (
          <>
            <p className="text-[13px] font-medium text-ink-3">{it.label}</p>
            <p className={cx("mt-1 text-[26px] font-bold leading-tight tracking-tight tabular decoration-line underline-offset-4", it.href && "group-hover:underline", tone[it.tone ?? "neutral"])}>{it.num != null ? <Count value={it.num} fmt={it.fmt ?? String} /> : it.value}</p>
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

const AREA_LABEL: Record<string, string> = {
  auth: "Acesso",
  pedido: "Vendas",
  orcamento: "Orçamentos",
  oportunidade: "Pipeline",
  cliente: "Clientes",
  suporte: "Suporte",
  tarefa: "Tarefas",
  satisfacao: "Satisfação",
  devolucao: "Devoluções",
  produto: "Produtos",
  estoque: "Estoque",
  compra: "Compras",
  fornecedor: "Fornecedores",
  deposito: "Depósitos",
  importacao: "Importação",
  conversa: "Atendimento",
  ia: "Assistente IA",
  email: "MailX (e-mails)",
  campanha: "MailX (campanhas)",
  aprovacao: "Aprovações",
  regra: "Regras da IA",
  conhecimento: "Base de conhecimento",
  configuracoes: "Configurações",
  usuario: "Usuários",
  piloto: "Piloto",
};
