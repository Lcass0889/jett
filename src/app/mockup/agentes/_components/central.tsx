"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CirclePause, Lightbulb, Play, ShoppingCart } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Notice, cx } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { AGENTS, AGENT_ORDER, MODE_LABEL, agentStats, effectiveMode, readAgents, readiness, setAgentMode, setAgentOn, setInterestState, setPaused, suggestion, weekSummary } from "@/mockup/agents";
import type { MAgentId } from "@/mockup/types";
import { AgentIcon, hm } from "./shared";

export function Central({ onTest }: { onTest: () => void }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const active = AGENT_ORDER.filter((id) => ag.config[id].on).length;
  return (
    <div className="space-y-5">
      {ag.paused ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-bad-50 px-5 py-4">
          <CirclePause className="size-5 shrink-0 text-bad" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-bad">Agentes pausados{ag.pausedAt ? ` desde ${hm(ag.pausedAt)}` : ""}</p>
            <p className="text-sm text-ink-2">Nenhum agente responde: toda mensagem nova vai direto para a equipe.</p>
          </div>
          <Button icon={<Play className="size-4" />} onClick={() => run((d) => setPaused(d, false), "Agentes retomados.")}>
            Retomar agentes
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">
            <strong className="text-ink">{active} de 4</strong> agentes ligados. As mudanças valem a partir da próxima mensagem.
          </p>
          <span className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Play className="size-4" />} onClick={onTest}>
              Testar no laboratório
            </Button>
            <Button variant="danger" icon={<CirclePause className="size-4" />} onClick={() => run((d) => setPaused(d, true), "Todos os agentes pausados: as conversas vão para a equipe.")}>
              Pausar todos
            </Button>
          </span>
        </div>
      )}

      <Resumo />

      <div className="grid gap-4 lg:grid-cols-2">
        {AGENT_ORDER.map((id) => (
          <AgentCard key={id} id={id} />
        ))}
      </div>

      <Notice tone="info" title="O que nunca é automático">
        Desconto acima do que você autorizou, troca, devolução e reembolso vão sempre para Aprovações, em qualquer modo. Os agentes só usam os dados cadastrados da loja e dizem quando não sabem.
      </Notice>
      <Interesses />
    </div>
  );
}

/** Quatro números da semana; com pouca conversa, mostra "dados insuficientes" em vez de uma porcentagem enganosa. */
function Resumo() {
  const { state } = useMock();
  const w = weekSummary(state);
  const small = w.total > 0 && w.total < 5;
  const items = [
    { label: "Conversas atendidas", value: w.total, hint: "pelos agentes" },
    { label: "Resolvidas sem pessoa", value: w.total ? `${Math.round((100 * w.semPessoa) / w.total)}%` : "—", hint: w.total ? `${w.semPessoa} de ${w.total}` : "dados insuficientes" },
    { label: "Passadas para a equipe", value: w.comEquipe, hint: "encaminhadas ou assumidas" },
    { label: "Esperando aprovação", value: w.pendentes, hint: "rascunhos, trocas, descontos", href: `${B}/configuracoes?tab=aprovacoes` },
  ];
  return (
    <Card>
      <CardHeader title="Últimos 7 dias" subtitle="Conversas do laboratório de testes. No uso real, aqui entram as conversas dos clientes." actions={small ? <Badge tone="warning">amostra pequena</Badge> : undefined} />
      <div className="grid grid-cols-2 gap-px border-t border-line-2 bg-line-2 lg:grid-cols-4">
        {items.map((it) => {
          const body = (
            <>
              <p className="text-xs text-ink-3">{it.label}</p>
              <p className="mt-1 text-2xl font-semibold text-ink tabular">{it.value}</p>
              <p className="text-xs text-ink-3">{it.hint}</p>
            </>
          );
          return it.href ? (
            <Link key={it.label} href={it.href} className="bg-surface px-5 py-4 transition-colors hover:bg-canvas">
              {body}
            </Link>
          ) : (
            <div key={it.label} className="bg-surface px-5 py-4">
              {body}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

const SUG_STYLE = {
  PROMOVER: { tone: "border-green-200 bg-ok-50 text-ok", Icon: CheckCircle2 },
  RECUAR: { tone: "border-red-200 bg-bad-50 text-bad", Icon: AlertTriangle },
  FALTA: { tone: "border-amber-200 bg-warn-50 text-warn", Icon: AlertTriangle },
  TESTAR: { tone: "border-line bg-canvas text-ink-2", Icon: Lightbulb },
  OK: { tone: "border-line bg-canvas text-ink-2", Icon: CheckCircle2 },
} as const;

function AgentCard({ id }: { id: MAgentId }) {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const a = AGENTS[id];
  const cfg = ag.config[id];
  const ready = readiness(state, id);
  const done = ready.filter((r) => r.ok).length;
  const sug = suggestion(state, id);
  const st = agentStats(state)[id];
  const eff = effectiveMode(state, id, ag);
  const S = SUG_STYLE[sug.kind];
  return (
    <Card className={cx(!cfg.on && "opacity-80")}>
      <CardBody className="space-y-4">
        <div className="flex items-start gap-3">
          <AgentIcon id={id} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-ink">{a.name}</h2>
              <Badge tone={!cfg.on ? "neutral" : ag.paused ? "danger" : "success"}>{!cfg.on ? "Desligado" : ag.paused ? "Pausado" : "Ligado"}</Badge>
              {cfg.on && id !== "FORNECEDORES" && <Badge tone="info" withIcon={false}>{MODE_LABEL[eff.mode]}{eff.outOfHours ? " · fora do horário" : ""}</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink-2">{a.role}</p>
          </div>
        </div>

        {/* prontidão: o que ele precisa saber */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <span className="font-semibold text-ink-2">Prontidão</span>
            <span className="text-ink-3 tabular">
              {done} de {ready.length}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line-2" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={ready.length} aria-label={`Prontidão de ${a.name}`}>
            <div className="h-full origin-left rounded-full transition-transform duration-300 ease-[var(--ease-out)]" style={{ background: a.color, transform: `scaleX(${done / ready.length})` }} />
          </div>
          {ready.some((r) => !r.ok) && (
            <p className="mt-1.5 text-xs text-warn">
              Falta: {ready.filter((r) => !r.ok).map((r) => r.label.toLowerCase()).join(", ")}
            </p>
          )}
        </div>

        {/* sugestão de modo */}
        <div className={cx("flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]", S.tone)}>
          <S.Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 text-ink-2">{sug.text}</p>
          {sug.to && cfg.on && (
            <Button size="sm" variant="secondary" className="shrink-0" onClick={() => run((d) => setAgentMode(d, id, sug.to!), `${a.name}: ${MODE_LABEL[sug.to!]}.`)}>
              {sug.to === "AUTO" ? "Passar para automático" : "Voltar para rascunho"}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-3">
          <p className="text-xs text-ink-3">
            {id === "FORNECEDORES" ? (
              <>{st.drafts} rascunho(s) de reposição aguardando</>
            ) : (
              <>
                {st.sent} resposta(s) enviada(s) · {st.drafts} aguardando
                {st.evaluated ? ` · ${Math.round((100 * st.ok) / st.evaluated)}% aprovadas sem edição (${st.evaluated})` : ""}
              </>
            )}
          </p>
          <span className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => run((d) => setAgentOn(d, id, !cfg.on), cfg.on ? `${a.name} desligado.` : `${a.name} ligado.`)}>
              {cfg.on ? "Desligar" : "Ligar"}
            </Button>
            <Link href={`${B}/agentes?agente=${id}`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink transition-colors hover:bg-canvas">
              Configurar <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </span>
        </div>
      </CardBody>
    </Card>
  );
}

function Interesses() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const rows = ag.interests;
  const sold = rows.filter((r) => r.state === "VENDIDA").length;
  return (
    <Card>
      <CardHeader
        title="Interesses de compra"
        subtitle="O agente de Vendas registra quem quis comprar. Só conta como venda quando alguém da equipe confirma."
        icon={<ShoppingCart className="size-4" />}
        actions={rows.length ? <Badge tone="info">{sold} de {rows.length} confirmada(s)</Badge> : undefined}
      />
      {rows.length === 0 ? (
        <CardBody>
          <EmptyState title="Nenhum interesse de compra ainda" description="No laboratório, pergunte por um produto e diga “Quero comprar”." />
        </CardBody>
      ) : (
        <ul className="divide-y divide-line-2">
          {rows.map((r) => {
            const p = state.products.find((x) => x.id === r.productId);
            const conv = ag.lab.find((c) => c.id === r.labId);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{p?.name ?? "Produto removido"}</p>
                  <p className="text-xs text-ink-3">
                    {conv?.lab.customerName ?? "Conversa de teste"} · {formatDateTime(r.at)} · {p ? formatBRL(p.priceCents) : ""}
                  </p>
                </div>
                <Badge tone={r.state === "VENDIDA" ? "success" : r.state === "NAO_CONVERTEU" ? "neutral" : "warning"}>{r.state === "VENDIDA" ? "Venda confirmada" : r.state === "NAO_CONVERTEU" ? "Não converteu" : "Em aberto"}</Badge>
                {r.state === "ABERTA" ? (
                  <span className="flex gap-1.5">
                    <Button size="sm" onClick={() => run((d) => setInterestState(d, r.id, "VENDIDA"), "Venda confirmada manualmente.")}>
                      Confirmar venda
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => run((d) => setInterestState(d, r.id, "NAO_CONVERTEU"), "Marcado como não convertido.")}>
                      Não converteu
                    </Button>
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => run((d) => setInterestState(d, r.id, "ABERTA"), "Interesse reaberto.")}>
                    Reabrir
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
