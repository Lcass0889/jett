import { notFound } from "next/navigation";
import { pageSession, plain, safe } from "@/server/page";
import { crmOptions, getCustomerProfile } from "@/server/services/crm";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { can } from "@/server/auth/permissions";
import { CustomerProfileView } from "./CustomerProfileView";

export const metadata = { title: "Cliente" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await pageSession();
  const { id } = await params;
  const prof = await safe(() => getCustomerProfile(s, id));
  if (!prof) notFound();
  const orderIds = prof.orders.map((o) => o.id);
  const [options, returns, consent, users] = await Promise.all([
    crmOptions(s),
    prisma.returnRecord.findMany({ where: { organizationId: s.orgId, orderId: { in: orderIds } }, orderBy: { createdAt: "desc" } }),
    prisma.auditEvent.findMany({ where: { organizationId: s.orgId, entityType: "Customer", entityId: id, action: "cliente.consentimento" }, orderBy: { createdAt: "desc" } }),
    prisma.user.findMany({ where: { memberships: { some: { organizationId: s.orgId } } }, select: { id: true, name: true } }),
  ]);
  await trackUsage(prisma, s.orgId, s.userId, "crm", "perfil-cliente");
  return <CustomerProfileView p={plain(prof)} options={plain(options)} returns={plain(returns)} consent={plain(consent)} userNames={Object.fromEntries(users.map((u) => [u.id, u.name]))} privacy={{ canExport: can(s.role, "privacy:manage"), canErase: can(s.role, "privacy:erase") }} />;
}
