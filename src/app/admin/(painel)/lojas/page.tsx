import { plain } from "@/server/page";
import { adminStores } from "@/server/admin/service";
import { StoresView } from "./StoresView";

export const metadata = { title: "Lojas" };

export default async function AdminLojas({ searchParams }: { searchParams: Promise<{ q?: string; situacao?: string; demo?: string }> }) {
  const sp = await searchParams;
  const rows = await adminStores({ q: sp.q, status: sp.situacao, demo: sp.demo === "1" });
  return <StoresView rows={plain(rows) as unknown as Parameters<typeof StoresView>[0]["rows"]} q={sp.q ?? ""} status={sp.situacao ?? ""} demo={sp.demo === "1"} />;
}
