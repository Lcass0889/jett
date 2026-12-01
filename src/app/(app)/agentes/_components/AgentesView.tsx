"use client";

import { PageHeader, Tabs } from "@/components/ui";
import type { AgentId } from "@/lib/agents";
import { AgentDetail } from "./agent-detail";
import { Assuntos } from "./assuntos";
import { Central } from "./central";
import { Laboratorio, type LabItem } from "./lab";
import { Automacoes, type AutosProps } from "./automacoes";
import { useSetQuery, type Data } from "./shared";

type Any = any; // conversa serializada do servidor

export function AgentesView({ tab, agent, d, labs, conv, pendingCount, autos }: { tab: string; agent: AgentId | null; d: Data; labs: LabItem[]; conv: Any | null; pendingCount: number; autos: AutosProps | null }) {
  const setQuery = useSetQuery();
  const go = (t: string) => setQuery({ tab: t === "central" ? null : t, agente: null, secao: null, c: null, a: null, ver: null });

  if (agent)
    return (
      <div className="mx-auto max-w-[1400px]">
        <AgentDetail key={agent} d={d} id={agent} />
      </div>
    );

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Agentes"
        subtitle="Três agentes dividem o atendimento da loja e as automações cuidam do que se repete. Aqui você vê se cada um está pronto, escolhe como responde e testa tudo no laboratório antes de colocar para clientes."
      />
      <Tabs
        className="mb-5"
        active={tab}
        onChange={go}
        items={[
          { key: "central", label: "Central de agentes" },
          { key: "automacoes", label: "Automações", count: autos?.data.issues.length || undefined },
          { key: "assuntos", label: "Assuntos e horário" },
          { key: "laboratorio", label: "Laboratório de testes" },
        ]}
      />
      {tab === "laboratorio" ? (
        <Laboratorio d={d} labs={labs} conv={conv} pendingCount={pendingCount} />
      ) : tab === "assuntos" ? (
        <Assuntos d={d} />
      ) : tab === "automacoes" && autos ? (
        <Automacoes autos={autos} />
      ) : (
        <Central d={d} onTest={() => go("laboratorio")} />
      )}
    </div>
  );
}
