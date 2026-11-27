import { pageSession, plain } from "@/server/page";
import { prisma } from "@/server/db";
import { trackUsage } from "@/server/audit/audit";
import { aiActionHistory } from "@/server/services/admin";
import { AssistenteView } from "./AssistenteView";

export const metadata = { title: "Assistente IA" };

export default async function AssistentePage() {
  const s = await pageSession();
  const [history, pending] = await Promise.all([aiActionHistory(s, 50), prisma.approvalRequest.count({ where: { organizationId: s.orgId, state: "PENDENTE" } })]);
  await trackUsage(prisma, s.orgId, s.userId, "assistente", "abrir");
  return <AssistenteView history={plain(history)} pendingApprovals={pending} />;
}
