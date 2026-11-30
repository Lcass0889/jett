import { pageSession, plain } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { trackUsage } from "@/server/audit/audit";
import { listMovements, listProducts, listWarehouses } from "@/server/services/inventory";
import { listPurchases } from "@/server/services/purchases";
import { inventoryOverview } from "@/server/services/dashboard";
import { getReferenceDate, getSettings } from "@/server/services/settings";
import { IMPORT_KINDS, listImportBatches } from "@/server/services/importer";
import { inventoryTabCounts, listDueLots, listInstallments, listLots, listStock, lotMetricsPriority, overviewExtras, replenishmentQueue, stockFilterOptions } from "@/server/services/inventory-queries";
import { stockFiltersFromParams } from "@/server/services/inventory-params";
import { InventoryHeader } from "./_components/InventoryView";
import { CostsNotice } from "./_components/shared";
import { OverviewTab } from "./_components/OverviewTab";
import { ProductsTab } from "./_components/ProductsTab";
import { MovementsTab } from "./_components/MovementsTab";
import { PurchasesTab } from "./_components/PurchasesTab";
import { StagnantTab } from "./_components/StagnantTab";
import { DueTab } from "./_components/DueTab";
import { TurnoverTab } from "./_components/TurnoverTab";
import { SmartTab } from "./_components/SmartTab";
import { smartStockCount, smartStockPage } from "@/server/services/smart-stock";

export const metadata = { title: "Inventário inteligente" };

const COST_TABS = new Set(["compras", "visao", "parado", "prazos", "giro"]);
const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

export default async function InventarioPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const costs = can(s.role, "inventory:costs");
  const canWrite = can(s.role, "inventory:write");
  const tab = sp.tab ?? "avisos";
  const smart = tab === "avisos" ? await smartStockPage(s) : null;
  const counts = { ...(await inventoryTabCounts(s, costs)), avisos: smart ? smart.groups.count : await smartStockCount(s.orgId) };
  await trackUsage(prisma, s.orgId, s.userId, "inventario", `aba:${tab}`);

  let body: React.ReactNode;
  if (COST_TABS.has(tab) && !costs) body = <CostsNotice />;
  else if (smart) body = <SmartTab data={plain(smart)} perms={{ write: canWrite, costs, settings: can(s.role, "settings:write"), orders: can(s.role, "orders:write") }} />;
  else if (tab === "produtos") {
    const [data, warehouses] = await Promise.all([
      listProducts(s, { q: sp.q, category: sp.categoria, status: sp.status, active: sp.ativos ?? "ativos", page: num(sp.pagina), pageSize: 15 }),
      listWarehouses(s.orgId),
    ]);
    body = <ProductsTab data={plain(data)} lowStock={counts.lowStock} warehouses={plain(warehouses)} canWrite={canWrite} />;
  } else if (tab === "movimentacoes") {
    const [data, warehouses] = await Promise.all([listMovements(s, { q: sp.mq, type: sp.tipo, warehouseId: sp.mdeposito, page: num(sp.mpagina), pageSize: 25 }), listWarehouses(s.orgId)]);
    body = <MovementsTab data={plain(data)} warehouses={plain(warehouses)} />;
  } else if (tab === "compras") {
    const [purchases, lots, options, batches] = await Promise.all([
      listPurchases(s, { q: sp.cq, page: num(sp.pagina), pageSize: 12 }),
      listLots(s, { q: sp.lq, warehouseId: sp.lwh, sourceType: sp.lsrc, page: num(sp.plote), pageSize: 12 }),
      stockFilterOptions(s),
      listImportBatches(s),
    ]);
    body = (
      <PurchasesTab
        purchases={plain(purchases)}
        lots={plain(lots)}
        suppliers={options.suppliers.map((x) => ({ id: x.id, name: x.name }))}
        warehouses={options.warehouses.filter((w) => w.active).map((w) => ({ id: w.id, name: w.name }))}
        canWrite={canWrite}
        importKinds={IMPORT_KINDS}
        batches={plain(batches)}
      />
    );
  } else if (tab === "parado") {
    const f = stockFiltersFromParams(sp, { onlyStagnant: true });
    const [queue, replenish, stock, options] = await Promise.all([lotMetricsPriority(s, { warehouseId: f.warehouseId, category: f.category, supplierId: f.supplierId }), replenishmentQueue(s), listStock(s, f), stockFilterOptions(s)]);
    body = <StagnantTab queue={plain(queue)} replenish={plain(f.warehouseId || f.category || f.supplierId ? [] : replenish)} stock={plain(stock)} options={plain(options)} />;
  } else if (tab === "prazos") {
    const f = { warehouseId: sp.deposito, category: sp.categoria, supplierId: sp.fornecedor };
    const status = sp.situacao ?? "ABERTAS";
    const [all, dueLots, overview, options, ref] = await Promise.all([listInstallments(s, { supplierId: f.supplierId }), listDueLots(s, f), inventoryOverview(s, f), stockFilterOptions(s), getReferenceDate(s.orgId)]);
    const catIds = f.category ? new Set((await prisma.product.findMany({ where: { organizationId: s.orgId, category: f.category }, select: { id: true } })).map((p) => p.id)) : null;
    const totalsByPurchase: Record<string, number> = {};
    for (const i of all) totalsByPurchase[i.purchaseId] = (totalsByPurchase[i.purchaseId] ?? 0) + 1;
    let installments = all.filter((i) => (!f.warehouseId || i.purchase.warehouseId === f.warehouseId));
    if (catIds) {
      const items = await prisma.purchaseItem.findMany({ where: { purchaseId: { in: installments.map((i) => i.purchaseId) } }, select: { purchaseId: true, productId: true } });
      const ok = new Set(items.filter((it) => catIds.has(it.productId)).map((it) => it.purchaseId));
      installments = installments.filter((i) => ok.has(i.purchaseId));
    }
    installments = installments.filter((r) => (status === "TODAS" ? true : status === "ABERTAS" ? r.openCents > 0 : r.status === status));
    body = <DueTab installments={plain(installments)} dueLots={plain(dueLots)} cards={plain(overview.cards)} refDate={ref} options={plain(options)} canWrite={canWrite} totalsByPurchase={totalsByPurchase} />;
  } else if (tab === "giro") {
    const f = stockFiltersFromParams({ ...sp, por: "sku" }, { sort: "cobertura", dir: "asc", pageSize: 20 });
    const [stock, options, settings, ref] = await Promise.all([listStock(s, f), stockFilterOptions(s), getSettings(s.orgId), getReferenceDate(s.orgId)]);
    body = <TurnoverTab stock={plain(stock)} settings={settings.inventory} refDate={ref} options={plain(options)} />;
  } else {
    const f = { warehouseId: sp.deposito, category: sp.categoria, supplierId: sp.fornecedor };
    const [overview, extras, options, settings] = await Promise.all([inventoryOverview(s, f), overviewExtras(s, f), stockFilterOptions(s), getSettings(s.orgId)]);
    body = <OverviewTab overview={plain(overview)} extras={plain(extras)} settings={settings.inventory} options={plain(options)} />;
  }

  return (
    <div className="mx-auto max-w-[1400px]">
      <InventoryHeader tab={tab} counts={counts} costs={costs} />
      {body}
    </div>
  );
}
