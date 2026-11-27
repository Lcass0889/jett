import Link from "next/link";
import { pageSession, plain, safe } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { getCampaign, previewRecipients } from "@/server/services/mailx";
import { ensureMetricsFresh } from "@/server/services/intelligence";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { Card, EmptyState } from "@/components/ui";
import { mailxSupport } from "../../data";
import { CampaignEditor } from "./CampaignEditor";

export const metadata = { title: "Campanha · MailX" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await pageSession();
  const { id } = await params;
  const c = await safe(() => getCampaign(s, id));
  if (!c)
    return (
      <Card>
        <EmptyState
          title="Campanha não encontrada"
          description="Ela não existe ou pertence a outra organização."
          action={
            <Link href="/mailx?tab=campanhas" className="text-sm font-medium text-brand-700 hover:underline">
              Voltar às campanhas
            </Link>
          }
        />
      </Card>
    );
  const costs = can(s.role, "inventory:costs");
  const [support, preview] = await Promise.all([mailxSupport(s), previewRecipients(s, c.segment)]);
  // dados do produto para o aprovador (custos apenas para perfis autorizados)
  let productInfo: Record<string, unknown> | null = null;
  if (c.relatedProductId) {
    const product = await prisma.product.findFirst({ where: { id: c.relatedProductId, organizationId: s.orgId } });
    if (product) {
      productInfo = { id: product.id, sku: product.sku, name: product.name, priceCents: product.priceCents, tracksStock: product.tracksStock, quantity: product.quantity };
      if (costs) {
        await ensureMetricsFresh(s.orgId);
        const lots = await prisma.lotMetric.findMany({ where: { organizationId: s.orgId, productId: product.id }, orderBy: { receivedAt: { sort: "desc", nulls: "last" } } });
        const unitCost = lots.find((l) => l.unitCostCents != null)?.unitCostCents ?? null;
        productInfo = {
          ...productInfo,
          capitalCents: lots.length ? lots.reduce((a, l) => a + (l.capitalCents ?? 0), 0) : null,
          unitCostCents: unitCost,
          marginCents: unitCost != null ? product.priceCents - unitCost : null,
          paidStagnant: lots.some((l) => l.flags.includes("|PAGO_PARADO|")),
          stagnant: lots.some((l) => l.flags.includes("|PARADO_IDADE|") || l.flags.includes("|PARADO_SEM_VENDA|")),
        };
      }
    }
  }
  const orderIds = c.recipients.map((r) => r.attributedOrderId).filter(Boolean) as string[];
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds }, organizationId: s.orgId }, select: { id: true, number: true, totalCents: true } });
  const approver = c.approvedById ? await prisma.user.findUnique({ where: { id: c.approvedById }, select: { name: true } }) : null;
  await trackUsage(prisma, s.orgId, s.userId, "mailx", "campanha");
  return (
    <CampaignEditor
      campaign={plain({ ...c, approverName: approver?.name ?? null })}
      initialPreview={plain({ eligible: preview.eligible.map((x) => ({ id: x.id, name: x.name, email: x.email })), blocked: preview.blocked.map((b) => ({ id: b.customer.id, name: b.customer.name, email: b.customer.email, reason: b.reason })) })}
      products={support.products}
      productInfo={plain(productInfo)}
      attributed={orders}
      from={support.from}
      canApprove={can(s.role, "mail:approve")}
      costs={costs}
    />
  );
}
