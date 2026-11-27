"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Select, Table, Td, Th, Tr, cx } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { AGENTS, CUSTOMER_AGENTS, MODE_LABEL, TOPIC_LABEL, TOPIC_ORDER, WEEKDAYS, readAgents, setHours, setRouting, setRoutingRule, withinHours } from "@/mockup/agents";
import type { MAgentId } from "@/mockup/types";
import { AgentChip } from "./shared";

export function Assuntos() {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <TabelaAssuntos />
      <div className="space-y-5">
        <Regras />
        <HorarioKeyed />
      </div>
    </div>
  );
}

function TabelaAssuntos() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  return (
    <Card>
      <CardHeader title="Quem cuida de cada assunto" subtitle="O agente escolhido responde quando o cliente fala desse assunto. Vale a partir da próxima mensagem." />
      <Table>
        <thead>
          <tr>
            <Th>Assunto</Th>
            <Th className="w-[210px]">Agente</Th>
          </tr>
        </thead>
        <tbody>
          {TOPIC_ORDER.map((t) => {
            const who = ag.routing[t];
            const off = !ag.config[who].on;
            const cover = off && ag.rules.fallback && ag.config.ATENDIMENTO.on && who !== "ATENDIMENTO";
            return (
              <Tr key={t}>
                <Td>
                  <p className="font-medium text-ink">{TOPIC_LABEL[t].name}</p>
                  <p className="text-xs text-ink-3">{TOPIC_LABEL[t].example}</p>
                  {off && <p className="mt-1 text-xs text-warn">{AGENTS[who].name} está desligado: {cover ? "o Atendimento responde no lugar." : "a conversa vai para a equipe."}</p>}
                </Td>
                <Td>
                  <Select aria-label={`Agente para ${TOPIC_LABEL[t].name}`} value={who} onChange={(e) => run((d) => setRouting(d, t, e.target.value as MAgentId), `${TOPIC_LABEL[t].name}: ${AGENTS[e.target.value as MAgentId].name}.`)}>
                    {CUSTOMER_AGENTS.map((id) => (
                      <option key={id} value={id}>
                        {AGENTS[id].name}
                        {!ag.config[id].on ? " (desligado)" : ""}
                      </option>
                    ))}
                  </Select>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

function Regras() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  return (
    <Card>
      <CardHeader title="Regras de passagem" />
      <CardBody className="space-y-4">
        <Checkbox
          label="Vendas segura a conversa"
          hint="Depois que o cliente demonstra que quer comprar, o agente de Vendas continua respondendo as perguntas sobre produto, entrega e pagamento."
          checked={ag.rules.salesHold}
          onChange={(v) => run((d) => setRoutingRule(d, "salesHold", v), v ? "Vendas segura a conversa." : "Cada assunto vai para o seu agente.")}
        />
        <Checkbox
          label="Atendimento cobre agente desligado"
          hint="Se o agente de um assunto estiver desligado, o Atendimento responde no lugar. Desmarcado, a conversa vai para a equipe."
          checked={ag.rules.fallback}
          onChange={(v) => run((d) => setRoutingRule(d, "fallback", v), "Regra salva.")}
        />
      </CardBody>
    </Card>
  );
}

/** Remonta o formulário quando o horário salvo muda (o rascunho começa do valor salvo). */
function HorarioKeyed() {
  const { state } = useMock();
  return <Horario key={JSON.stringify(readAgents(state).hours)} />;
}

function Horario() {
  const { state, run } = useMock();
  const ag = readAgents(state);
  const h = ag.hours;
  const [draft, setDraft] = useState(h);
  const dirty = JSON.stringify(draft) !== JSON.stringify(h);
  const inside = withinHours(state, { ...ag, simulate: "AGORA" });
  const withOut = CUSTOMER_AGENTS.filter((id) => ag.config[id].outMode !== null);

  return (
    <Card>
      <CardHeader
        title="Horário de atendimento"
        subtitle="Fora do horário, cada agente pode trabalhar de outro jeito: por exemplo, só rascunho, ou deixar tudo para a equipe no dia seguinte."
        icon={<Clock className="size-4" />}
        actions={h.enabled ? <Badge tone={inside ? "success" : "warning"}>{inside ? "Agora: dentro" : "Agora: fora"}</Badge> : undefined}
      />
      <CardBody className="space-y-4">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run((d) => setHours(d, draft), "Horário salvo.");
          }}
        >
          <Checkbox label="Usar outro modo fora do horário" checked={draft.enabled} onChange={(v) => setDraft({ ...draft, enabled: v })} />
          <fieldset className={cx("space-y-4", !draft.enabled && "opacity-60")} disabled={!draft.enabled}>
            <div>
              <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Dias</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((d, i) => {
                  const on = draft.days.includes(i);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== i) : [...draft.days, i] })}
                      className={cx("h-8 min-w-11 rounded-lg border px-2 text-[13px] font-medium transition-colors pointer-coarse:h-10", on ? "border-brand bg-brand-50 text-brand-700" : "border-line text-ink-3 hover:bg-canvas")}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Abre" htmlFor="h-start">
                <Input id="h-start" type="time" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </Field>
              <Field label="Fecha" htmlFor="h-end">
                <Input id="h-end" type="time" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </Field>
            </div>
          </fieldset>
          {dirty && (
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" type="button" onClick={() => setDraft(h)}>
                Desfazer
              </Button>
              <Button size="sm" type="submit">
                Salvar horário
              </Button>
            </div>
          )}
        </form>

        <div className="border-t border-line-2 pt-4">
          <p className="mb-2 text-[13px] font-semibold text-ink-2">Fora do horário</p>
          <ul className="space-y-2">
            {CUSTOMER_AGENTS.map((id) => {
              const out = ag.config[id].outMode;
              return (
                <li key={id} className="flex flex-wrap items-center gap-2 text-[13px]">
                  <AgentChip id={id} small />
                  <span className="text-ink-2">{out ? MODE_LABEL[out] : `Igual ao normal (${MODE_LABEL[ag.config[id].mode].toLowerCase()})`}</span>
                  <Link href={`${B}/agentes?agente=${id}`} className="ml-auto font-semibold text-brand-700 hover:underline">
                    Mudar
                  </Link>
                </li>
              );
            })}
          </ul>
          {h.enabled && !withOut.length && <p className="mt-2 text-xs text-ink-3">Nenhum agente muda de modo fora do horário ainda. Escolha na página de cada agente.</p>}
        </div>
      </CardBody>
    </Card>
  );
}
