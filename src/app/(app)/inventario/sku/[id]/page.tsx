import { pageSession, plain, safe } from "@/server/page";
import { prisma } from "@/server/db";
import { trackUsage } from "@/server/audit/audit";
import { listMovements } from "@/server/services/inventory";
import { skuDetail } from "@/server/services/inventory-queries";
import { Card, EmptyState, ButtonLink } from "@/components/ui";
import { SkuView } from "./SkuView";

export const metadata = { title: "Detalhe do SKU" };
const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

export default async function SkuPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const { id } = await params;
  const sp = await searchParams;
  const d = await safe(() => skuDetail(s, id));
  if (!d)
    return (
      <Card>
        <EmptyState title="Produto não encontrado" description="Ele não existe nesta organização ou você não tem acesso." action={<ButtonLink href="/inventario?tab=produtos">Voltar aos produtos</ButtonLink>} />
      </Card>
    );
  const movements = await listMovements(s, { productId: id, type: sp.tipo, warehouseId: sp.mdeposito, page: num(sp.mpagina), pageSize: 15 });
  await trackUsage(prisma, s.orgId, s.userId, "inventario", "sku:detalhe");
  // rótulo de cada lote: referência da compra ou origem + data
  const refByItem = new Map<string, string>();
  for (const p of d.purchases) for (const it of p.items) refByItem.set(it.id, p.reference ?? "compra");
  const lotLabels: Record<string, string> = {};
  for (const l of d.lots) {
    const ref = l.purchaseItemId ? refByItem.get(l.purchaseItemId) : null;
    lotLabels[l.id] = `${ref ?? (l.sourceType === "LEGACY" ? "Legado" : l.sourceType === "ADJUSTMENT" ? "Ajuste" : l.sourceType === "TRANSFER" ? "Transferência" : l.sourceType === "IMPORT" ? "Importação" : "Lote")} · ${l.receivedAt ? l.receivedAt.toISOString().slice(0, 10) : "sem data"}`;
  }
  return <SkuView d={plain(d)} movements={plain(movements)} lotLabels={lotLabels} highlight={sp.lote ?? null} />;
}
