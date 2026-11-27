"use client";

import { B } from "@/mockup/MockShell";

import { Rocket } from "lucide-react";
import { ButtonLink, PageHeader, Tabs } from "@/components/ui";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { IntegrationsTab, PrivacyTab } from "./_components/real-tabs";
import { BillingTab } from "./_components/billing-tab";
import { readReal } from "@/mockup/extra-real";
import { ApprovalsTab, AuditTab, CompanyTab, InventoryParamsTab, KnowledgeTab, RulesTab, UsersTab } from "./_components/tabs";

export default function ConfiguracoesPage() {
  const { state } = useMock();
  const [tab, setTab] = useQueryParam("tab", "empresa");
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
      <Tabs
        className="mb-5"
        active={tab}
        onChange={setTab}
        items={[
          { key: "empresa", label: "Empresa" },
          { key: "regras", label: "Regras da IA" },
          { key: "conhecimento", label: "Base de conhecimento", count: state.knowledge.length },
          { key: "aprovacoes", label: "Aprovações", count: pending },
          { key: "usuarios", label: "Equipe e acesso" },
          { key: "integracoes", label: "Integrações" },
          { key: "privacidade", label: "Privacidade (LGPD)", count: privacyOpen || undefined },
          { key: "plano", label: "Plano e cobrança" },
          { key: "inventario", label: "Parâmetros" },
          { key: "auditoria", label: "Auditoria" },
        ]}
      />
      {tab === "empresa" && <CompanyTab />}
      {tab === "regras" && <RulesTab />}
      {tab === "conhecimento" && <KnowledgeTab />}
      {tab === "aprovacoes" && <ApprovalsTab />}
      {tab === "usuarios" && <UsersTab />}
      {tab === "integracoes" && <IntegrationsTab />}
      {tab === "privacidade" && <PrivacyTab />}
      {tab === "plano" && <BillingTab />}
      {tab === "inventario" && <InventoryParamsTab />}
      {tab === "auditoria" && <AuditTab />}
    </div>
  );
}
