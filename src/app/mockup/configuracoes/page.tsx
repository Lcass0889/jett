"use client";

import { B } from "@/mockup/MockShell";

import { Rocket } from "lucide-react";
import { ButtonLink, PageHeader, Tabs } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam, useSetQuery } from "@/mockup/hooks";
import { AccessTab, IntegrationsTab, PrivacyTab, TeamTab } from "./_components/real-tabs";
import { BillingTab } from "./_components/billing-tab";
import { readReal } from "@/mockup/extra-real";
import { ApprovalsTab, AuditTab, CompanyTab, InventoryParamsTab, KnowledgeTab, RulesTab } from "./_components/tabs";

export default function ConfiguracoesPage() {
  const { state } = useMock();
  const [raw] = useQueryParam("tab", "empresa");
  const setQuery = useSetQuery();
  // "usuarios" era a antiga aba "Equipe e acesso"
  const tab = raw === "usuarios" ? "equipe" : raw;
  const pending = state.approvals.filter((a) => a.state === "PENDENTE").length;
  const privacyOpen = readReal(state).privacyRequests.filter((r) => r.state === "ABERTO").length;
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Configurações"
        actions={
          <ButtonLink href={`${B}/uso-real`} variant="subtle" icon={<Rocket className="size-4" />}>
            Colocar em uso real
          </ButtonLink>
        }
      />
      {/* abas em ordem alfabética; trocar de aba volta ao primeiro tópico */}
      <Tabs
        className="mb-5"
        active={tab}
        onChange={(k) => setQuery({ tab: k === "empresa" ? null : k, topico: null, sec: null, loja: null, aprov: null })}
        items={[
          { key: "acesso", label: "Acesso" },
          { key: "aprovacoes", label: "Aprovações", count: pending },
          { key: "auditoria", label: "Auditoria" },
          { key: "conhecimento", label: "Base de conhecimento", count: state.knowledge.length },
          { key: "empresa", label: "Empresa" },
          { key: "equipe", label: "Equipe" },
          { key: "integracoes", label: "Integrações" },
          { key: "inventario", label: "Parâmetros" },
          { key: "plano", label: "Plano e cobrança" },
          { key: "privacidade", label: "Privacidade (LGPD)", count: privacyOpen || undefined },
          { key: "regras", label: "Regras da IA" },
        ]}
      />
      {tab === "acesso" && <AccessTab />}
      {tab === "aprovacoes" && <ApprovalsTab />}
      {tab === "auditoria" && <AuditTab />}
      {tab === "conhecimento" && <KnowledgeTab />}
      {tab === "empresa" && <CompanyTab />}
      {tab === "equipe" && <TeamTab />}
      {tab === "integracoes" && <IntegrationsTab />}
      {tab === "inventario" && <InventoryParamsTab />}
      {tab === "plano" && <BillingTab />}
      {tab === "privacidade" && <PrivacyTab />}
      {tab === "regras" && <RulesTab />}
    </div>
  );
}
