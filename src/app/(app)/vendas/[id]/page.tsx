import { notFound } from "next/navigation";
import { pageSession, plain, safe } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { getOrder } from "@/server/services/sales";
import { allowedFulfillment } from "@/server/services/crm";
import { getReferenceDate } from "@/server/services/settings";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { LOT_SOURCE_LABEL } from "@/lib/constants";
import { dateKey } from "@/lib/dates";
import { OrderDetailView } from "./OrderDetailView";

export const metadata = { title: "Pedido" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await pageSession();
  const { id } = await params;
  const o = await safe(() => getOrder(s, id));
  if (!o) notFound();
  const itemIds = o.items.flatMap((i) => i.allocations.map((a) => a.lot.purchaseItemId)).filter(Boolean) as string[];
  const [pitems, warehouse, campaign, ref] = await Promise.all([
    prisma.purchaseItem.findMany({ where: { id: { in: itemIds } }, include: { purchase: { select: { reference: true } } } }),
    o.warehouseId ? prisma.warehouse.findUnique({ where: { id: o.warehouseId } }) : null,
    o.campaignId ? prisma.campaign.findUnique({ where: { id: o.campaignId }, select: { name: true } }) : null,
    getReferenceDate(s.orgId),
  ]);
  const ref2 = new Map(pitems.map((p) => [p.id, p.purchase.reference]));
  const lotLabels: Record<string, string> = {};
  for (const it of o.items)
    for (const a of it.allocations) {
      const l = a.lot;
      lotLabels[l.id] = `${(l.purchaseItemId && ref2.get(l.purchaseItemId)) || LOT_SOURCE_LABEL[l.sourceType] || l.sourceType} · ${l.receivedAt ? dateKey(l.receivedAt, s.tz) : "sem data"}`;
    }
  await trackUsage(prisma, s.orgId, s.userId, "vendas", "detalhe-pedido");
  return (
    <OrderDetailView
      o={plain(o)}
      lotLabels={lotLabels}
      warehouseName={warehouse?.name ?? "—"}
      campaignName={campaign?.name ?? null}
      next={o.status === "CONFIRMED" ? allowedFulfillment(o.fulfillmentStatus) : []}
      today={ref}
      perms={{ costs: can(s.role, "inventory:costs"), cancel: can(s.role, "orders:cancel"), returns: can(s.role, "returns:approve") }}
    />
  );
}
