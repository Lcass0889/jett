import { plain } from "@/server/page";
import { adminInvoices } from "@/server/admin/service";
import { PaymentsView } from "./PaymentsView";

export const metadata = { title: "Pagamentos" };

export default async function AdminPagamentos({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const sp = await searchParams;
  const status = sp.situacao ?? "PENDENTES";
  const rows = await adminInvoices({ status: status === "TODAS" ? undefined : status });
  return <PaymentsView rows={plain(rows) as unknown as Parameters<typeof PaymentsView>[0]["rows"]} status={status} />;
}
