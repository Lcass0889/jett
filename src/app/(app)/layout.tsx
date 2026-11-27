import { Suspense } from "react";
import { pageSession } from "@/server/page";
import { RealShell } from "@/components/shell/RealShell";
import { aiModeLabel } from "@/server/ai/provider";
import { ROLE_LABEL } from "@/lib/constants";
import { mailMode } from "@/server/mail/adapter";
import { billingBanner, getSubscription } from "@/server/billing/service";
import { isPlatformAdmin } from "@/server/billing/mode";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await pageSession();
  const b = await billingBanner(s.orgId);
  const sub = await getSubscription(s.orgId);
  const billing = { status: b.status, trialDaysLeft: b.trialDaysLeft, graceEndsAt: b.graceEndsAt?.toISOString() ?? null, locked: b.locked, cancelAt: sub.cancelAtPeriodEnd && sub.periodEnd ? sub.periodEnd.toISOString() : null };
  return (
    <RealShell user={{ name: s.userName, roleLabel: ROLE_LABEL[s.role], role: s.role }} orgName={s.orgName} dataMode={s.dataMode} aiMode={aiModeLabel()} mailSimulated={mailMode() === "SIMULATION"} billing={billing} platformAdmin={isPlatformAdmin(s.userEmail)}>
      <Suspense fallback={<p className="text-sm text-ink-3">Carregando…</p>}>{children}</Suspense>
    </RealShell>
  );
}
