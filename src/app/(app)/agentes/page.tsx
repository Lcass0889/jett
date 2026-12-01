import { pageSession, plain, safe } from "@/server/page";
import { prisma } from "@/server/db";
import { trackUsage } from "@/server/audit/audit";
import { agentsPageData } from "@/server/agents/insights";
import { getLabConversation, listLabConversations } from "@/server/agents/lab";
import { AGENT_IDS, type AgentId } from "@/lib/agents";
import { AgentesView } from "./_components/AgentesView";
import { planAllowsAgents } from "@/server/billing/service";
import { ButtonLink, Card, CardBody, PageHeader } from "@/components/ui";
import { automationPreview, automationsPage, type AutomationPreview, type AutomationsPage } from "@/server/automations/core";
import { isAutoId, type AutoId } from "@/lib/automations";

export const metadata = { title: "Agentes" };

const TABS = ["central", "automacoes", "assuntos", "laboratorio"];

export default async function AgentesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  if (!(await planAllowsAgents(s.orgId))) return <EssentialPlan admin={s.role === "ADMIN"} />;
  const agent = AGENT_IDS.includes(sp.agente as AgentId) ? (sp.agente as AgentId) : null;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : "central";
  const data = await agentsPageData(s);
  let labs: Awaited<ReturnType<typeof listLabConversations>> = [];
  let conv = null;
  let pendingCount = 0;
  if (!agent && tab === "laboratorio") {
    labs = await listLabConversations(s);
    const id = sp.c && labs.some((l) => l.id === sp.c) ? sp.c : labs[0]?.id;
    conv = id ? await safe(() => getLabConversation(s, id)) : null;
    if (conv) pendingCount = await prisma.approvalRequest.count({ where: { organizationId: s.orgId, state: "PENDENTE", entityType: "Conversation", entityId: conv.id } });
  }
  let autos: AutomationsPage | null = null;
  let autoKey: AutoId | null = null;
  let preview: AutomationPreview | null = null;
  if (!agent && tab === "automacoes") {
    autoKey = isAutoId(sp.a) ? sp.a : null;
    [autos, preview] = await Promise.all([automationsPage(s, { key: autoKey }), autoKey ? automationPreview(s, autoKey) : null]);
  }
  await trackUsage(prisma, s.orgId, s.userId, "agentes", agent ? `agente:${agent}` : autoKey ? `automacao:${autoKey}` : `aba:${tab}`);
  return (
    <AgentesView
      tab={tab}
      agent={agent}
      d={plain(data)}
      labs={plain(labs)}
      conv={plain(conv)}
      pendingCount={pendingCount}
      autos={autos ? { data: plain(autos), key: autoKey, preview: plain(preview), ver: sp.ver === "historico" ? "historico" : "central" } : null}
    />
  );
}

/** Plano Essencial: um assistente único responde tudo; agentes separados e laboratório ficam nos planos acima. */
function EssentialPlan({ admin }: { admin: boolean }) {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Agentes" />
      <Card>
        <CardBody className="space-y-3 text-sm text-ink-2">
          <p className="text-base font-semibold text-ink">No plano Essencial, um assistente responde todos os assuntos</p>
          <p>Ele já atende o chat do site com os dados reais da loja (preço, estoque, prazo, pedidos) e chama uma pessoa quando não sabe responder.</p>
          <p>
            Nos planos Profissional e Completo você ganha agentes separados (Atendimento, Vendas e Pós-venda), cada um com seu jeito de falar, limites de desconto e horário, e um laboratório para testar tudo antes de ligar.
          </p>
          {admin ? (
            <ButtonLink href="/configuracoes?tab=plano" variant="primary">
              Ver planos
            </ButtonLink>
          ) : (
            <p className="text-ink-3">Para mudar de plano, fale com o administrador da conta.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
