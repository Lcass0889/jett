"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, FlaskConical, PenLine, Plus, UserRound, X, Zap, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Notice, Select, Textarea, cx } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/base";
import {
  AGENTS,
  AGENT_INTENT_LABEL,
  CUSTOMER_AGENTS,
  MODE_HELP,
  MODE_LABEL,
  TOPIC_LABEL,
  TOPIC_ORDER,
  addExample,
  agentStats,
  effectiveMode,
  exampleFromCorrection,
  readAgents,
  readiness,
  removeExample,
  setAgentMode,
  setAgentOn,
  setForbidden,
  setHandoffKeywords,
  setLimits,
  setOutMode,
  setTone,
  suggestion,
} from "@/mockup/agents";
import type { MAgentId, MAgentMode } from "@/mockup/types";
import { AgentIcon, hm } from "./shared";

const MODES: MAgentMode[] = ["AUTO", "RASCUNHO", "HUMANO"];
const MODE_ICON: Record<MAgentMode, LucideIcon> = { AUTO: Zap, RASCUNHO: PenLine, HUMANO: UserRound };

/** Seções da página (o índice lateral e os links "Definir"/"Ver exemplos" usam estes ids). */
function sections(id: MAgentId, hasLimits: boolean) {
  const talks = CUSTOMER_AGENTS.includes(id);
  return [
    { id: "responde", label: "Como responde" },
    { id: "jeito", label: "Jeito de falar" },
    ...(talks ? [{ id: "pessoa", label: "Quando chamar uma pessoa" }] : []),
    ...(hasLimits ? [{ id: "limites", label: "Limites" }] : []),
    { id: "recentes", label: id === "FORNECEDORES" ? "Rascunhos recentes" : "Respostas recentes" },
  ];
}
const scrollTo = (sid: string) => document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });

export function AgentDetail({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const [secao] = useQueryParam("secao", "");
  const ag = readAgents(state);
  const a = AGENTS[id];
  const cfg = ag.config[id];
  const eff = effectiveMode(state, id, ag);
  const talksToCustomers = CUSTOMER_AGENTS.includes(id);
  const hasLimits = ag.routing.DESCONTO === id || id === "POS_VENDA";

  // links como "Definir regra de desconto" abrem direto na seção certa
  useEffect(() => {
    if (!secao) return;
    const t = window.setTimeout(() => scrollTo(secao), 60);
    return () => window.clearTimeout(t);
  }, [secao]);

  return (
    <div className="space-y-5">
      <Link href={`${B}/agentes`} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 transition-colors hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Central de agentes
      </Link>

      <header className="flex flex-wrap items-start gap-4">
        <AgentIcon id={id} size="lg" />
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-ink">Agente de {a.name}</h1>
            <Badge tone={!cfg.on ? "neutral" : ag.paused ? "danger" : "success"}>{!cfg.on ? "Desligado" : ag.paused ? "Pausado" : "Ligado"}</Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{a.role}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {talksToCustomers && (
            <Link href={`${B}/agentes?tab=laboratorio`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:bg-canvas">
              <FlaskConical className="size-4" aria-hidden /> Testar
            </Link>
          )}
          <Button variant={cfg.on ? "secondary" : "primary"} onClick={() => run((d) => setAgentOn(d, id, !cfg.on), cfg.on ? `${a.name} desligado.` : `${a.name} ligado.`)}>
            {cfg.on ? "Desligar agente" : "Ligar agente"}
          </Button>
        </div>
      </header>

      {ag.paused && (
        <Notice tone="danger" title="Todos os agentes estão pausados">
          Enquanto a pausa estiver ligada, nenhuma configuração daqui é usada: toda mensagem vai para a equipe. Retome na Central de agentes.
        </Notice>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* painel lateral primeiro no celular: é o resumo do agente */}
        <aside className="space-y-4 lg:sticky lg:top-28 lg:col-start-2 lg:row-start-1">
          <Resumo id={id} mode={cfg.on ? eff : null} />
          <nav aria-label="Nesta página" className="hidden rounded-2xl border border-line bg-surface px-2 py-2 lg:block">
            <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Nesta página</p>
            {sections(id, hasLimits).map((s) => (
              <button key={s.id} type="button" onClick={() => scrollTo(s.id)} className="block w-full rounded-lg px-3 py-1.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-canvas hover:text-ink">
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <ComoResponde id={id} />
          <JeitoDeFalar id={id} />
          {talksToCustomers && <QuandoChamar id={id} />}
          {hasLimits && <Limites key={`${cfg.limits.discountPct}|${cfg.limits.discountCondition}`} id={id} />}
          <Recentes id={id} />
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ como responde

function ComoResponde({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const cfg = ag.config[id];
  const a = AGENTS[id];
  const sug = suggestion(state, id);
  if (id === "FORNECEDORES")
    return (
      <Card id="responde" className="scroll-mt-24">
        <CardHeader title="Como responde" />
        <CardBody>
          <p className="text-sm text-ink-2">Sempre em rascunho. Quando um produto chega ao estoque mínimo, ele escreve o pedido de reposição e o rascunho vai para Aprovações. Ninguém recebe nada até alguém da equipe revisar e enviar.</p>
        </CardBody>
      </Card>
    );
  return (
    <Card id="responde" className="scroll-mt-24">
      <CardHeader title="Como responde" subtitle="Vale a partir da próxima mensagem do cliente." />
      <CardBody className="space-y-4">
        <fieldset>
          <legend className="sr-only">Modo do agente {a.name}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {MODES.map((m) => {
              const on = cfg.mode === m;
              const Icon = MODE_ICON[m];
              return (
                <label
                  key={m}
                  className={cx(
                    "relative flex cursor-pointer flex-col gap-1.5 rounded-xl border px-3.5 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40",
                    on ? "border-brand bg-brand-50" : "border-line hover:border-ink-3/40 hover:bg-canvas",
                  )}
                >
                  <input type="radio" name={`mode-${id}`} checked={on} onChange={() => run((d) => setAgentMode(d, id, m), `${a.name}: ${MODE_LABEL[m]}.`)} className="sr-only" />
                  <span className="flex items-center gap-2">
                    <Icon className={cx("size-4 shrink-0", on ? "text-brand-700" : "text-ink-3")} aria-hidden />
                    <span className={cx("flex-1 text-sm font-semibold", on ? "text-brand-700" : "text-ink")}>{MODE_LABEL[m]}</span>
                    <span className={cx("grid size-4 shrink-0 place-items-center rounded-full border transition-colors", on ? "border-brand bg-brand" : "border-line bg-surface")} aria-hidden>
                      <span className={cx("size-1.5 rounded-full bg-white transition-transform duration-150 ease-[var(--ease-out)]", on ? "scale-100" : "scale-0")} />
                    </span>
                  </span>
                  <span className="text-[13px] leading-snug text-ink-2">{MODE_HELP[m]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {sug.to && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-canvas px-3 py-2.5 text-[13px] text-ink-2">
            <p className="min-w-0 flex-1 basis-60">
              <strong className="text-ink">Sugestão:</strong> {sug.text}
            </p>
            <Button size="sm" variant="secondary" onClick={() => run((d) => setAgentMode(d, id, sug.to!), `${a.name}: ${MODE_LABEL[sug.to!]}.`)}>
              {sug.to === "AUTO" ? "Passar para automático" : "Voltar para rascunho"}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-2 pt-4">
          <div className="min-w-0 flex-1 basis-56">
            <label htmlFor={`out-${id}`} className="block text-sm font-medium text-ink">
              Fora do horário de atendimento
            </label>
            <p className="text-xs text-ink-3">
              {ag.hours.enabled ? (
                `Atende de ${ag.hours.start} às ${ag.hours.end}. Fora disso, usa este modo.`
              ) : (
                <>
                  O horário está desligado.{" "}
                  <Link href={`${B}/agentes?tab=assuntos`} className="font-semibold text-brand-700 hover:underline">
                    Ligar em Assuntos e horário
                  </Link>
                </>
              )}
            </p>
          </div>
          <Select id={`out-${id}`} className="w-full sm:w-60" value={cfg.outMode ?? ""} onChange={(e) => run((d) => setOutMode(d, id, (e.target.value || null) as MAgentMode | null), "Modo fora do horário salvo.")}>
            <option value="">Igual ao horário normal</option>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {MODE_LABEL[m]}
              </option>
            ))}
          </Select>
        </div>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ resumo (painel lateral): modo agora, prontidão e assuntos

function Resumo({ id, mode }: { id: MAgentId; mode: { mode: MAgentMode; outOfHours: boolean } | null }) {
  const { state } = useMock();
  const ag = readAgents(state);
  const a = AGENTS[id];
  const items = readiness(state, id);
  const done = items.filter((i) => i.ok).length;
  const topics = TOPIC_ORDER.filter((t) => ag.routing[t] === id);
  const talks = CUSTOMER_AGENTS.includes(id);
  return (
    <Card>
      {talks && (
        <div className="border-b border-line-2 px-5 py-3.5">
          <p className="text-xs text-ink-3">Respondendo agora</p>
          <p className="mt-0.5 text-sm font-semibold text-ink">
            {mode ? MODE_LABEL[mode.mode] : "Desligado"}
            {mode?.outOfHours && <span className="font-normal text-ink-3"> · fora do horário</span>}
          </p>
        </div>
      )}
      <div className="px-5 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">O que ele sabe</h2>
          <span className={cx("text-xs font-semibold tabular", done === items.length ? "text-ok" : "text-warn")}>
            {done} de {items.length}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line-2" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length} aria-label={`Prontidão de ${a.name}`}>
          <div className="h-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)]" style={{ background: a.color, transform: `scaleX(${done / items.length})` }} />
        </div>
        <p className="mt-2 text-xs text-ink-3">Só responde com o que a loja cadastrou. O que faltar, diz que não sabe e chama uma pessoa.</p>
      </div>
      <ul className="mt-2 px-2 pb-2">
        {items.map((it) => (
          <li key={it.label} className="flex items-start gap-2.5 rounded-lg px-3 py-2 text-[13px]">
            {it.ok ? <CheckCircle2 className="mt-px size-4 shrink-0 text-ok" aria-label="Pronto" /> : <CircleAlert className="mt-px size-4 shrink-0 text-warn" aria-label="Falta" />}
            <div className="min-w-0 flex-1">
              <p className="text-ink">{it.label}</p>
              {it.detail && <p className="truncate text-xs text-ink-3">{it.detail}</p>}
            </div>
            {!it.ok && it.fix && (
              <Link href={it.fix.href} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                {it.fix.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
      {talks && (
        <div className="border-t border-line-2 px-5 py-4">
          <p className="mb-2 text-[13px] font-semibold text-ink">Assuntos com ele</p>
          {topics.length ? (
            <div className="flex flex-wrap gap-1.5">
              {topics.map((t) => (
                <span key={t} className="rounded-full px-2.5 py-1 text-xs text-ink-2" style={{ background: a.soft }}>
                  {TOPIC_LABEL[t].name}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-ink-3">Nenhum assunto está com este agente.</p>
          )}
          <Link href={`${B}/agentes?tab=assuntos`} className="mt-2.5 inline-block text-xs font-semibold text-brand-700 hover:underline">
            Mudar quem cuida de cada assunto
          </Link>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ limites

function Limites({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const lim = ag.config[id].limits;
  const handlesDiscount = ag.routing.DESCONTO === id;
  const [pct, setPct] = useState(String(lim.discountPct));
  const [cond, setCond] = useState(lim.discountCondition);

  return (
    <Card id="limites" className="scroll-mt-24">
      <CardHeader title="Limites" subtitle="Até onde ele pode ir sem perguntar para alguém da equipe." />
      <CardBody className="space-y-5">
        {handlesDiscount ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run((d) => setLimits(d, id, { discountPct: Number(pct.replace(",", ".")) || 0, discountCondition: cond.trim() }), "Regra de desconto salva.");
            }}
          >
            <p className="text-sm font-semibold text-ink">Desconto</p>
            <div className="grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)]">
              <Field label="Até" htmlFor={`pct-${id}`} hint="0 = nenhum">
                <div className="relative">
                  <Input id={`pct-${id}`} inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d,.]/g, ""))} className="pr-8" />
                  <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-sm text-ink-3">%</span>
                </div>
              </Field>
              <Field label="Condição" htmlFor={`cond-${id}`} hint="Ex.: pagamento no Pix, compras acima de R$ 200">
                <Input id={`cond-${id}`} value={cond} onChange={(e) => setCond(e.target.value)} maxLength={80} />
              </Field>
            </div>
            <p className="text-[13px] text-ink-2">
              {Number(pct) > 0 ? `Até ${pct}% ele informa a condição sozinho. Acima disso, informa a regra e cria um item em Aprovações.` : "Sem regra, todo pedido de desconto vira um item em Aprovações e ele não promete nada ao cliente."}
            </p>
            <div className="flex justify-end">
              <Button size="sm" type="submit">
                Salvar desconto
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-[13px] text-ink-2">
            Pedidos de desconto estão com o agente de {AGENTS[ag.routing.DESCONTO].name}; a regra fica na página dele.{" "}
            <Link href={`${B}/agentes?agente=${ag.routing.DESCONTO}&secao=limites`} className="font-semibold text-brand-700 hover:underline">
              Abrir
            </Link>
          </p>
        )}
        {id === "POS_VENDA" && (
          <div className="border-t border-line-2 pt-4">
            <p className="mb-2 text-sm font-semibold text-ink">Troca e devolução</p>
            <Checkbox
              label="Contar ao cliente a política de troca"
              hint={`“Você tem ${state.rules["policy.exchangeDays"] ?? "7"} dias para trocar.” O pedido continua indo para uma pessoa decidir.`}
              checked={lim.tellExchangePolicy}
              onChange={(v) => run((d) => setLimits(d, id, { tellExchangePolicy: v }), "Salvo.")}
            />
          </div>
        )}
        <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-ink-3">Troca, devolução, reembolso e desconto acima do limite nunca são decididos pelo agente, em nenhum modo.</p>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ jeito de falar

function TagList({ items, onRemove, label }: { items: string[]; onRemove: (x: string) => void; label: string }) {
  if (!items.length) return <p className="text-[13px] text-ink-3">Nenhuma.</p>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {items.map((x) => (
        <li key={x} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface py-0.5 pr-1 pl-2.5 text-xs text-ink">
          {x}
          <button type="button" onClick={() => onRemove(x)} className="grid size-5 place-items-center rounded-full text-ink-3 hover:bg-canvas hover:text-ink" aria-label={`Remover “${x}”`}>
            <X className="size-3" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function ToneForm({ id, saved }: { id: MAgentId; saved: string }) {
  const { run } = useMock();
  const [tone, setToneText] = useState(saved);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run((d) => setTone(d, id, tone), "Tom de voz salvo.");
      }}
    >
      <Field label="Tom de voz" htmlFor={`tone-${id}`} hint="Usado pela IA no uso real. Na demonstração as respostas seguem modelos prontos.">
        <Textarea id={`tone-${id}`} rows={2} value={tone} onChange={(e) => setToneText(e.target.value)} maxLength={300} />
      </Field>
      {tone.trim() !== saved && (
        <div className="flex justify-end">
          <Button size="sm" type="submit">
            Salvar tom
          </Button>
        </div>
      )}
    </form>
  );
}

function JeitoDeFalar({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const cfg = ag.config[id];
  const [phrase, setPhrase] = useState("");
  const [q, setQ] = useState("");
  const [ans, setAns] = useState("");

  // correções do laboratório que ainda não viraram exemplo
  const corrections = ag.lab.flatMap((c) =>
    c.messages
      .map((m, i) => ({ c, m, i }))
      .filter(({ m }) => m.author === "AI" && (m.agent ?? "ATENDIMENTO") === id && (m.original || m.review?.status === "EDITED"))
      .map(({ c, m, i }) => ({
        labId: c.id,
        msgId: m.id,
        question: [...c.messages.slice(0, i)].reverse().find((x) => x.author === "CUSTOMER")?.content ?? "",
        answer: (m.original ? m.content : m.review?.suggested) ?? "",
      })),
  ).filter((x) => x.question && x.answer && !cfg.examples.some((e) => e.answer === x.answer));

  return (
    <Card id="jeito" className="scroll-mt-24">
      <CardHeader title="Jeito de falar" subtitle="Como ele escreve para os clientes da loja." />
      <CardBody className="space-y-5">
        <ToneForm key={cfg.tone} id={id} saved={cfg.tone} />

        {id !== "FORNECEDORES" && (
          <div className="space-y-2 border-t border-line-2 pt-4">
            <p className="text-sm font-semibold text-ink">Frases que ele nunca usa</p>
            <p className="text-[13px] text-ink-2">Se uma resposta tiver uma delas, ela não é enviada: vira rascunho para alguém revisar.</p>
            <TagList label="Frases proibidas" items={cfg.forbidden} onRemove={(x) => run((d) => setForbidden(d, id, cfg.forbidden.filter((f) => f !== x)), "Frase removida.")} />
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (phrase.trim().length < 3) return;
                if (run((d) => (setForbidden(d, id, [...cfg.forbidden, phrase]), true), "Frase adicionada.")) setPhrase("");
              }}
            >
              <Input aria-label="Nova frase proibida" placeholder="Ex.: sem problemas, garanto" value={phrase} onChange={(e) => setPhrase(e.target.value)} maxLength={60} />
              <Button size="sm" variant="secondary" type="submit" icon={<Plus className="size-4" />} disabled={phrase.trim().length < 3}>
                Adicionar
              </Button>
            </form>
          </div>
        )}

        {id !== "FORNECEDORES" && (
          <div className="space-y-3 border-t border-line-2 pt-4">
            <div>
              <p className="text-sm font-semibold text-ink">Respostas de exemplo</p>
              <p className="text-[13px] text-ink-2">Quando um cliente perguntar algo parecido, ele responde assim. Vale para entrega, pagamento, horário, troca e dúvidas gerais; preço, estoque e pedidos vêm sempre do cadastro.</p>
            </div>
            {cfg.examples.length ? (
              <ul className="space-y-2">
                {cfg.examples.map((ex) => (
                  <li key={ex.id} className="rounded-xl border border-line px-3 py-2.5 text-[13px]">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 font-medium text-ink">“{ex.question}”</p>
                      {ex.origin === "CORRECAO" && <Badge tone="info" withIcon={false}>da correção</Badge>}
                      <button type="button" onClick={() => run((d) => removeExample(d, id, ex.id), "Exemplo removido.")} className="grid size-6 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-canvas hover:text-ink" aria-label="Remover exemplo">
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </div>
                    <p className="mt-1 text-ink-2">{ex.answer}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-ink-3">Nenhum exemplo ainda.</p>
            )}

            {corrections.length > 0 && (
              <div className="rounded-xl border border-dashed border-line px-3 py-2.5">
                <p className="mb-1.5 text-[13px] font-semibold text-ink-2">Correções do laboratório</p>
                <ul className="space-y-2">
                  {corrections.slice(0, 4).map((x) => (
                    <li key={x.msgId} className="flex items-start gap-2 text-[13px]">
                      <p className="min-w-0 flex-1 text-ink-2">
                        <span className="font-medium text-ink">“{x.question}”</span> → {x.answer}
                      </p>
                      <Button size="sm" variant="ghost" className="shrink-0" onClick={() => run((d) => exampleFromCorrection(d, x.labId, x.msgId), "Correção salva como exemplo.")}>
                        Usar
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (run((d) => (addExample(d, id, q, ans), true), "Exemplo adicionado.")) {
                  setQ("");
                  setAns("");
                }
              }}
            >
              <Input aria-label="Pergunta do cliente" placeholder="Pergunta do cliente" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} />
              <Textarea aria-label="Resposta do agente" placeholder="Como o agente deve responder" rows={2} value={ans} onChange={(e) => setAns(e.target.value)} maxLength={1000} />
              <div className="flex justify-end">
                <Button size="sm" variant="secondary" type="submit" icon={<Plus className="size-4" />} disabled={q.trim().length < 3 || ans.trim().length < 3}>
                  Adicionar exemplo
                </Button>
              </div>
            </form>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ quando chamar uma pessoa

function QuandoChamar({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const lim = ag.config[id].limits;
  const keywords = (state.rules["ai.handoffKeywords"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const [word, setWord] = useState("");
  return (
    <Card id="pessoa" className="scroll-mt-24">
      <CardHeader title="Quando chamar uma pessoa" subtitle="Nessas situações ele avisa o cliente e a conversa vai para a equipe." />
      <CardBody className="space-y-5">
        <ul className="space-y-1.5 text-[13px] text-ink-2">
          <li>• O cliente pede para falar com uma pessoa.</li>
          <li>
            • Troca, devolução, reembolso ou desconto acima do limite
            {ag.routing.DESCONTO !== id && (
              <>
                {" "}(a regra de desconto fica com o agente de{" "}
                <Link href={`${B}/agentes?agente=${ag.routing.DESCONTO}&secao=limites`} className="font-semibold text-brand-700 hover:underline">
                  {AGENTS[ag.routing.DESCONTO].name}
                </Link>
                )
              </>
            )}
            .
          </li>
          <li>• Mensagem tentando mudar as regras ou o preço.</li>
        </ul>

        <div className="space-y-2 border-t border-line-2 pt-4">
          <p className="text-sm font-semibold text-ink">Palavras que chamam uma pessoa</p>
          <p className="text-[13px] text-ink-2">Valem para todos os agentes.</p>
          <TagList label="Palavras que chamam uma pessoa" items={keywords} onRemove={(x) => run((d) => setHandoffKeywords(d, keywords.filter((k) => k !== x)), "Palavra removida.")} />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!word.trim()) return;
              if (run((d) => (setHandoffKeywords(d, [...keywords, word]), true), "Palavra adicionada.")) setWord("");
            }}
          >
            <Input aria-label="Nova palavra" placeholder="Ex.: procon, advogado" value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} />
            <Button size="sm" variant="secondary" type="submit" icon={<Plus className="size-4" />} disabled={!word.trim()}>
              Adicionar
            </Button>
          </form>
        </div>

        <div className="grid gap-3 border-t border-line-2 pt-4 sm:grid-cols-2">
          <Field label="Quando não entende" htmlFor={`unk-${id}`} hint="Quantas vezes pede mais detalhes antes de passar.">
            <Select id={`unk-${id}`} value={String(lim.unknownAttempts)} onChange={(e) => run((d) => setLimits(d, id, { unknownAttempts: Number(e.target.value) }), "Salvo.")}>
              <option value="0">Passa na hora</option>
              <option value="1">Pergunta 1 vez</option>
              <option value="2">Pergunta 2 vezes</option>
              <option value="3">Pergunta 3 vezes</option>
            </Select>
          </Field>
          {id === "POS_VENDA" && (
            <Field label="Número e e-mail errados" htmlFor={`ord-${id}`} hint="Tentativas antes de passar para a equipe.">
              <Select id={`ord-${id}`} value={String(lim.orderAttempts)} onChange={(e) => run((d) => setLimits(d, id, { orderAttempts: Number(e.target.value) }), "Salvo.")}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} tentativa{n > 1 ? "s" : ""}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ respostas recentes

function Recentes({ id }: { id: MAgentId }) {
  const { state } = useMock();
  const ag = readAgents(state);
  const st = agentStats(state)[id];
  if (id === "FORNECEDORES") {
    const drafts = state.approvals.filter((x) => x.actionType === "RASCUNHO_FORNECEDOR").slice(0, 5);
    return (
      <Card id="recentes" className="scroll-mt-24">
        <CardHeader title="Rascunhos recentes" />
        {drafts.length ? (
          <ul className="divide-y divide-line-2 border-t border-line-2">
            {drafts.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <p className="min-w-0 flex-1 truncate text-ink">{d.summary}</p>
                <Badge tone={d.state === "PENDENTE" ? "warning" : d.state === "REJEITADA" ? "neutral" : "success"}>{d.state === "PENDENTE" ? "Aguardando" : d.state === "REJEITADA" ? "Descartado" : "Liberado"}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <CardBody>
            <EmptyState title="Nenhum rascunho ainda" description="Ele escreve um quando um produto chega ao estoque mínimo." />
          </CardBody>
        )}
      </Card>
    );
  }
  const msgs = ag.lab
    .flatMap((c) => c.messages.map((m, i) => ({ c, m, q: [...c.messages.slice(0, i)].reverse().find((x) => x.author === "CUSTOMER")?.content })))
    .filter(({ m }) => m.author === "AI" && m.agent === id)
    .sort((x, y) => y.m.at.localeCompare(x.m.at))
    .slice(0, 5);
  return (
    <Card id="recentes" className="scroll-mt-24">
      <CardHeader title="Respostas recentes" subtitle={st.evaluated ? `${st.evaluated} avaliada(s), ${Math.round((100 * st.ok) / st.evaluated)}% sem edição` : "Nenhuma resposta avaliada ainda"} />
      {msgs.length ? (
        <ul className="divide-y divide-line-2 border-t border-line-2">
          {msgs.map(({ c, m, q }) => (
            <li key={m.id} className="px-5 py-3 text-[13px]">
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <span className="truncate">
                  {c.lab.customerName} · {hm(m.at)}
                  {m.intent ? ` · ${AGENT_INTENT_LABEL[m.intent] ?? m.intent}` : ""}
                </span>
                <span className="ml-auto shrink-0">
                  {m.draft === "PENDENTE" ? <Badge tone="warning">Aguardando</Badge> : m.draft === "REJEITADA" ? <Badge tone="danger">Rejeitada</Badge> : m.review?.status === "EDITED" || m.original ? <Badge tone="info" withIcon={false}>Corrigida</Badge> : m.review?.status === "OK" || m.draft === "APROVADA" ? <Badge tone="success">Adequada</Badge> : null}
                </span>
              </div>
              {q && <p className="mt-1 font-medium text-ink">“{q}”</p>}
              <p className="mt-0.5 line-clamp-2 text-ink-2">{m.content}</p>
            </li>
          ))}
        </ul>
      ) : (
        <CardBody>
          <EmptyState title="Nenhuma resposta ainda" description="Converse com ele no laboratório de testes." />
        </CardBody>
      )}
    </Card>
  );
}
