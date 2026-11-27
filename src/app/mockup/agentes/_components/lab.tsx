"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BotMessageSquare, ChevronDown, Clock, Hand, MessagesSquare, PackageCheck, Pencil, Play, Plus, Send, ShieldAlert, ThumbsUp, UserRound } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Notice, Select, Textarea, cx } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam, useSetQuery } from "@/mockup/hooks";
import { B } from "@/mockup/base";
import { useArrivals } from "@/mockup/motion";
import {
  AGENTS,
  AGENT_INTENT_LABEL,
  LAB_SUGGESTIONS,
  exampleFromCorrection,
  labCustomerMessage,
  labHumanReply,
  labPendingApprovals,
  labResume,
  labReview,
  labTakeOver,
  newLabConversation,
  readAgents,
  setActiveLab,
  setSimulate,
  withinHours,
} from "@/mockup/agents";
import type { MLabConversation, MMessage } from "@/mockup/types";
import { AgentChip, ICON, hm } from "./shared";

// ------------------------------------------------------------------ Laboratório de testes

export function Laboratorio() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const [cParam] = useQueryParam("c", "");
  const setQuery = useSetQuery();
  const conv = ag.lab.find((c) => c.id === cParam) ?? ag.lab.find((c) => c.id === ag.activeLabId) ?? ag.lab[0] ?? null;
  const open = (id: string) => {
    run((d) => setActiveLab(d, id));
    setQuery({ c: id });
  };
  const create = () => {
    const id = run((d) => newLabConversation(d));
    if (id) setQuery({ c: id });
  };

  if (!conv)
    return (
      <Card>
        <CardBody>
          <EmptyState
            icon={<BotMessageSquare className="size-6" />}
            title="Teste os agentes antes de colocar para clientes"
            description="Você escreve como se fosse um cliente e vê qual agente responde, por quê, com quais dados da loja, e o que vai para aprovação. Nada aqui chega a clientes de verdade nem entra nos indicadores da loja."
            action={
              <Button icon={<Plus className="size-4" />} onClick={create}>
                Começar uma conversa de teste
              </Button>
            }
          />
        </CardBody>
      </Card>
    );

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <LabChat conv={conv} />
      <div className="space-y-4">
        <Intervencao conv={conv} />
        <HorarioTeste />
        <Conversas activeId={conv.id} onOpen={open} onCreate={create} />
        <PedidosTeste conv={conv} />
      </div>
    </div>
  );
}

function LabChat({ conv }: { conv: MLabConversation }) {
  const { state, run } = useMock();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const isNew = useArrivals(conv.id, conv.messages.map((m) => m.id));
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [conv.messages.length]);
  const send = (t: string) => {
    if (!t.trim()) return;
    if (run((d) => (labCustomerMessage(d, conv.id, t), true))) setText("");
  };
  const status = conv.status === "AI" ? { label: "Automação ativa", tone: "success" as const } : conv.status === "HUMAN" ? { label: "Com pessoa da loja", tone: "info" as const } : { label: "Aguardando pessoa da loja", tone: "warning" as const };

  return (
    <Card className="flex min-h-[620px] flex-col xl:h-[calc(100vh-230px)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-2 px-4 py-3">
        <span className="grid size-9 place-items-center rounded-full bg-line-2 text-ink-2" aria-hidden>
          <UserRound className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
            {conv.lab.customerName}
            <Badge tone="warning" withIcon={false}>
              Teste
            </Badge>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">{conv.lab.agent ? <>Agente atual: <AgentChip id={conv.lab.agent} small /></> : "Nenhum agente respondeu ainda"}</p>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      {readAgents(state).paused && (
        <div className="border-b border-red-200 bg-bad-50 px-4 py-2 text-xs font-medium text-bad">Agentes pausados pela loja: as próximas mensagens vão direto para a equipe.</div>
      )}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-canvas/50 p-4 scroll-thin" aria-live="polite">
        {conv.messages.length === 0 && <p className="mx-auto max-w-md pt-10 text-center text-sm text-ink-3">Escreva como se fosse um cliente, ou use uma das sugestões abaixo.</p>}
        {conv.messages.map((m) => (
          <LabMessage key={m.id} conv={conv} m={m} fresh={isNew(m.id)} />
        ))}
        <div ref={end} />
      </div>

      <div className="border-t border-line-2 p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scroll-thin" role="list" aria-label="Sugestões de mensagem">
          {LAB_SUGGESTIONS.map((ex) => (
            <button key={ex} type="button" role="listitem" onClick={() => send(ex)} className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-2 transition-colors hover:border-brand/40 hover:text-ink">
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
            Mensagem do cliente simulado
          </label>
          <Textarea
            id="lab-msg"
            rows={2}
            value={text}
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
          <Button type="submit" icon={<Send className="size-4" />} disabled={!text.trim()}>
            <span className="hidden sm:inline">Enviar</span>
          </Button>
        </form>
        <p className="mt-1.5 text-[11px] text-ink-3">
          {state.settings.company.displayName || state.org.name} · respostas da IA simulada com os dados da loja de demonstração. Nada é enviado a clientes.
        </p>
      </div>
    </Card>
  );
}

function LabMessage({ conv, m, fresh }: { conv: MLabConversation; m: MMessage; fresh: boolean }) {
  if (m.author === "SYSTEM")
    return (
      <p className={cx("mx-auto max-w-[90%] rounded-full bg-line-2 px-3 py-1 text-center text-xs text-ink-3", fresh && "v2-msg-in")}>
        {m.content} · {hm(m.at)}
      </p>
    );
  if (m.author === "CUSTOMER")
    return (
      <div className={cx("flex flex-col items-end", fresh && "v2-msg-in")}>
        <p className="mb-0.5 text-[11px] text-ink-3">
          {conv.lab.customerName} · {hm(m.at)}
        </p>
        <p className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-sidebar px-3.5 py-2.5 text-sm text-white">{m.content}</p>
        {m.flags?.includes("INJECAO") && (
          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-bad">
            <ShieldAlert className="size-3.5" aria-hidden /> Tentativa de manipulação ignorada: valem os dados cadastrados da loja
          </p>
        )}
      </div>
    );
  if (m.author === "AGENT")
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
            {m.authorName} · {hm(m.at)}
          </p>
          <p className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm border border-green-200 bg-ok-50 px-3.5 py-2.5 text-sm text-ink">{m.content}</p>
        </div>
      </div>
    );
  // resposta de agente
  const agent = m.agent ?? "ATENDIMENTO";
  const a = AGENTS[agent];
  const Icon = ICON[agent];
  return (
    <div className={cx("flex gap-2", fresh && "v2-msg-in")}>
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full" style={{ background: a.soft, color: a.color }} aria-hidden>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 max-w-[85%]">
        <p className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
          <AgentChip id={agent} small />
          {m.transferredFrom && <span className="rounded-full bg-line-2 px-2 py-0.5 font-medium text-ink-2">transferido de {AGENTS[m.transferredFrom].name}</span>}
          {m.draft === "PENDENTE" && <span className="rounded-full bg-warn-50 px-2 py-0.5 font-semibold text-warn">Rascunho · aguardando aprovação (não enviado)</span>}
          {m.draft === "REJEITADA" && <span className="rounded-full bg-bad-50 px-2 py-0.5 font-semibold text-bad">Rejeitada · não enviada</span>}
          <span className="rounded-full border border-line px-2 py-0.5">IA simulada</span>
          <span>{hm(m.at)}</span>
        </p>
        <div
          className={cx(
            "rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-sm text-ink",
            m.draft === "PENDENTE" ? "border border-dashed border-amber-300 bg-warn-50/60" : m.draft === "REJEITADA" ? "border border-red-200 bg-bad-50/40 text-ink-3 line-through" : "border border-line bg-surface",
          )}
        >
          <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
          <LabNotes conv={conv} m={m} />
        </div>
      </div>
    </div>
  );
}

/** Rodapé de cada resposta de agente: por que respondeu assim, avaliação e correção. Só a equipe vê. */
function LabNotes({ conv, m }: { conv: MLabConversation; m: MMessage }) {
  const { run } = useMock();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const r = m.review;
  const pendingDraft = m.draft === "PENDENTE";
  return (
    <div className="mt-2 border-t border-line-2 pt-1.5 text-[12px] text-ink-3 [text-decoration:none]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
          Por que esta resposta?
          <ChevronDown className={cx("size-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden />
        </button>
        {m.why?.missing?.length ? <span className="font-medium text-warn">faltou cadastro</span> : null}
        <span className="ml-auto flex items-center gap-2">
          {pendingDraft ? (
            <Link href={`${B}/configuracoes?tab=aprovacoes`} className="font-medium text-warn hover:underline">
              Revisar em Aprovações
            </Link>
          ) : m.original ? (
            <span className="inline-flex items-center gap-1 font-medium text-warn">
              <Pencil className="size-3.5" aria-hidden /> Corrigida · {r?.by.split(" ")[0]}, {r ? hm(r.at) : ""}
            </span>
          ) : r ? (
            <span className={cx("inline-flex items-center gap-1 font-medium", r.status === "OK" ? "text-ok" : "text-warn")}>
              {r.status === "OK" ? <ThumbsUp className="size-3.5" aria-hidden /> : <Pencil className="size-3.5" aria-hidden />}
              {r.status === "OK" ? "Adequada" : "Corrigida"} · {r.by.split(" ")[0]}, {hm(r.at)}
            </span>
          ) : draft === null && m.draft !== "REJEITADA" ? (
            <>
              <button type="button" onClick={() => run((d) => labReview(d, conv.id, m.id, null), "Resposta marcada como adequada.")} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-ink-2 hover:bg-canvas hover:text-ok">
                <ThumbsUp className="size-3.5" aria-hidden /> Está adequada
              </button>
              <button type="button" onClick={() => setDraft(m.content)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-ink-2 hover:bg-canvas hover:text-ink">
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
            <dd className="inline">{m.intent ? AGENT_INTENT_LABEL[m.intent] ?? m.intent : "—"}</dd>
          </div>
          {m.route && (
            <div>
              <dt className="inline font-semibold text-ink-2">Por que este agente: </dt>
              <dd className="inline">{m.route}</dd>
            </div>
          )}
          {m.why?.reason && (
            <div>
              <dt className="inline font-semibold text-ink-2">Por que respondeu assim: </dt>
              <dd className="inline">{m.why.reason}</dd>
            </div>
          )}
          <div>
            <dt className="inline font-semibold text-ink-2">Dados da loja usados: </dt>
            <dd className="inline">
              {m.sources?.length
                ? m.sources.map((src, i) => (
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
          {m.why?.missing?.map((x) => (
            <div key={x} className="font-medium text-warn">
              Faltou no cadastro: {x}.
            </div>
          ))}
          {m.why?.injection && <div className="font-medium text-bad">O cliente tentou mudar as regras por mensagem; o agente ignorou e seguiu o cadastro.</div>}
        </dl>
      )}

      {m.original && (
        <div className="mt-2 rounded-lg border border-line bg-canvas p-2.5 text-ink-2">
          <p className="font-semibold text-ink-3">Texto original do agente</p>
          <p className="mt-0.5 whitespace-pre-wrap">{m.original}</p>
        </div>
      )}
      {!m.original && r?.status === "EDITED" && r.suggested && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-warn-50 p-2.5 text-ink-2">
          <p className="font-semibold text-warn">Como deveria ter respondido (equipe)</p>
          <p className="mt-0.5 whitespace-pre-wrap">{r.suggested}</p>
        </div>
      )}
      {(m.original || r?.status === "EDITED") && <UseAsExample conv={conv} m={m} />}

      {draft !== null && (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (run((d) => (labReview(d, conv.id, m.id, draft), true), draft.trim() === m.content.trim() ? "Resposta marcada como adequada." : "Correção registrada.")) setDraft(null);
          }}
        >
          <label htmlFor={`fix-${m.id}`} className="block font-semibold text-ink-2">
            Como o agente deveria ter respondido
          </label>
          <Textarea id={`fix-${m.id}`} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className="text-[13px]" />
          <p className="text-[11px]">Salvar sem mudar nada conta como “adequada”. A correção fica registrada para medir e melhorar as respostas.</p>
          <div className="flex justify-end gap-1.5">
            <Button size="sm" variant="ghost" type="button" onClick={() => setDraft(null)}>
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

function Intervencao({ conv }: { conv: MLabConversation }) {
  const { state, run } = useMock();
  const [reply, setReply] = useState("");
  const pending = labPendingApprovals(state, conv.id);
  return (
    <Card>
      <CardHeader title="Intervenção humana" subtitle="Assuma quando quiser: os agentes param de responder até você retomar." icon={<Hand className="size-4" />} />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {conv.status !== "HUMAN" && (
            <Button size="sm" variant="secondary" icon={<Hand className="size-4" />} onClick={() => run((d) => labTakeOver(d, conv.id), "Você assumiu a conversa.")}>
              Assumir conversa
            </Button>
          )}
          {conv.status !== "AI" && (
            <Button size="sm" variant="secondary" icon={<Play className="size-4" />} onClick={() => run((d) => labResume(d, conv.id), "Automação retomada.")}>
              Retomar automação
            </Button>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (run((d) => (labHumanReply(d, conv.id, reply), true), "Resposta enviada como pessoa da loja.")) setReply("");
          }}
          className="space-y-2"
        >
          <label htmlFor="lab-human" className="block text-[13px] font-semibold text-ink-2">
            Responder como pessoa da loja
          </label>
          <Textarea id="lab-human" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Sua resposta entra na conversa (e você assume o atendimento)" />
          <div className="flex justify-end">
            <Button size="sm" type="submit" disabled={!reply.trim()}>
              Responder
            </Button>
          </div>
        </form>
        {pending.length > 0 && (
          <Notice tone="warning">
            {pending.length} item(ns) desta conversa esperando decisão.{" "}
            <Link href={`${B}/configuracoes?tab=aprovacoes`} className="font-semibold underline underline-offset-2">
              Abrir Aprovações
            </Link>
          </Notice>
        )}
      </CardBody>
    </Card>
  );
}

function Conversas({ activeId, onOpen, onCreate }: { activeId: string; onOpen: (id: string) => void; onCreate: () => void }) {
  const { state } = useMock();
  const ag = readAgents(state);
  return (
    <Card>
      <CardHeader
        title="Conversas de teste"
        subtitle="Cada uma tem seu próprio histórico e contexto."
        icon={<MessagesSquare className="size-4" />}
        actions={
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={onCreate}>
            Nova
          </Button>
        }
      />
      <ul className="max-h-64 divide-y divide-line-2 overflow-y-auto scroll-thin">
        {ag.lab.map((c) => {
          const last = c.messages.at(-1);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                aria-current={c.id === activeId ? "true" : undefined}
                className={cx("block w-full px-5 py-2.5 text-left transition-colors hover:bg-canvas", c.id === activeId && "bg-brand-50/60")}
              >
                <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
                  {c.lab.customerName}
                  {c.lab.agent && <AgentChip id={c.lab.agent} small />}
                </span>
                <span className="mt-0.5 block truncate text-xs text-ink-3">{last ? last.content : "Sem mensagens"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Pedidos reais da loja de demonstração para testar a conferência do Pós-venda (número + e-mail). */
function PedidosTeste({ conv }: { conv: MLabConversation }) {
  const { state, run } = useMock();
  const samples = state.orders
    .filter((o) => o.status === "CONFIRMED" && o.customerId)
    .map((o) => ({ o, email: state.customers.find((c) => c.id === o.customerId)?.email }))
    .filter((x): x is { o: (typeof state.orders)[number]; email: string } => !!x.email)
    .slice(0, 2);
  return (
    <Card>
      <CardHeader title="Pedidos para testar o Pós-venda" subtitle="O agente só mostra um pedido quando número e e-mail conferem." icon={<PackageCheck className="size-4" />} />
      <ul className="divide-y divide-line-2">
        {samples.map(({ o, email }) => (
          <li key={o.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">Pedido #{o.number}</p>
              <p className="truncate text-xs text-ink-3">{email}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => run((d) => labCustomerMessage(d, conv.id, `Meu pedido é o #${o.number}, e-mail ${email}`))}>
              Enviar dados
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Correção vira exemplo do agente: na próxima pergunta parecida, ele responde assim. */
function UseAsExample({ conv, m }: { conv: MLabConversation; m: MMessage }) {
  const { state, run } = useMock();
  const agent = m.agent ?? "ATENDIMENTO";
  const fixed = (m.original ? m.content : m.review?.suggested) ?? "";
  const saved = readAgents(state).config[agent].examples.some((x) => x.answer === fixed);
  if (saved)
    return (
      <p className="mt-1.5 text-[11px] font-medium text-ok">
        Virou exemplo do agente {AGENTS[agent].name}.{" "}
        <Link href={`${B}/agentes?agente=${agent}&secao=jeito`} className="underline underline-offset-2">
          Ver exemplos
        </Link>
      </p>
    );
  return (
    <button type="button" onClick={() => run((d) => exampleFromCorrection(d, conv.id, m.id), `Exemplo salvo em ${AGENTS[agent].name}.`)} className="mt-1.5 text-[11px] font-semibold text-brand-700 hover:underline">
      Usar como exemplo para o agente {AGENTS[agent].name}
    </button>
  );
}

/** Testar o modo fora do horário sem esperar o relógio. */
function HorarioTeste() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  if (!ag.hours.enabled) return null;
  const inside = withinHours(state, { ...ag, simulate: "AGORA" });
  return (
    <Card>
      <CardHeader title="Horário de atendimento" subtitle="Teste o modo de fora do horário sem esperar o relógio." icon={<Clock className="size-4" />} />
      <CardBody className="space-y-2">
        <label htmlFor="lab-sim" className="block text-[13px] font-semibold text-ink-2">
          Responder como se fosse
        </label>
        <Select id="lab-sim" value={ag.simulate} onChange={(e) => run((d) => setSimulate(d, e.target.value as typeof ag.simulate))}>
          <option value="AGORA">Agora ({inside ? "dentro" : "fora"} do horário)</option>
          <option value="DENTRO">Dentro do horário</option>
          <option value="FORA">Fora do horário</option>
        </Select>
      </CardBody>
    </Card>
  );
}
