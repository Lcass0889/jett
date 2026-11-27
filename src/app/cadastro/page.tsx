import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { SiteFrame } from "@/components/marketing/SiteFrame";
import { isPlanId, type Cycle, type PlanId } from "@/lib/plans";
import { SignupForm } from "./SignupForm";

export const metadata = { title: "Criar conta grátis" };

export default async function CadastroPage({ searchParams }: { searchParams: Promise<{ plano?: string; ciclo?: string }> }) {
  if (await getSession()) redirect("/");
  const sp = await searchParams;
  const plan: PlanId = isPlanId(sp.plano) ? sp.plano : "PROFISSIONAL";
  const cycle: Cycle = sp.ciclo === "ANUAL" ? "ANUAL" : "MENSAL";
  return (
    <SiteFrame>
      <SignupForm initialPlan={plan} initialCycle={cycle} />
    </SiteFrame>
  );
}
