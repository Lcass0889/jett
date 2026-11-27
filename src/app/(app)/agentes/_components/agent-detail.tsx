"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, FlaskConical, PenLine, Plus, UserRound, X, Zap, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Notice, Select, Textarea, cx } from "@/components/ui";
import { INTENT_LABEL } from "@/lib/ai-intents";
import { AGENTS, AGENT_MODES, CUSTOMER_AGENTS, MODE_HELP, MODE_LABEL, TOPICS, TOPIC_LABEL, effectiveMode, type AgentId, type AgentMode } from "@/lib/agents";
import { AgentIcon, hm, useAgentCmd, type Data } from "./shared";

const MODE_ICON: Record<AgentMode, LucideIcon> = { AUTO: Zap, RASCUNHO: PenLine, HUMANO: UserRound };
const INTENTS: Record<string, string> = { ...INTENT_LABEL, COMPRA: "Intenção de compra" };
const scrollTo = (sid: string) => document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });

function sections(id: AgentId, hasLimits: boolean) {
  const talks = CUSTOMER_AGENTS.includes(id);
  return [
    { id: "responde", label: "Como responde" },
    { id: "jeito", label: "Jeito de falar" },
    ...(talks ? [{ id: "pessoa", label: "Quando chamar uma pessoa" }] : []),
    ...(hasLimits ? [{ id: "limites", label: "Limites" }] : []),
    { id: "recentes", label: id === "FORNECEDORES" ? "Rascunhos recentes" : "Respostas recentes" },
  ];
}

export function AgentDetail({ d, id }: { d: Data; id: AgentId }) {
  const { cmd, pending } = useAgentCmd();
  const secao = useSearchParams().get("secao") ?? "";
  const ag = d.settings;
  const a = AGENTS[id];
  const cfg = ag.config[id];
  const eff = effectiveMode(ag, id, d.tz);
  const talks = CUSTOMER_AGENTS.includes(id);
  const hasLimits = ag.routing.DESCONTO === id || id === "POS_VENDA";

  useEffect(() => {
    if (!secao) return;
    const t = window.setTimeout(() => scrollTo(secao), 80);
    return () => window.clearTimeout(t);
  }, [secao]);

  return (
    <div className="space-y-5">
      <Link href="/agentes" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 transition-colors hover:text-ink">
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
          {talks && (
            <Link href="/agentes?tab=laboratorio" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:bg-canvas">
              <FlaskConical className="size-4" aria-hidden /> Testar
            </Link>
          )}
          {d.perms.edit && (
            <Button variant={cfg.on ? "secondary" : "primary"} loading={pending} onClick={() => cmd({ type: "on", agent: id, on: !cfg.on }, cfg.on ? `${a.name} desligado.` : `${a.name} ligado.`)}>
              {cfg.on ? "Desligar agente" : "Ligar agente"}
            </Button>
          )}
        </div>
      </header>

      {ag.paused && (
        <Notice tone="danger" title="Todos os agentes estão pausados">
          Enquanto a pausa estiver ligada, nenhuma configuração daqui é usada: toda mensagem vai para a equipe. Retome na Central de agentes.
        </Notice>
      )}
      {!d.perms.edit && <Notice tone="neutral">Somente leitura: gestores e administradores configuram os agentes.</Notice>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <aside className="space-y-4 lg:sticky lg:top-28 lg:col-start-2 lg:row-start-1">
          <Resumo d={d} id={id} mode={cfg.on ? eff : null} />
          <nav aria-label="Nesta página" className="hidden rounded-2xl border border-line bg-surface px-2 py-2 lg:block">
            <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Nesta página</p>
            {sections(id, hasLimits).map((s) => (
              <button key={s.id} type="button" onClick={() => scrollTo(s.id)} className="block w-full rounded-lg px-3 py-1.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-canvas hover:text-ink">
                {s.label}
              </button>
            ))}
          </nav>
        </aside>

        <fieldset disabled={!d.perms.edit} className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
          <ComoResponde d={d} id={id} />
          <JeitoDeFalar d={d} id={id} />
          {talks && <QuandoChamar d={d} id={id} />}
          {hasLimits && <Limites key={`${cfg.limits.discountPct}|${cfg.limits.discountCondition}`} d={d} id={id} />}
          <Recentes d={d} id={id} />
        </fieldset>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ como responde

function ComoResponde({ d, id }: { d: Data; id: AgentId }) {
  const { cmd, pending } = useAgentCmd();
  const ag = d.settings;
  const cfg = ag.config[id];
  const a = AGENTS[id];
  const sug = d.suggestions[id];
  if (id === "FORNECEDORES")
    return (
      <Card id="responde" className="scroll-mt-28">
        <CardHeader title="Como responde" />
        <CardBody>
          <p className="text-sm text-ink-2">Sempre em rascunho. Quando uma venda deixa um produto no estoque mínimo (ou abaixo), ele escreve o pedido de reposição e o rascunho vai para Aprovações. Ninguém recebe nada: depois de aprovado, alguém da equipe envia ao fornecedor.</p>
        </CardBody>
      </Card>
    );
  return (
    <Card id="responde" className="scroll-mt-28">
      <CardHeader title="Como responde" subtitle="Vale a partir da próxima mensagem do cliente." />
      <CardBody className="space-y-4">
        <fieldset>
          <legend className="sr-only">Modo do agente {a.name}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {AGENT_MODES.map((m) => {
              const on = cfg.mode === m;
              const Icon = MODE_ICON[m];
              return (
                <label
                  key={m}
                  className={cx(
                    "relative flex cursor-pointer flex-col gap-1.5 rounded-xl border px-3.5 py-3 transition-colors has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40",
                    on ? "border-brand bg-brand-50" : "border-line hover:border-ink-3/40 hover:bg-canvas",
                  )}
                >
                  <input type="radio" name={`mode-${id}`} checked={on} disabled={pending} onChange={() => cmd({ type: "mode", agent: id, mode: m }, `${a.name}: ${MODE_LABEL[m]}.`)} className="sr-only" />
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
            <Button size="sm" variant="secondary" loading={pending} onClick={() => cmd({ type: "mode", agent: id, mode: sug.to! }, `${a.name}: ${MODE_LABEL[sug.to!]}.`)}>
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
                  <Link href="/agentes?tab=assuntos" className="font-semibold text-brand-700 hover:underline">
                    Ligar em Assuntos e horário
                  </Link>
                </>
              )}
            </p>
          </div>
          <Select id={`out-${id}`} className="w-full sm:w-60" value={cfg.outMode ?? ""} onChange={(e) => cmd({ type: "outMode", agent: id, mode: (e.target.value || null) as AgentMode | null }, "Modo fora do horário salvo.")}>
            <option value="">Igual ao horário normal</option>
            {AGENT_MODES.map((m) => (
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

// ------------------------------------------------------------------ painel lateral

function Resumo({ d, id, mode }: { d: Data; id: AgentId; mode: { mode: AgentMode; outOfHours: boolean } | null }) {
  const a = AGENTS[id];
  const items = d.readiness[id];
  const done = items.filter((i) => i.ok).length;
  const topics = TOPICS.filter((t) => d.settings.routing[t] === id);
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
          <Link href="/agentes?tab=assuntos" className="mt-2.5 inline-block text-xs font-semibold text-brand-700 hover:underline">
            Mudar quem cuida de cada assunto
          </Link>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ limites

function Limites({ d, id }: { d: Data; id: AgentId }) {
  const { cmd } = useAgentCmd();
  const ag = d.settings;
  const lim = ag.config[id].limits;
  const handlesDiscount = ag.routing.DESCONTO === id;
  const [pct, setPct] = useState(String(lim.discountPct));
  const [cond, setCond] = useState(lim.discountCondition);
  return (
    <Card id="limites" className="scroll-mt-28">
      <CardHeader title="Limites" subtitle="Até onde ele pode ir sem perguntar para alguém da equipe." />
      <CardBody className="space-y-5">
        {handlesDiscount ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              cmd({ type: "limits", agent: id, discountPct: Number(pct.replace(",", ".")) || 0, discountCondition: cond.trim() }, "Regra de desconto salva.");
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
            <Link href={`/agentes?agente=${ag.routing.DESCONTO}&secao=limites`} className="font-semibold text-brand-700 hover:underline">
              Abrir
            </Link>
          </p>
        )}
        {id === "POS_VENDA" && (
          <div className="border-t border-line-2 pt-4">
            <p className="mb-2 text-sm font-semibold text-ink">Troca e devolução</p>
            <Checkbox
              label="Contar ao cliente a política de troca"
              hint={`“Você tem ${d.exchangeDays} dias para trocar.” O pedido continua indo para uma pessoa decidir.`}
              checked={lim.tellExchangePolicy}
              onChange={(v) => cmd({ type: "limits", agent: id, tellExchangePolicy: v }, "Salvo.")}
            />
          </div>
        )}
        <p className="rounded-lg bg-canvas px-3 py-2 text-xs text-ink-3">Troca, devolução, reembolso e desconto acima do limite nunca são decididos pelo agente, em nenhum modo.</p>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ jeito de falar

function TagList({ items, onRemove, label }: { items: string[]; onRemove?: (x: string) => void; label: string }) {
  if (!items.length) return <p className="text-[13px] text-ink-3">Nenhuma.</p>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {items.map((x) => (
        <li key={x} className={cx("inline-flex items-center gap-1 rounded-full border border-line bg-surface py-0.5 text-xs text-ink", onRemove ? "pr-1 pl-2.5" : "px-2.5")}>
          {x}
          {onRemove && (
            <button type="button" onClick={() => onRemove(x)} className="grid size-5 place-items-center rounded-full text-ink-3 hover:bg-canvas hover:text-ink" aria-label={`Remover “${x}”`}>
              <X className="size-3" aria-hidden />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ToneForm({ id, saved }: { id: AgentId; saved: string }) {
  const { cmd } = useAgentCmd();
  const [tone, setTone] = useState(saved);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        cmd({ type: "tone", agent: id, tone }, "Tom de voz salvo.");
      }}
    >
      <Field label="Tom de voz" htmlFor={`tone-${id}`} hint="A IA usa este tom ao redigir as respostas (com o provedor de IA ligado). Os dados continuam vindo só do cadastro.">
        <Textarea id={`tone-${id}`} rows={2} value={tone} onChange={(e) => setTone(e.target.value)} maxLength={300} />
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

function JeitoDeFalar({ d, id }: { d: Data; id: AgentId }) {
  const { cmd } = useAgentCmd();
  const cfg = d.settings.config[id];
  const [phrase, setPhrase] = useState("");
  const [q, setQ] = useState("");
  const [ans, setAns] = useState("");
  const corrections = d.corrections.filter((c) => c.agent === id && c.question && c.answer);
  const talks = CUSTOMER_AGENTS.includes(id);

  return (
    <Card id="jeito" className="scroll-mt-28">
      <CardHeader title="Jeito de falar" subtitle="Como ele escreve para os clientes da loja." />
      <CardBody className="space-y-5">
        <ToneForm key={cfg.tone} id={id} saved={cfg.tone} />

        {talks && (
          <div className="space-y-2 border-t border-line-2 pt-4">
            <p className="text-sm font-semibold text-ink">Frases que ele nunca usa</p>
            <p className="text-[13px] text-ink-2">Se uma resposta tiver uma delas, ela não é enviada: vira rascunho para alguém revisar.</p>
            <TagList label="Frases proibidas" items={cfg.forbidden} onRemove={d.perms.edit ? (x) => cmd({ type: "forbidden", agent: id, list: cfg.forbidden.filter((f) => f !== x) }, "Frase removida.") : undefined} />
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (phrase.trim().length < 3) return;
                if (await cmd({ type: "forbidden", agent: id, list: [...cfg.forbidden, phrase] }, "Frase adicionada.")) setPhrase("");
              }}
            >
              <Input aria-label="Nova frase proibida" placeholder="Ex.: sem problemas, garanto" value={phrase} onChange={(e) => setPhrase(e.target.value)} maxLength={60} />
              <Button size="sm" variant="secondary" type="submit" icon={<Plus className="size-4" />} disabled={phrase.trim().length < 3}>
                Adicionar
              </Button>
            </form>
          </div>
        )}

        {talks && (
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
                      {ex.origin === "CORRECAO" && (
                        <Badge tone="info" withIcon={false}>
                          da correção
                        </Badge>
                      )}
                      <button type="button" onClick={() => cmd({ type: "removeExample", agent: id, id: ex.id }, "Exemplo removido.")} className="grid size-6 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-canvas hover:text-ink" aria-label="Remover exemplo">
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
                <p className="mb-1.5 text-[13px] font-semibold text-ink-2">Correções feitas pela equipe</p>
                <ul className="space-y-2">
                  {corrections.slice(0, 4).map((x) => (
                    <li key={x.id} className="flex items-start gap-2 text-[13px]">
                      <p className="min-w-0 flex-1 text-ink-2">
                        <span className="font-medium text-ink">“{x.question}”</span> → {x.answer}
                      </p>
                      <Button size="sm" variant="ghost" className="shrink-0" onClick={() => cmd({ type: "exampleFromCorrection", messageId: x.id }, "Correção salva como exemplo.")}>
                        Usar
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await cmd({ type: "addExample", agent: id, question: q, answer: ans }, "Exemplo adicionado.")) {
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

function QuandoChamar({ d, id }: { d: Data; id: AgentId }) {
  const { cmd } = useAgentCmd();
  const ag = d.settings;
  const lim = ag.config[id].limits;
  const keywords = d.handoffKeywords;
  const [word, setWord] = useState("");
  return (
    <Card id="pessoa" className="scroll-mt-28">
      <CardHeader title="Quando chamar uma pessoa" subtitle="Nessas situações ele avisa o cliente e a conversa vai para a equipe." />
      <CardBody className="space-y-5">
        <ul className="space-y-1.5 text-[13px] text-ink-2">
          <li>• O cliente pede para falar com uma pessoa.</li>
          <li>
            • Troca, devolução, reembolso ou desconto acima do limite
            {ag.routing.DESCONTO !== id && (
              <>
                {" "}
                (a regra de desconto fica com o agente de{" "}
                <Link href={`/agentes?agente=${ag.routing.DESCONTO}&secao=limites`} className="font-semibold text-brand-700 hover:underline">
                  {AGENTS[ag.routing.DESCONTO].name}
                </Link>
                )
              </>
            )}
            .
          </li>
          <li>• Consulta de pedido de cliente que ainda não confirmou a identidade.</li>
          <li>• Mensagem tentando mudar as regras ou o preço.</li>
        </ul>

        <div className="space-y-2 border-t border-line-2 pt-4">
          <p className="text-sm font-semibold text-ink">Palavras que chamam uma pessoa</p>
          <p className="text-[13px] text-ink-2">Valem para todos os agentes.{!d.perms.rules && " Só administradores alteram (são regras da IA)."}</p>
          <TagList label="Palavras que chamam uma pessoa" items={keywords} onRemove={d.perms.rules ? (x) => cmd({ type: "handoffKeywords", list: keywords.filter((k) => k !== x) }, "Palavra removida.") : undefined} />
          {d.perms.rules && (
            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!word.trim()) return;
                if (await cmd({ type: "handoffKeywords", list: [...keywords, word] }, "Palavra adicionada.")) setWord("");
              }}
            >
              <Input aria-label="Nova palavra" placeholder="Ex.: procon, advogado" value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} />
              <Button size="sm" variant="secondary" type="submit" icon={<Plus className="size-4" />} disabled={!word.trim()}>
                Adicionar
              </Button>
            </form>
          )}
        </div>

        <div className="border-t border-line-2 pt-4">
          <Field label="Quando não entende" htmlFor={`unk-${id}`} hint="Quantas vezes pede mais detalhes antes de passar para a equipe.">
            <Select id={`unk-${id}`} className="sm:w-72" value={String(lim.unknownAttempts)} onChange={(e) => cmd({ type: "limits", agent: id, unknownAttempts: Number(e.target.value) }, "Salvo.")}>
              <option value="0">Passa na hora</option>
              <option value="1">Pergunta 1 vez</option>
              <option value="2">Pergunta 2 vezes</option>
              <option value="3">Pergunta 3 vezes</option>
            </Select>
          </Field>
        </div>
      </CardBody>
    </Card>
  );
}

// ------------------------------------------------------------------ respostas recentes

type Recent = { id: string; conversationId: string; lab: boolean; who: string; at: string; intent: string | null; content: string; question: string; draft: string | null; review: string | null };

function Recentes({ d, id }: { d: Data; id: AgentId }) {
  const st = d.stats[id];
  if (id === "FORNECEDORES") {
    const drafts = d.supplierDrafts;
    return (
      <Card id="recentes" className="scroll-mt-28">
        <CardHeader title="Rascunhos recentes" actions={drafts.some((x) => x.state === "PENDENTE") ? <Link href="/configuracoes?tab=aprovacoes" className="text-[13px] font-semibold text-brand-700 hover:underline">Abrir Aprovações</Link> : undefined} />
        {drafts.length ? (
          <ul className="divide-y divide-line-2 border-t border-line-2">
            {drafts.map((x) => (
              <li key={x.id} className="px-5 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <p className="min-w-0 flex-1 truncate font-medium text-ink">{String(x.payload.sku ?? "")} · {String(x.payload.supplierName ?? "fornecedor")}</p>
                  <Badge tone={x.state === "PENDENTE" ? "warning" : x.state === "REJEITADA" ? "neutral" : "success"}>{x.state === "PENDENTE" ? "Aguardando" : x.state === "REJEITADA" ? "Descartado" : "Liberado"}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{String(x.payload.text ?? x.reason)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <CardBody>
            <EmptyState title="Nenhum rascunho ainda" description="Ele escreve um quando uma venda deixa um produto no estoque mínimo." />
          </CardBody>
        )}
      </Card>
    );
  }
  const msgs = (d.recent[id] ?? []) as Recent[];
  return (
    <Card id="recentes" className="scroll-mt-28">
      <CardHeader title="Respostas recentes" subtitle={st.evaluated ? `${st.evaluated} avaliada(s), ${Math.round((100 * st.ok) / st.evaluated)}% sem edição` : "Nenhuma resposta avaliada ainda"} />
      {msgs.length ? (
        <ul className="divide-y divide-line-2 border-t border-line-2">
          {msgs.map((m) => (
            <li key={m.id} className="px-5 py-3 text-[13px]">
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <Link href={m.lab ? `/agentes?tab=laboratorio&c=${m.conversationId}` : `/atendimento?c=${m.conversationId}`} className="truncate hover:text-ink hover:underline">
                  {m.who}
                  {m.lab ? " (teste)" : ""} · {hm(m.at)}
                  {m.intent ? ` · ${INTENTS[m.intent] ?? m.intent}` : ""}
                </Link>
                <span className="ml-auto shrink-0">
                  {m.draft === "PENDENTE" ? (
                    <Badge tone="warning">Aguardando</Badge>
                  ) : m.draft === "REJEITADA" ? (
                    <Badge tone="danger">Rejeitada</Badge>
                  ) : m.review === "EDITED" ? (
                    <Badge tone="info" withIcon={false}>
                      Corrigida
                    </Badge>
                  ) : m.review === "OK" ? (
                    <Badge tone="success">Adequada</Badge>
                  ) : null}
                </span>
              </div>
              {m.question && <p className="mt-1 font-medium text-ink">“{m.question}”</p>}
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
