"use client";

import { Card, CardHeader, PageHeader, Segmented, Tabs } from "@/components/ui";
import { useQueryParam, useSetQuery } from "@/mockup/hooks";
import { useMock } from "@/mockup/store";
import { AGENT_ORDER } from "@/mockup/agents";
import { AUTO_ORDER, openSyncIssues, readAutomations, type AutoId } from "@/mockup/extra-automacoes";
import type { MAgentId } from "@/mockup/types";
import { Central } from "./_components/central";
import { AgentDetail } from "./_components/agent-detail";
import { Assuntos } from "./_components/assuntos";
import { Laboratorio } from "./_components/lab";
import { Central as AutoCentral } from "./_components/automacoes/central";
import { AutoDetail } from "./_components/automacoes/detail";
import { RunsTable } from "./_components/automacoes/shared";

const TABS = ["central", "automacoes", "assuntos", "laboratorio"] as const;

export default function AgentesPage() {
  const { state } = useMock();
  const [tab] = useQueryParam("tab", "central");
  const [agente] = useQueryParam("agente", "");
  const [a] = useQueryParam("a", "");
  const [ver] = useQueryParam("ver", "");
  const setQuery = useSetQuery();
  const go = (t: string) => setQuery({ tab: t === "central" ? null : t, agente: null, secao: null, a: null, ver: null });
  const active = (TABS as readonly string[]).includes(tab) ? tab : "central";

  if (AGENT_ORDER.includes(agente as MAgentId))
    return (
      <div className="mx-auto max-w-[1400px]">
        <AgentDetail key={agente} id={agente as MAgentId} />
      </div>
    );

  if (AUTO_ORDER.includes(a as AutoId))
    return (
      <div className="mx-auto max-w-[1400px]">
        <AutoDetail key={a} id={a as AutoId} />
      </div>
    );

  const syncIssues = openSyncIssues(state).length;
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Agentes"
        subtitle="Três agentes dividem o atendimento da loja e as automações cuidam do que o Jett faz sozinho. Aqui você vê se cada um está pronto, escolhe como responde e testa tudo no laboratório antes de colocar para clientes."
      />
      <Tabs
        className="mb-5"
        active={active}
        onChange={go}
        items={[
          { key: "central", label: "Central de agentes" },
          { key: "automacoes", label: "Automações", count: syncIssues || undefined },
          { key: "assuntos", label: "Assuntos e horário" },
          { key: "laboratorio", label: "Laboratório de testes" },
        ]}
      />
      {active === "laboratorio" ? (
        <Laboratorio />
      ) : active === "assuntos" ? (
        <Assuntos />
      ) : active === "automacoes" ? (
        <div className="space-y-5">
          <Segmented
            label="Ver"
            value={ver === "historico" ? "historico" : "central"}
            onChange={(k) => setQuery({ ver: k === "historico" ? k : null })}
            options={[
              { key: "central", label: "Automações" },
              { key: "historico", label: "Histórico" },
            ]}
          />
          {ver === "historico" ? (
            <Card>
              <CardHeader title="Tudo o que as automações fizeram" subtitle="Envios, rascunhos para aprovar, avisos à equipe e vendas que vieram depois de uma mensagem." />
              <RunsTable runs={readAutomations(state).runs} />
            </Card>
          ) : (
            <AutoCentral />
          )}
        </div>
      ) : (
        <Central onTest={() => go("laboratorio")} />
      )}
    </div>
  );
}
