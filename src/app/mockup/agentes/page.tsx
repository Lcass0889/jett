"use client";

import { PageHeader, Tabs } from "@/components/ui";
import { useQueryParam, useSetQuery } from "@/mockup/hooks";
import { AGENT_ORDER } from "@/mockup/agents";
import type { MAgentId } from "@/mockup/types";
import { Central } from "./_components/central";
import { AgentDetail } from "./_components/agent-detail";
import { Assuntos } from "./_components/assuntos";
import { Laboratorio } from "./_components/lab";

const TABS = ["central", "assuntos", "laboratorio"] as const;

export default function AgentesPage() {
  const [tab] = useQueryParam("tab", "central");
  const [agente] = useQueryParam("agente", "");
  const setQuery = useSetQuery();
  const go = (t: string) => setQuery({ tab: t === "central" ? null : t, agente: null, secao: null });
  const active = (TABS as readonly string[]).includes(tab) ? tab : "central";

  if (AGENT_ORDER.includes(agente as MAgentId))
    return (
      <div className="mx-auto max-w-[1400px]">
        <AgentDetail key={agente} id={agente as MAgentId} />
      </div>
    );

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Agentes"
        subtitle="Quatro agentes dividem o atendimento da loja. Aqui você vê se cada um está pronto, escolhe como responde e testa tudo no laboratório antes de colocar para clientes."
      />
      <Tabs
        className="mb-5"
        active={active}
        onChange={go}
        items={[
          { key: "central", label: "Central de agentes" },
          { key: "assuntos", label: "Assuntos e horário" },
          { key: "laboratorio", label: "Laboratório de testes" },
        ]}
      />
      {active === "laboratorio" ? <Laboratorio /> : active === "assuntos" ? <Assuntos /> : <Central onTest={() => go("laboratorio")} />}
    </div>
  );
}
