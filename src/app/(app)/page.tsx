import { pageSession, plain } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { commercialKpis, inventoryOverview, periodFromPreset, recentActivity, todayBoard, validationMetrics } from "@/server/services/dashboard";
import { getReferenceDate } from "@/server/services/settings";
import { listApprovals } from "@/server/services/approvals";
import { lotMetricsPriority } from "@/server/services/inventory-queries";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { aiReviewStats, listKnowledgeGaps } from "@/server/services/conversations";
import { addDays, daysBetween, startOfDay, endOfDay } from "@/lib/dates";
import { DashboardView } from "./DashboardView";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = sp.tab ?? "visao";
  const periodKey = sp.periodo ?? "30d";
  const channel = sp.canal || null;
  const ref = await getReferenceDate(s.orgId);
  const period = periodFromPreset(ref, periodKey);
  const costs = can(s.role, "inventory:costs");
  // comparação com o mesmo intervalo imediatamente antes
  const span = daysBetween(period.from, period.to) + 1;
  const prevPeriod = { from: addDays(period.from, -span), to: addDays(period.from, -1) };
  const [kpis, prev, inv, approvals, activity, validation, priority, aiReviews, gaps] = await Promise.all([
    commercialKpis(s, period, channel),
    commercialKpis(s, prevPeriod, channel),
    costs ? inventoryOverview(s, {}) : null,
    listApprovals(s, "PENDENTE"),
    recentActivity(s, tab === "relatorios" ? 50 : 7),
    tab === "validacao" ? validationMetrics(s) : null,
    costs && tab === "relatorios" ? lotMetricsPriority(s) : [],
    // qualidade da IA no período e perguntas que ela não soube responder
    aiReviewStats(s.orgId, startOfDay(period.from, s.tz), endOfDay(period.to, s.tz)),
    listKnowledgeGaps(s),
  ]);
  const today = await todayBoard(s, ref, gaps.length);
  await trackUsage(prisma, s.orgId, s.userId, "dashboard", `aba:${tab}`);
  return (
    <DashboardView
      tab={tab}
      periodKey={periodKey}
      channel={channel ?? ""}
      kpis={plain(kpis)}
      prev={{ revenue: prev.revenue, ordersCount: prev.ordersCount, avgTicket: prev.avgTicket }}
      today={today}
      inv={plain(inv)}
      pendingApprovals={can(s.role, "approvals:review") ? approvals.length : 0}
      activity={plain(activity)}
      validation={plain(validation)}
      priority={plain(priority)}
      canCosts={costs}
      canPilot={can(s.role, "pilot:write")}
      dataMode={s.dataMode}
      tz={s.tz}
      refDate={ref}
      greeting={greeting(s.tz)}
      firstName={s.userName.split(" ")[0]}
      todayLabel={new Intl.DateTimeFormat("pt-BR", { timeZone: s.tz, weekday: "long", day: "numeric", month: "long" }).format(new Date())}
      aiReviews={aiReviews}
    />
  );
}

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
