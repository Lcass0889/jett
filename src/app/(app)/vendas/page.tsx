import { pageSession, plain } from "@/server/page";
import { listOpportunities, listOrders, listQuotes, salesFormOptions } from "@/server/services/sales";
import { commercialKpis, periodFromPreset } from "@/server/services/dashboard";
import { getReferenceDate } from "@/server/services/settings";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { addDays, startOfDay } from "@/lib/dates";
import { VendasView } from "./VendasView";

export const metadata = { title: "Gestão de vendas" };
const PAGE = 15;

export default async function VendasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = sp.tab ?? "pedidos";
  const ref = await getReferenceDate(s.orgId);
  const counts = await Promise.all([
    prisma.order.count({ where: { organizationId: s.orgId } }),
    prisma.quote.count({ where: { organizationId: s.orgId } }),
    prisma.opportunity.count({ where: { organizationId: s.orgId } }),
  ]);
  let data: Record<string, unknown> = {};
  if (tab === "pedidos") {
    const days = sp.periodo === "7d" ? 7 : sp.periodo === "30d" ? 30 : sp.periodo === "90d" ? 90 : null;
    const page = Math.max(1, Number(sp.pagina) || 1);
    data = {
      orders: await listOrders(s, { q: sp.q, status: sp.status, channel: sp.canal, fulfillment: sp.entrega, from: days ? startOfDay(addDays(ref, -days + 1), s.tz) : undefined, page, pageSize: PAGE }),
    };
  } else if (tab === "orcamentos") {
    data = { quotes: await listQuotes(s), options: await salesFormOptions(s) };
  } else if (tab === "pipeline") {
    data = { opportunities: await listOpportunities(s), options: await salesFormOptions(s) };
  } else if (tab === "desempenho") {
    data = { kpis: await commercialKpis(s, periodFromPreset(ref, sp.periodo ?? "30d"), null), periodKey: sp.periodo ?? "30d" };
  }
  await trackUsage(prisma, s.orgId, s.userId, "vendas", `aba:${tab}`);
  return <VendasView tab={tab} counts={{ orders: counts[0], quotes: counts[1], opportunities: counts[2] }} data={plain(data)} />;
}
