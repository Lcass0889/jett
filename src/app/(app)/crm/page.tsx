import { pageSession, plain } from "@/server/page";
import { allowedFulfillment, crmOptions, listCustomers, listSatisfaction, listTasks, listTickets } from "@/server/services/crm";
import { listOrders } from "@/server/services/sales";
import { getReferenceDate, getSettings } from "@/server/services/settings";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { FULFILLMENT } from "@/lib/constants";
import { CrmView } from "./CrmView";

export const metadata = { title: "Pós-venda e CRM" };

export default async function CrmPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = sp.tab ?? "clientes";
  const page = Math.max(1, Number(sp.pagina) || 1);
  const [nCustomers, nTickets, nTasks, settings, ref] = await Promise.all([
    prisma.customer.count({ where: { organizationId: s.orgId } }),
    prisma.supportTicket.count({ where: { organizationId: s.orgId, status: { not: "ENCERRADA" } } }),
    prisma.followUpTask.count({ where: { organizationId: s.orgId, status: "ABERTA" } }),
    getSettings(s.orgId),
    getReferenceDate(s.orgId),
  ]);
  let data: Record<string, unknown> = {};
  if (tab === "clientes") data = { customers: await listCustomers(s, { q: sp.q, tag: sp.etiqueta, type: sp.tipo, marketing: sp.marketing, page, pageSize: 12 }) };
  else if (tab === "pedidos")
    data = {
      orders: await listOrders(s, { status: "CONFIRMED", fulfillment: sp.entrega, q: sp.q, page, pageSize: 15 }),
      transitions: Object.fromEntries(FULFILLMENT.map((f) => [f, allowedFulfillment(f)])),
    };
  else if (tab === "suporte") data = { tickets: await listTickets(s, { status: sp.status, type: sp.tipo }), options: await crmOptions(s) };
  else if (tab === "tarefas") data = { tasks: await listTasks(s, sp.status === undefined ? "ABERTA" : sp.status || undefined), options: await crmOptions(s), statusFilter: sp.status ?? "ABERTA" };
  else if (tab === "satisfacao")
    data = { satisfaction: await listSatisfaction(s), surveysSent: await prisma.emailDraft.count({ where: { organizationId: s.orgId, type: "PESQUISA_SATISFACAO", state: "ENVIADO" } }) };
  else if (tab === "segmentos")
    data = {
      products: await prisma.product.findMany({ where: { organizationId: s.orgId, active: true }, select: { id: true, sku: true, name: true }, orderBy: { sku: "asc" }, take: 1000 }),
    };
  await trackUsage(prisma, s.orgId, s.userId, "crm", `aba:${tab}`);
  return <CrmView tab={tab} counts={{ customers: nCustomers, tickets: nTickets, tasks: nTasks }} crm={settings.crm} today={ref} data={plain(data)} />;
}
