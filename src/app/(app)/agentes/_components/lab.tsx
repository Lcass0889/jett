"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BotMessageSquare, ChevronDown, Clock, Hand, MessagesSquare, Pencil, Play, Plus, Send, ShieldAlert, ThumbsUp, Trash2, UserRound } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, ConfirmDialog, EmptyState, Notice, Select, Textarea, cx } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { INTENT_LABEL } from "@/lib/ai-intents";
import { AGENTS, LAB_SUGGESTIONS, type AgentId, type HoursSimulation } from "@/lib/agents";
import { useAssistant } from "@/components/shell/RealShell";
import { useArrivals } from "@/components/use-arrivals";
import { AgentChip, ICON, hm, useAgentCmd, useSetQuery, type Data } from "./shared";

type Any = any; // conversa serializada do servidor (mesmo formato do Atendimento)
const INTENTS: Record<string, string> = { ...INTENT_LABEL, COMPRA: "Intenção de compra", HUMANO: "Passou para uma pessoa" };
export type LabItem = { id: string; subject: string; status: string; updatedAt: string | Date; messages: number };

export function Laboratorio({ d, labs, conv, pendingCount }: { d: Data; labs: LabItem[]; conv: Any | null; pendingCount: number }) {
  const { run, pending } = useAction();
  const setQuery = useSetQuery();
  const [simulate, setSimulate] = useState<HoursSimulation>("AGORA");
  const [confirmClear, setConfirmClear] = useState(false);
  const create = async () => {
    const r = await run(() => api<{ id: string }>("/api/agents/lab", { method: "POST" }), undefined, { refresh: false });
    if (r) setQuery({ c: r.id });
  };

  if (!conv)
    return (
      <Card>
        <CardBody>
          <EmptyState
            icon={<BotMessageSquare className="size-6" />}
            title="Teste os agentes antes de colocar para clientes"
            description="Você escreve como se fosse um cliente e vê qual agente responde, por quê, com quais dados da loja, e o que vai para aprovação. As respostas usam a mesma IA e as mesmas regras do atendimento real, mas nada chega a clientes nem entra nos indicadores."
            action={
              <Button icon={<Plus className="size-4" />} loading={pending} onClick={create}>
                Começar uma conversa de teste
              </Button>
            }
          />
        </CardBody>
      </Card>
    );

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <LabChat d={d} conv={conv} simulate={simulate} />
      <div className="min-w-0 space-y-4">
        <Intervencao conv={conv} pendingCount={pendingCount} />
        {d.settings.hours.enabled && (
          <Card>
            <CardHeader title="Horário de atendimento" subtitle="Teste o modo de fora do horário sem esperar o relógio. Vale só aqui no laboratório." icon={<Clock className="size-4" />} />
            <CardBody className="space-y-2">
              <label htmlFor="lab-sim" className="block text-[13px] font-semibold text-ink-2">
                Responder como se fosse
              </label>
              <Select id="lab-sim" value={simulate} onChange={(e) => setSimulate(e.target.value as HoursSimulation)}>
                <option value="AGORA">Agora ({d.insideNow ? "dentro" : "fora"} do horário)</option>
                <option value="DENTRO">Dentro do horário</option>
                <option value="FORA">Fora do horário</option>
              </Select>
            </CardBody>
          </Card>
        )}
        <Card>
          <CardHeader
            title="Conversas de teste"
            subtitle="Cada uma tem seu próprio histórico e contexto."
            icon={<MessagesSquare className="size-4" />}
            actions={
              <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} loading={pending} onClick={create}>
                Nova
              </Button>
            }
          />
          <ul className="max-h-64 divide-y divide-line-2 overflow-y-auto scroll-thin">
            {labs.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setQuery({ c: c.id })}
                  aria-current={c.id === conv.id ? "true" : undefined}
                  className={cx("block w-full px-5 py-2.5 text-left transition-colors hover:bg-canvas", c.id === conv.id && "bg-brand-50/60")}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
                    {c.subject}
                    <span className="text-xs font-normal text-ink-3">{hm(c.updatedAt)}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-3">
                    {c.messages} mensagem(ns) · {c.status === "AI" ? "com os agentes" : c.status === "RESOLVED" ? "encerrada" : "com a equipe"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {d.perms.edit && (
            <CardBody className="border-t border-line-2 py-3">
              <button type="button" onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-3 hover:text-bad">
                <Trash2 className="size-3.5" aria-hidden /> Apagar todas as conversas de teste
              </button>
            </CardBody>
          )}
        </Card>
      </div>
      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Apagar as conversas de teste?"
        description="Apaga todas as conversas do laboratório e descarta os itens de Aprovações ligados a elas. Exemplos já salvos nos agentes continuam. Não dá para desfazer."
        confirmLabel="Apagar"
        danger
        onConfirm={async () => {
          const r = await run(() => api<{ removed: number }>("/api/agents/lab", { method: "DELETE" }), (x) => `${x.removed} conversa(s) de teste apagada(s).`, { refresh: false });
          setConfirmClear(false);
          if (r) setQuery({ c: null });
        }}
      />
    </div>
  );
}

function LabChat({ d, conv, simulate }: { d: Data; conv: Any; simulate: HoursSimulation }) {
  const { run, pending } = useAction();
  const { modeLabel } = useAssistant();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const isNew = useArrivals(conv.id, (conv.messages as Any[]).map((m) => m.id));
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [conv.messages.length]);
  const send = async (t: string) => {
    if (!t.trim() || pending) return;
    const r = await run(() => api<{ replied: boolean; draft?: boolean; handoff?: string | null }>(`/api/agents/lab/${conv.id}`, { body: { content: t, simulate } }), (x) =>
      !x.replied ? "Mensagem registrada: os agentes não respondem enquanto há uma pessoa na conversa." : x.draft ? "O agente escreveu um rascunho: vai para Aprovações." : x.handoff ? "Passou para uma pessoa da equipe." : null,
    );
    if (r) setText("");
  };
  const lastAgent = [...(conv.messages as Any[])].reverse().find((m) => m.authorType === "AI" && m.meta?.agent)?.meta.agent as AgentId | undefined;
  const status = conv.status === "AI" ? { label: "Automação ativa", tone: "success" as const } : conv.status === "HUMAN" ? { label: "Com pessoa da loja", tone: "info" as const } : conv.status === "RESOLVED" ? { label: "Encerrada", tone: "neutral" as const } : { label: "Aguardando pessoa da loja", tone: "warning" as const };

  return (
    <Card className="flex min-h-[620px] flex-col xl:h-[calc(100vh-230px)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-2 px-4 py-3">
        <span className="grid size-9 place-items-center rounded-full bg-line-2 text-ink-2" aria-hidden>
          <UserRound className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
            {conv.subject}
            <Badge tone="warning" withIcon={false}>
              Teste
            </Badge>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
            {lastAgent ? (
              <>
                Agente atual: <AgentChip id={lastAgent} small />
              </>
            ) : (
              "Nenhum agente respondeu ainda"
            )}
          </p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      {d.settings.paused && <div className="border-b border-red-200 bg-bad-50 px-4 py-2 text-xs font-medium text-bad">Agentes pausados pela loja: as próximas mensagens vão direto para a equipe.</div>}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/50 p-4 scroll-thin" aria-live="polite">
        {conv.messages.length === 0 && <p className="mx-auto max-w-md pt-10 text-center text-sm text-ink-3">Escreva como se fosse um cliente, ou use uma das sugestões abaixo.</p>}
        {(conv.messages as Any[]).map((m) => (
          <LabMessage key={m.id} d={d} conv={conv} m={m} fresh={isNew(m.id)} />
        ))}
        <div ref={end} />
      </div>

      <div className="border-t border-line-2 p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scroll-thin" role="list" aria-label="Sugestões de mensagem">
          {LAB_SUGGESTIONS.map((ex) => (
            <button key={ex} type="button" role="listitem" disabled={pending} onClick={() => send(ex)} className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2 transition-colors hover:border-brand/40 hover:text-ink disabled:opacity-60">
              {ex}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex items-end gap-2"
        >
          <label htmlFor="lab-msg" className="sr-only">
            Mensagem do cliente de teste
          </label>
          <Textarea
            id="lab-msg"
            rows={2}
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={conv.status === "AI" ? "Escreva como o cliente (Enter envia, Shift+Enter quebra a linha)" : "Escreva como o cliente: a mensagem fica registrada, mas os agentes não respondem enquanto há uma pessoa na conversa"}
            className="min-h-11 resize-none"
          />
          <Button type="submit" icon={<Send className="size-4" />} loading={pending} disabled={!text.trim()}>
            <span className="hidden sm:inline">Enviar</span>
          </Button>
        </form>
        <p className="mt-1.5 text-[11px] text-ink-3">{modeLabel} · mesmos dados e regras do atendimento real. Nada é enviado a clientes.</p>
      </div>
    </Card>
  );
}

function LabMessage({ d, conv, m, fresh }: { d: Data; conv: Any; m: Any; fresh: boolean }) {
  if (m.authorType === "SYSTEM")
    return (
      <p className={cx("mx-auto max-w-[90%] rounded-full bg-line-2 px-3 py-1 text-center text-xs text-ink-3", fresh && "v2-msg-in")}>
        {m.content} · {hm(m.createdAt)}
      </p>
    );
  if (m.authorType === "CUSTOMER")
    return (
      <div className={cx("flex flex-col items-end", fresh && "v2-msg-in")}>
        <p className="mb-0.5 text-[11px] text-ink-3">
          {conv.subject} · {hm(m.createdAt)}
        </p>
        <p className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-sidebar px-3.5 py-2.5 text-sm text-white">{m.content}</p>
        {m.meta?.flags?.includes("INJECAO") && (
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-bad">
            <ShieldAlert className="size-3.5" aria-hidden /> Tentativa de manipulação ignorada: valem os dados cadastrados da loja
          </p>
        )}
      </div>
    );
  if (m.authorType === "AGENT")
    return (
      <div className={cx("flex gap-2", fresh && "v2-msg-in")}>
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-ok-50 text-ok" aria-hidden>
          <UserRound className="size-4" />
        </span>
        <div className="min-w-0 max-w-[80%]">
          <p className="mb-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
            <Badge tone="success" withIcon={false}>
              Pessoa da loja
            </Badge>
            {(m.authorId && conv.userNames?.[m.authorId]) ?? "Atendente"} · {hm(m.createdAt)}
          </p>
          <p className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm border border-green-200 bg-ok-50 px-3.5 py-2.5 text-sm text-ink">{m.content}</p>
        </div>
      </div>
    );
  const agent: AgentId = m.meta?.agent ?? "ATENDIMENTO";
  const a = AGENTS[agent];
  const Icon = ICON[agent];
  const draft = m.meta?.draft as string | undefined;
  return (
    <div className={cx("flex gap-2", fresh && "v2-msg-in")}>
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full" style={{ background: a.soft, color: a.color }} aria-hidden>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 max-w-[85%]">
        <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
          {m.meta?.agent ? <AgentChip id={agent} small /> : <span className="font-semibold">IA</span>}
          {m.meta?.transferredFrom && <span className="rounded-full bg-line-2 px-2 py-0.5 font-medium text-ink-2">transferido de {AGENTS[m.meta.transferredFrom as AgentId].name}</span>}
          {draft === "PENDENTE" && <span className="rounded-full bg-warn-50 px-2 py-0.5 font-semibold text-warn">Rascunho · aguardando aprovação (não enviado)</span>}
          {draft === "REJEITADA" && <span className="rounded-full bg-bad-50 px-2 py-0.5 font-semibold text-bad">Rejeitada · não enviada</span>}
          <span>{hm(m.createdAt)}</span>
        </p>
        <div
          className={cx(
            "rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm text-ink",
            draft === "PENDENTE" ? "border border-dashed border-amber-300 bg-warn-50/60" : draft === "REJEITADA" ? "border border-red-200 bg-bad-50/40 text-ink-3" : "border border-line bg-surface",
          )}
        >
          <p className={cx("whitespace-pre-wrap break-words leading-relaxed", draft === "REJEITADA" && "line-through")}>{m.content}</p>
          <LabNotes d={d} conv={conv} m={m} agent={agent} />
        </div>
      </div>
    </div>
  );
}

/** Rodapé de cada resposta: por que respondeu assim, avaliação e correção. Só a equipe vê. */
function LabNotes({ d, conv, m, agent }: { d: Data; conv: Any; m: Any; agent: AgentId }) {
  const { run } = useAction();
  const { cmd } = useAgentCmd();
  const [open, setOpen] = useState(false);
  const [fix, setFix] = useState<string | null>(null);
  const meta = m.meta ?? {};
  const r = meta.review as { status: "OK" | "EDITED"; by: string; at: string; suggested?: string } | undefined;
  const review = (suggested: string | null, msg: string) => run(() => api(`/api/conversations/${conv.id}/messages/${m.id}/review`, { body: { suggested } }), msg);
  const fixed = (meta.original ? m.content : r?.suggested) ?? "";
  const saved = !!fixed && d.settings.config[agent].examples.some((x) => x.answer === fixed);
  return (
    <div className="mt-2 border-t border-line-2 pt-1.5 text-[12px] text-ink-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
          Por que esta resposta?
          <ChevronDown className={cx("size-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
        {meta.why?.missing?.length ? <span className="font-medium text-warn">faltou cadastro</span> : null}
        <span className="ml-auto flex items-center gap-2">
          {meta.draft === "PENDENTE" ? (
            <Link href="/configuracoes?tab=aprovacoes" className="font-medium text-warn hover:underline">
              Revisar em Aprovações
            </Link>
          ) : r ? (
            <span className={cx("inline-flex items-center gap-1 font-medium", r.status === "OK" ? "text-ok" : "text-warn")}>
              {r.status === "OK" ? <ThumbsUp className="size-3.5" aria-hidden /> : <Pencil className="size-3.5" aria-hidden />}
              {r.status === "OK" ? "Adequada" : "Corrigida"} · {r.by.split(" ")[0]}, {hm(r.at)}
            </span>
          ) : fix === null && meta.draft !== "REJEITADA" ? (
            <>
              <button type="button" onClick={() => review(null, "Resposta marcada como adequada.")} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-ink-2 hover:bg-canvas hover:text-ok">
                <ThumbsUp className="size-3.5" aria-hidden /> Está adequada
              </button>
              <button type="button" onClick={() => setFix(m.content)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-ink-2 hover:bg-canvas hover:text-ink">
                <Pencil className="size-3.5" aria-hidden /> Corrigir
              </button>
            </>
          ) : null}
        </span>
      </div>

      {open && (
        <dl className="v2-fade-in mt-2 space-y-1.5 rounded-lg bg-canvas p-2.5 leading-snug">
          <div>
            <dt className="inline font-semibold text-ink-2">O que o cliente quer: </dt>
            <dd className="inline">{meta.intent ? INTENTS[meta.intent] ?? meta.intent : "—"}</dd>
          </div>
          {meta.route && (
            <div>
              <dt className="inline font-semibold text-ink-2">Por que este agente: </dt>
              <dd className="inline">{meta.route}</dd>
            </div>
          )}
          {meta.why?.reason && (
            <div>
              <dt className="inline font-semibold text-ink-2">Por que respondeu assim: </dt>
              <dd className="inline">{meta.why.reason}</dd>
            </div>
          )}
          <div>
            <dt className="inline font-semibold text-ink-2">Dados da loja usados: </dt>
            <dd className="inline">
              {m.sourceRefs?.length
                ? (m.sourceRefs as { type: string; label: string; href?: string }[]).map((src, i) => (
                    <span key={i}>
                      {i > 0 && " · "}
                      {src.href ? (
                        <Link href={src.href} className="text-brand-700 underline-offset-2 hover:underline">
                          {src.type}: {src.label}
                        </Link>
                      ) : (
                        `${src.type}: ${src.label}`
                      )}
                    </span>
                  ))
                : "nenhum (mensagem padrão ou encaminhamento)"}
            </dd>
          </div>
          {(meta.why?.missing as string[] | undefined)?.map((x) => (
            <div key={x} className="font-medium text-warn">
              Faltou no cadastro: {x}.
            </div>
          ))}
          {meta.injection && <div className="font-medium text-bad">O cliente tentou mudar as regras por mensagem; o agente ignorou e seguiu o cadastro.</div>}
        </dl>
      )}

      {meta.original && (
        <div className="mt-2 rounded-lg border border-line bg-canvas p-2.5 text-ink-2">
          <p className="font-semibold text-ink-3">Texto original do agente</p>
          <p className="mt-0.5 whitespace-pre-wrap">{meta.original}</p>
        </div>
      )}
      {!meta.original && r?.status === "EDITED" && r.suggested && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-warn-50 p-2.5 text-ink-2">
          <p className="font-semibold text-warn">Como deveria ter respondido (equipe)</p>
          <p className="mt-0.5 whitespace-pre-wrap">{r.suggested}</p>
        </div>
      )}
      {fixed &&
        agent !== "FORNECEDORES" &&
        (saved ? (
          <p className="mt-1.5 text-[11px] font-medium text-ok">
            Virou exemplo do agente {AGENTS[agent].name}.{" "}
            <Link href={`/agentes?agente=${agent}&secao=jeito`} className="underline underline-offset-2">
              Ver exemplos
            </Link>
          </p>
        ) : d.perms.edit ? (
          <button type="button" onClick={() => cmd({ type: "exampleFromCorrection", messageId: m.id }, `Exemplo salvo em ${AGENTS[agent].name}.`)} className="mt-1.5 text-[11px] font-semibold text-brand-700 hover:underline">
            Usar como exemplo para o agente {AGENTS[agent].name}
          </button>
        ) : null)}

      {fix !== null && (
        <form
          className="mt-2 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const t = fix.trim();
            if (await review(t === m.content.trim() ? null : t, t === m.content.trim() ? "Resposta marcada como adequada." : "Correção registrada.")) setFix(null);
          }}
        >
          <label htmlFor={`fix-${m.id}`} className="block font-semibold text-ink-2">
            Como o agente deveria ter respondido
          </label>
          <Textarea id={`fix-${m.id}`} rows={3} value={fix} onChange={(e) => setFix(e.target.value)} className="text-[13px]" />
          <p className="text-[11px]">Salvar sem mudar nada conta como “adequada”. A correção fica registrada para medir e melhorar as respostas.</p>
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" type="button" onClick={() => setFix(null)}>
              Cancelar
            </Button>
            <Button size="sm" type="submit">
              Salvar correção
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function Intervencao({ conv, pendingCount }: { conv: Any; pendingCount: number }) {
  const { run, pending } = useAction();
  const [reply, setReply] = useState("");
  const act = (action: string, extra: Record<string, string>, msg: string) => run(() => api(`/api/conversations/${conv.id}/actions`, { body: { action, ...extra } }), msg);
  return (
    <Card>
      <CardHeader title="Intervenção humana" subtitle="Assuma quando quiser: os agentes param de responder até você devolver." icon={<Hand className="size-4" />} />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {conv.status !== "HUMAN" && (
            <Button size="sm" variant="secondary" icon={<Hand className="size-4" />} loading={pending} onClick={() => act("assumir", {}, "Você assumiu a conversa.")}>
              Assumir conversa
            </Button>
          )}
          {conv.status !== "AI" && (
            <Button size="sm" variant="secondary" icon={<Play className="size-4" />} loading={pending} onClick={() => act("devolver", {}, "Automação retomada.")}>
              Devolver aos agentes
            </Button>
          )}
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act("responder", { content: reply }, "Resposta enviada como pessoa da loja.")) setReply("");
          }}
          className="space-y-2"
        >
          <label htmlFor="lab-human" className="block text-[13px] font-semibold text-ink-2">
            Responder como pessoa da loja
          </label>
          <Textarea id="lab-human" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Sua resposta entra na conversa (e você assume o atendimento)" />
          <div className="flex justify-end">
            <Button size="sm" type="submit" loading={pending} disabled={!reply.trim()}>
              Responder
            </Button>
          </div>
        </form>
        {pendingCount > 0 && (
          <Notice tone="warning">
            {pendingCount} item(ns) desta conversa esperando decisão.{" "}
            <Link href="/configuracoes?tab=aprovacoes" className="font-semibold underline underline-offset-2">
              Abrir Aprovações
            </Link>
          </Notice>
        )}
      </CardBody>
    </Card>
  );
}
