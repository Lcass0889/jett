"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, Gift, PackageMinus, PackageX, Play, PlugZap, QrCode, RefreshCw, RotateCcw, Save, ShoppingCart, Sunrise, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Notice, Segmented, Select, StatStrip, Table, Td, Textarea, Th, Tr, cx, type Tone } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { AUTO_META, AUTO_ORDER, MODE_INFO, OUTCOME_LABEL, autoFields, fillAuto, type AutoId, type AutoMode, type AutoOutcome, type AutoStep } from "@/lib/automations";
import type { AutomationPreview, AutomationsPage } from "@/server/automations/core";
import { useSetQuery } from "./shared";

export type AutosProps = { data: AutomationsPage; key: AutoId | null; preview: AutomationPreview | null; ver: "central" | "historico" };

const ICON: Record<AutoId, LucideIcon> = { SYNC_FALHA: PlugZap, RESUMO_DIARIO: Sunrise, ESTOQUE_ACABANDO: PackageMinus, ESTOQUE_PARADO: PackageX, PIX_PENDENTE: QrCode, CARRINHO: ShoppingCart, BOAS_VINDAS: Gift, PARCELA: CalendarClock };
const MODE_TONE: Record<AutoMode, Tone> = { DESLIGADA: "neutral", LIGADA: "success", RASCUNHO: "warning", REGRA: "success" };
const OUTCOME_TONE: Record<AutoOutcome, Tone> = { ENVIADO: "success", AGENDADO: "info", RASCUNHO: "warning", ALERTA: "danger", RESOLVIDO: "success", IGNORADO: "neutral" };

/** Ação da aba: chama a API e mostra a frase que o servidor devolve. */
function useAuto() {
  const { run, pending } = useAction();
  const send = (body: Record<string, unknown>) => run(() => api<{ message: string }>("/api/automations", { body }), (r) => r.message);
  return { send, pending };
}

function AutoIcon({ id, size = "md" }: { id: AutoId; size?: "md" | "lg" }) {
  const Icon = ICON[id];
  const team = AUTO_META[id].audience === "EQUIPE";
  return (
    <span className={cx("grid shrink-0 place-items-center rounded-xl", size === "lg" ? "size-12" : "size-10", team ? "bg-line-2 text-ink-2" : "bg-brand-50 text-brand")} aria-hidden>
      <Icon className={size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}

function ModeBadge({ mode }: { mode: AutoMode }) {
  return (
    <Badge tone={MODE_TONE[mode]} withIcon={false}>
      {MODE_INFO[mode].short}
    </Badge>
  );
}

function RunsTable({ runs, showName = true }: { runs: AutomationsPage["runs"]; showName?: boolean }) {
  if (!runs.length) return <EmptyState title="Nada aconteceu ainda" description="Quando a automação rodar, cada envio, rascunho ou aviso aparece aqui." />;
  return (
    <Table>
      <thead>
        <tr>
          <Th>Quando</Th>
          {showName && <Th>Automação</Th>}
          <Th>Resultado</Th>
          <Th>O que aconteceu</Th>
          <Th align="right">Venda trazida</Th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => (
          <Tr key={r.id}>
            <Td className="whitespace-nowrap text-ink-3">{formatDateTime(r.at)}</Td>
            {showName && <Td className="whitespace-nowrap font-medium">{AUTO_META[r.key]?.name ?? r.key}</Td>}
            <Td>
              <Badge tone={OUTCOME_TONE[r.outcome] ?? "neutral"} withIcon={false}>
                {OUTCOME_LABEL[r.outcome] ?? r.outcome}
              </Badge>
            </Td>
            <Td className="min-w-[260px] text-ink-2">
              {r.detail}
              {r.href && (
                <>
                  {" "}
                  <Link href={r.href} className="font-medium text-brand underline-offset-2 hover:underline">
                    Abrir
                  </Link>
                </>
              )}
            </Td>
            <Td align="right" className="tabular">
              {r.revenueCents ? formatBRL(r.revenueCents) : "—"}
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

/** Aba Automações: central (cartões), histórico ou a página de uma automação. */
export function Automacoes({ autos }: { autos: AutosProps }) {
  const setQuery = useSetQuery();
  if (autos.key) return <AutoDetail key={autos.key} id={autos.key} data={autos.data} preview={autos.preview} />;
  return (
    <div className="space-y-5">
      <Segmented
        label="Ver"
        value={autos.ver}
        onChange={(k) => setQuery({ ver: k === "historico" ? k : null })}
        options={[
          { key: "central", label: "Automações" },
          { key: "historico", label: "Histórico" },
        ]}
      />
      {autos.ver === "historico" ? (
        <Card>
          <CardHeader title="Tudo o que as automações fizeram" subtitle="Envios, rascunhos para aprovar, avisos à equipe e vendas que vieram depois de uma mensagem." />
          <RunsTable runs={autos.data.runs} />
        </Card>
      ) : (
        <Central data={autos.data} />
      )}
    </div>
  );
}

function Central({ data }: { data: AutomationsPage }) {
  const sum = data.summary;
  const team = AUTO_ORDER.filter((id) => AUTO_META[id].audience === "EQUIPE");
  const customers = AUTO_ORDER.filter((id) => AUTO_META[id].audience === "CLIENTE");
  return (
    <div className="space-y-6">
      <SyncIssues data={data} />
      <StatStrip
        cols="xl:grid-cols-4"
        className="md:grid-cols-4"
        items={[
          { label: "Automações ligadas", value: `${sum.on} de ${AUTO_ORDER.length}` },
          { label: "Mensagens enviadas", value: sum.sent, hint: "últimos 30 dias" },
          { label: "Esperando aprovação", value: sum.waiting, hint: "mensagens das automações", href: "/configuracoes?tab=aprovacoes", tone: sum.waiting ? "warning" : "neutral" },
          { label: "Vendas trazidas", value: formatBRL(sum.revenueCents), hint: "compras feitas até 7 dias depois de uma mensagem, em 30 dias", tone: sum.revenueCents ? "success" : "neutral" },
        ]}
      />

      <section aria-labelledby="auto-equipe">
        <h2 id="auto-equipe" className="mb-1 text-[15px] font-semibold text-ink">
          Avisos para a equipe
        </h2>
        <p className="mb-3 text-sm text-ink-3">Só a equipe da loja recebe. Nada vai para clientes.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {team.map((id) => (
            <AutoCard key={id} id={id} data={data} />
          ))}
        </div>
      </section>

      <section aria-labelledby="auto-clientes">
        <h2 id="auto-clientes" className="mb-1 text-[15px] font-semibold text-ink">
          Mensagens para clientes
        </h2>
        <p className="mb-3 text-sm text-ink-3">
          Em <strong className="text-ink-2">Para aprovar</strong>, cada mensagem passa por Aprovações. Em <strong className="text-ink-2">Automática</strong>, você aprova o texto uma vez e o Jett envia sempre o mesmo texto. Mensagens para clientes saem das 8h às 21h.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {customers.map((id) => (
            <AutoCard key={id} id={id} data={data} />
          ))}
        </div>
      </section>

      <Notice tone="info" title="O que nunca é automático">
        Desconto, cupom, renegociação de parcela, troca e devolução são sempre decididos por uma pessoa. Mensagens de novidade (carrinho e boas-vindas) só vão para quem aceitou receber. Lembretes de pagamento usam valores e datas calculados pelo Jett, nunca pela IA.
      </Notice>
    </div>
  );
}

function AutoCard({ id, data }: { id: AutoId; data: AutomationsPage }) {
  const { send, pending } = useAuto();
  const meta = AUTO_META[id];
  const cfg = data.config[id];
  const st = data.stats[id];
  return (
    <Card className="flex flex-col">
      <CardBody className="flex flex-1 flex-col gap-3">
        <div className="flex items-start gap-3">
          <AutoIcon id={id} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-ink">{meta.name}</h3>
              <ModeBadge mode={cfg.mode} />
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">
              <span className="text-ink-3">Quando:</span> {meta.when}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">
              <span className="text-ink-3">O que faz:</span> {meta.does}
            </p>
          </div>
        </div>

        <p className="text-[13px] text-ink-3">
          {st.lastAt ? `Última vez: ${formatDateTime(st.lastAt)}` : "Ainda não rodou"}
          {meta.audience === "CLIENTE" ? ` · ${st.sent} enviada${st.sent === 1 ? "" : "s"} em 30 dias` : st.alerts ? ` · ${st.alerts} aviso${st.alerts === 1 ? "" : "s"} em 30 dias` : ""}
          {st.revenueCents ? ` · ${formatBRL(st.revenueCents)} em vendas` : ""}
        </p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-3">
          {data.canEdit ? (
            <Segmented label={`Modo de ${meta.name}`} value={cfg.mode} onChange={(k) => !pending && send({ type: "mode", key: id, mode: k })} options={meta.modes.map((m) => ({ key: m, label: MODE_INFO[m].short }))} />
          ) : (
            <span className="text-[13px] text-ink-3">Só a gestão altera o modo.</span>
          )}
          <Link href={`/agentes?tab=automacoes&a=${id}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-brand hover:bg-brand-50">
            {meta.audience === "CLIENTE" ? "Textos e regras" : "Detalhes"}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

/** Falhas abertas com a loja virtual, com "Tentar de novo". */
function SyncIssues({ data }: { data: AutomationsPage }) {
  const { send, pending } = useAuto();
  if (!data.issues.length) return null;
  const n = data.issues.length;
  return (
    <Card className="border-red-200">
      <CardHeader
        icon={<PlugZap className="size-5 text-bad" />}
        title={<span className="text-bad">{n === 1 ? "Uma falha com a loja virtual" : `${n} falhas com a loja virtual`}</span>}
        subtitle="Enquanto não resolver, a loja e o Jett podem mostrar estoque ou pedidos diferentes."
        actions={
          data.canEdit && (
            <Button size="sm" variant="secondary" loading={pending} icon={<RefreshCw className="size-4" />} onClick={() => send({ type: "retrySync" })}>
              Tentar de novo
            </Button>
          )
        }
      />
      <ul className="divide-y divide-line-2 border-t border-line-2">
        {data.issues.map((i) => (
          <li key={i.id} className="px-5 py-3">
            <p className="font-medium text-ink first-letter:uppercase">{i.detail}</p>
            <p className="text-[13px] text-ink-3">{formatDateTime(i.at)}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AutoDetail({ id, data, preview }: { id: AutoId; data: AutomationsPage; preview: AutomationPreview | null }) {
  const { send, pending } = useAuto();
  const meta = AUTO_META[id];
  const cfg = data.config[id];
  const on = cfg.mode !== "DESLIGADA";
  const action =
    id === "RESUMO_DIARIO"
      ? { label: "Enviar resumo agora", body: { type: "digestNow" } }
      : id === "ESTOQUE_ACABANDO" || id === "ESTOQUE_PARADO"
        ? { label: "Conferir o estoque agora", body: { type: "checkStock", key: id } }
        : id === "SYNC_FALHA"
          ? { label: "Sincronizar agora", body: { type: "retrySync" } }
          : null;
  return (
    <div className="space-y-5">
      <Link href="/agentes?tab=automacoes" className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        Automações
      </Link>

      <div className="flex flex-wrap items-start gap-4">
        <AutoIcon id={id} size="lg" />
        <div className="min-w-[min(100%,16rem)] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] font-bold tracking-tight text-ink sm:text-[26px]">{meta.name}</h2>
            <ModeBadge mode={cfg.mode} />
          </div>
          <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-ink-2">{meta.does}</p>
        </div>
        {action && data.canEdit && (
          <Button variant="secondary" icon={<Play className="size-4" />} disabled={!on && id !== "SYNC_FALHA"} loading={pending} onClick={() => send(action.body)}>
            {action.label}
          </Button>
        )}
      </div>

      {id === "SYNC_FALHA" && <SyncIssues data={data} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          <CardHeader title="Como funciona" />
          <CardBody className="space-y-4 text-sm leading-relaxed text-ink-2">
            <p>
              <span className="font-medium text-ink">Quando: </span>
              {meta.when}
            </p>
            <p>
              <span className="font-medium text-ink">Por que vale a pena: </span>
              {meta.why}
            </p>
            {meta.needsConsent && <p className="text-[13px] text-ink-3">Só vai para clientes que aceitaram receber novidades da loja. Quem não aceitou fica de fora, sem exceção.</p>}
            {meta.audience === "CLIENTE" && <p className="text-[13px] text-ink-3">Mensagens para clientes saem das 8h às 21h, no horário da loja.</p>}
            {meta.depends && (
              <Notice tone="warning" title="Depende da loja virtual">
                {meta.depends}
              </Notice>
            )}

            <div className="space-y-3 border-t border-line-2 pt-4">
              <p className="font-medium text-ink">Modo</p>
              {data.canEdit ? (
                <Segmented label="Modo da automação" value={cfg.mode} onChange={(k) => !pending && send({ type: "mode", key: id, mode: k })} options={meta.modes.map((m) => ({ key: m, label: MODE_INFO[m].short }))} />
              ) : (
                <p className="text-[13px] text-ink-3">Só gestor ou administrador altera o modo.</p>
              )}
              <p className="text-[13px] text-ink-3">{MODE_INFO[cfg.mode].hint}</p>
              {meta.param && (
                <Field label={meta.param.label} htmlFor="auto-param">
                  <Select id="auto-param" value={String(cfg.param)} disabled={!data.canEdit || pending} onChange={(e) => send({ type: "param", key: id, value: Number(e.target.value) })}>
                    {meta.param.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </CardBody>
        </Card>

        {meta.audience === "CLIENTE" ? (
          <Texts key={`${id}-${cfg.approvedAt}-${JSON.stringify(cfg.steps)}`} id={id} data={data} vars={preview?.vars ?? {}} />
        ) : id === "RESUMO_DIARIO" && preview?.digest ? (
          <DigestPreview d={preview.digest} />
        ) : (id === "ESTOQUE_ACABANDO" || id === "ESTOQUE_PARADO") && preview?.stock ? (
          <StockPreview kind={id} s={preview.stock} />
        ) : (
          <SyncHow />
        )}
      </div>

      <Card>
        <CardHeader title="Histórico" subtitle="Tudo o que esta automação fez, do mais recente para o mais antigo." />
        <RunsTable runs={data.runs} showName={false} />
      </Card>
    </div>
  );
}

function Texts({ id, data, vars }: { id: AutoId; data: AutomationsPage; vars: Record<string, string> }) {
  const { send, pending } = useAuto();
  const meta = AUTO_META[id];
  const cfg = data.config[id];
  const [steps, setSteps] = useState<AutoStep[]>(() => structuredClone(cfg.steps));
  const [open, setOpen] = useState(0);
  const edit = data.canEdit;
  const dirty = JSON.stringify(steps) !== JSON.stringify(cfg.steps);
  const set = (i: number, patch: Partial<AutoStep>) => setSteps((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Card>
      <CardHeader
        title={meta.stepWhen.length > 1 ? `As ${meta.stepWhen.length} mensagens` : "A mensagem"}
        subtitle={`Campos trocados automaticamente: ${autoFields(id).map((f) => `{${f}}`).join(", ")}.`}
        actions={
          cfg.approvedAt ? (
            <Badge tone="success">Texto aprovado</Badge>
          ) : (
            <Badge tone="warning" withIcon={false}>
              Texto não aprovado
            </Badge>
          )
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Mensagens da sequência">
          {meta.stepWhen.map((w, i) => (
            <button
              key={w}
              type="button"
              role="tab"
              aria-selected={open === i}
              onClick={() => setOpen(i)}
              className={cx("rounded-full border px-3 py-1 text-[13px] font-medium transition-colors", open === i ? "border-brand bg-brand-50 text-brand-700" : "border-line text-ink-3 hover:text-ink")}
            >
              {i + 1}. {w}
            </button>
          ))}
        </div>
        {meta.alwaysDraft?.includes(open) && (
          <Notice tone="info" title="Sempre para aprovar">
            Lembrete de atraso vai sempre para Aprovações, mesmo no modo automático. Juros, prazo e renegociação são combinados por uma pessoa.
          </Notice>
        )}
        <Field label="Assunto" htmlFor={`sub-${open}`}>
          <Input id={`sub-${open}`} value={steps[open]?.subject ?? ""} disabled={!edit} onChange={(e) => set(open, { subject: e.target.value })} />
        </Field>
        <Field label="Texto" htmlFor={`body-${open}`}>
          <Textarea id={`body-${open}`} rows={7} value={steps[open]?.body ?? ""} disabled={!edit} onChange={(e) => set(open, { body: e.target.value })} />
        </Field>
        <div className="rounded-xl border border-line-2 bg-canvas p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Como o cliente vê</p>
          <p className="mt-2 font-semibold text-ink">{fillAuto(steps[open]?.subject ?? "", vars)}</p>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2">{fillAuto(steps[open]?.body ?? "", vars)}</p>
        </div>

        {cfg.approvedAt ? (
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <CheckCircle2 className="size-4 text-ok" aria-hidden />
            Aprovado por {cfg.approvedBy} em {formatDateTime(cfg.approvedAt)}. Se mudar o texto, a aprovação cai e a automação volta para rascunho.
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <AlertTriangle className="size-4 text-warn" aria-hidden />
            Para ligar o modo automático, alguém da gestão precisa aprovar este texto. Desconto e cupom não podem ir no automático.
          </p>
        )}

        {edit && (
          <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
            <Button icon={<Save className="size-4" />} disabled={!dirty} loading={pending} onClick={() => send({ type: "steps", key: id, steps })}>
              Salvar texto
            </Button>
            <Button variant="secondary" icon={<CheckCircle2 className="size-4" />} disabled={dirty || !!cfg.approvedAt || pending} onClick={() => send({ type: "approve", key: id })}>
              Aprovar texto
            </Button>
            <Button variant="ghost" icon={<RotateCcw className="size-4" />} disabled={pending} onClick={() => send({ type: "reset", key: id })}>
              Restaurar sugerido
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function Dot({ tone }: { tone?: "danger" | "warning" }) {
  return <span className={cx("mt-2 size-1.5 shrink-0 rounded-full", tone === "danger" ? "bg-bad" : tone === "warning" ? "bg-warn" : "bg-ink-3")} aria-hidden />;
}

function DigestPreview({ d }: { d: NonNullable<AutomationPreview["digest"]> }) {
  return (
    <Card>
      <CardHeader title="Prévia do resumo de hoje" subtitle={`Vai para ${d.to.join(", ") || "ninguém da gestão"}. Os números são calculados pelo Jett; a IA não mexe neles.`} />
      <CardBody className="space-y-1">
        <p className="mb-3 font-semibold text-ink first-letter:uppercase">{d.subject}</p>
        {d.sections.map((s) => (
          <div key={s.title} className="border-t border-line-2 py-3">
            <p className="text-[13px] font-semibold text-ink">{s.title}</p>
            {s.items.length ? (
              <ul className="mt-1.5 space-y-1">
                {s.items.map((it, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink-2">
                    <Dot tone={it.tone} />
                    {it.href ? (
                      <Link href={it.href} className="hover:text-ink hover:underline">
                        {it.text}
                      </Link>
                    ) : (
                      it.text
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-ink-3">{s.empty}</p>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function StockPreview({ kind, s }: { kind: "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO"; s: NonNullable<AutomationPreview["stock"]> }) {
  return (
    <Card>
      <CardHeader
        title={kind === "ESTOQUE_ACABANDO" ? "O que está urgente agora" : "Prévia da lista desta semana"}
        subtitle={`Vai para ${s.to.join(", ") || "ninguém da gestão"}. Os números vêm das vendas e das compras registradas; a IA não mexe neles.`}
        actions={
          <Link href={`/inventario?tab=avisos${kind === "ESTOQUE_PARADO" ? "&ver=empacados" : ""}`} className="text-[13px] font-medium text-brand hover:underline">
            Abrir avisos de estoque
          </Link>
        }
      />
      <CardBody>
        <p className="mb-3 font-semibold text-ink first-letter:uppercase">{s.subject}</p>
        {s.lines.length ? (
          <ul className="space-y-2 border-t border-line-2 pt-3">
            {s.lines.map((l, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-ink-2">
                <Dot tone={l.tone} />
                <Link href={l.href} className="hover:text-ink hover:underline">
                  {l.text}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{kind === "ESTOQUE_ACABANDO" ? "Nada urgente. Produtos já avisados não recebem aviso de novo até a situação mudar." : "Nenhum produto empacado nesta semana."}</p>
        )}
        <p className="mt-4 text-[13px] text-ink-3">
          {kind === "ESTOQUE_ACABANDO"
            ? "Na hora, só o que é novo e urgente: cada produto é avisado uma vez por episódio. Adiar, “Já comprei” e “Isso está errado” param o aviso."
            : "Toda segunda de manhã. Promoção e oferta a clientes passam por Aprovações. Nada muda sozinho."}
        </p>
      </CardBody>
    </Card>
  );
}

function SyncHow() {
  return (
    <Card>
      <CardHeader title="O que o Jett confere" />
      <CardBody>
        <ul className="space-y-3 text-sm leading-relaxed text-ink-2">
          <li>
            <span className="font-medium text-ink">Pedidos pagos que não entraram.</span> O estoque não baixa e a venda some dos relatórios.
          </li>
          <li>
            <span className="font-medium text-ink">Saldo que a loja recusou.</span> A loja pode vender uma peça que já acabou.
          </li>
          <li>
            <span className="font-medium text-ink">Cancelamentos que não chegaram.</span> As peças não voltam para o estoque.
          </li>
          <li>
            <span className="font-medium text-ink">Loja sem responder.</span> Chave vencida ou instabilidade da plataforma: tudo fica parado até voltar.
          </li>
        </ul>
        <p className="mt-4 text-[13px] text-ink-3">O aviso nunca muda nada sozinho. “Tentar de novo” é sempre um clique de alguém da equipe; quando a sincronização seguinte dá certo, a falha se fecha sozinha.</p>
      </CardBody>
    </Card>
  );
}
