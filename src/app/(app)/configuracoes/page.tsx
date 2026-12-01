import { pageSession, plain } from "@/server/page";
import { listKnowledgeGaps } from "@/server/services/conversations";
import { prisma } from "@/server/db";
import { can, PERMISSIONS } from "@/server/auth/permissions";
import { trackUsage } from "@/server/audit/audit";
import { getOrg, getRules } from "@/server/services/settings";
import { listApprovals } from "@/server/services/approvals";
import { listAudit, listKnowledge, listMembers } from "@/server/services/admin";
import { listInvites } from "@/server/services/invites";
import { listPrivacyRequests } from "@/server/services/privacy";
import { listConsents } from "@/server/services/privacy-policy";
import { billingPage } from "@/server/billing/service";
import { ConfigView } from "./_components/ConfigView";

export const metadata = { title: "Configurações" };

// em ordem alfabética do nome mostrado
const TABS = ["acesso", "aprovacoes", "auditoria", "conhecimento", "empresa", "equipe", "loja", "parametros", "plano", "privacidade", "regras"];
/** Endereços antigos das abas. */
const OLD_TABS: Record<string, string> = { usuarios: "equipe", inventario: "parametros" };

export default async function ConfigPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab ?? "") ? sp.tab! : (OLD_TABS[sp.tab ?? ""] ?? "empresa");
  const org = await getOrg(s.orgId);
  const data: Record<string, unknown> = {};
  if (tab === "regras") data.rules = await getRules(s.orgId);
  if (tab === "conhecimento") [data.knowledge, data.gaps] = await Promise.all([listKnowledge(s), listKnowledgeGaps(s)]);
  if (tab === "aprovacoes") data.approvals = await listApprovals(s, sp.aprov === "todas" ? undefined : "PENDENTE");
  if (tab === "equipe" || tab === "acesso") data.members = await listMembers(s);
  if (tab === "equipe") data.invites = await listInvites(s);
  if (tab === "plano") data.billing = await billingPage(s);
  if (tab === "privacidade" && can(s.role, "privacy:manage")) [data.privacy, data.consents] = await Promise.all([listPrivacyRequests(s), listConsents(s)]);
  if (tab === "auditoria" && can(s.role, "audit:read")) data.audit = await listAudit(s, { actorType: sp.origem || undefined, q: sp.q || undefined, page: Number(sp.page ?? 1) || 1 });
  await trackUsage(prisma, s.orgId, s.userId, "configuracoes", `aba:${tab}`);
  return (
    <ConfigView
      tab={tab}
      org={{ name: org.name, slug: org.slug, timezone: org.timezone, settings: plain({ ...org.parsed, metrics: undefined }) }}
      data={plain(data)}
      role={s.role}
      perms={{
        settings: can(s.role, "settings:write"),
        rules: can(s.role, "rules:write"),
        knowledge: can(s.role, "knowledge:write"),
        approvals: can(s.role, "approvals:review"),
        users: can(s.role, "users:manage"),
        audit: can(s.role, "audit:read"),
        privacy: can(s.role, "privacy:manage"),
        inventory: can(s.role, "inventory:write"),
      }}
      storeNotice={{ ok: sp.conectada === "1", error: sp.erro?.slice(0, 300), fromSignup: sp.inicio === "1" }}
      matrix={Object.entries(PERMISSIONS).map(([k, roles]) => [k, [...roles]] as [string, string[]])}
      filters={{ aprov: sp.aprov ?? "pendentes", origem: sp.origem ?? "", q: sp.q ?? "", page: Number(sp.page ?? 1) || 1 }}
    />
  );
}
