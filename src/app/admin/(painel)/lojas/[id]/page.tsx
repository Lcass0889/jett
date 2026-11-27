import { notFound } from "next/navigation";
import { plain, safe } from "@/server/page";
import { adminStoreDetail } from "@/server/admin/service";
import { StoreView } from "./StoreView";

export const metadata = { title: "Loja" };

export default async function AdminLoja({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await safe(() => adminStoreDetail(id));
  if (!d) notFound();
  return <StoreView d={plain(d) as unknown as Parameters<typeof StoreView>[0]["d"]} />;
}
