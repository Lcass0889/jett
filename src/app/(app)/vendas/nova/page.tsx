import { pageSession, plain } from "@/server/page";
import { salesFormOptions } from "@/server/services/sales";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { NovaVendaForm } from "./NovaVendaForm";

export const metadata = { title: "Nova venda" };

export default async function NovaVendaPage({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const s = await pageSession();
  const { cliente } = await searchParams;
  const options = await salesFormOptions(s);
  await trackUsage(prisma, s.orgId, s.userId, "vendas", "nova-venda");
  return <NovaVendaForm options={plain(options)} role={s.role} initialCustomerId={options.customers.some((c) => c.id === cliente) ? cliente! : ""} />;
}
