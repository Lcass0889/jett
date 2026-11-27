import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pageSession, plain, safe } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { getPurchase } from "@/server/services/purchases";
import { getReferenceDate } from "@/server/services/settings";
import { Card, EmptyState, ButtonLink, PageHeader } from "@/components/ui";
import { CostsNotice } from "../../_components/shared";
import { PurchaseView } from "./PurchaseView";

export const metadata = { title: "Compra" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await pageSession();
  const { id } = await params;
  const back = (
    <Link href="/inventario?tab=compras" className="inline-flex items-center gap-1 hover:text-ink">
      <ArrowLeft className="size-3.5" /> Compras e lotes
    </Link>
  );
  if (!can(s.role, "inventory:costs"))
    return (
      <div className="mx-auto max-w-4xl">
        <PageHeader breadcrumb={back} title="Compra" />
        <CostsNotice />
      </div>
    );
  const p = await safe(() => getPurchase(s, id));
  if (!p)
    return (
      <Card>
        <EmptyState title="Compra não encontrada" description="Ela não existe nesta organização." action={<ButtonLink href="/inventario?tab=compras">Voltar</ButtonLink>} />
      </Card>
    );
  const ref = await getReferenceDate(s.orgId);
  return <PurchaseView p={plain(p)} refDate={ref} canWrite={can(s.role, "inventory:write")} />;
}
