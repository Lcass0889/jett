/**
 * Seed de ESTRESSE (opcional, separado do seed normal): organização "Estresse 60k" com 60.000 SKUs fictícios,
 * lotes, compras/parcelas, vendas com alocações FIFO-simplificadas e casos de estoque parado, giro alto e dados faltantes.
 * Uso: npm run db:stress   (depois: npm run bench)
 * Idempotente: se a organização já existir, não faz nada.
 */
import { randomUUID } from "node:crypto";
import { prisma } from "../src/server/db";
import { hashPassword } from "../src/server/auth/session-core";
import { orgSettingsSchema } from "../src/server/services/settings";
import { ensureMetricsFresh } from "../src/server/services/intelligence";

const N = Number(process.env.STRESS_SKUS ?? 60_000);
const DAY = 86_400_000;
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); // determinístico
const int = (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1));
const id = () => randomUUID().replace(/-/g, "").slice(0, 25);
const ago = (d: number) => new Date(Date.now() - d * DAY);

async function inChunks<T>(rows: T[], size: number, fn: (c: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

async function main() {
  if (await prisma.organization.findUnique({ where: { slug: "estresse-60k" } })) {
    console.log("Organização de estresse já existe. Nada foi alterado.");
    return;
  }
  const t0 = Date.now();
  const org = await prisma.organization.create({ data: { name: "Estresse 60k (fictícia)", slug: "estresse-60k", settings: JSON.stringify(orgSettingsSchema.parse({ dataMode: "DEMO" })) } });
  const user = await prisma.user.create({ data: { name: "Usuária de Estresse", email: "estresse@xiters.local", passwordHash: await hashPassword("xiters123") } });
  await prisma.membership.create({ data: { organizationId: org.id, userId: user.id, role: "ADMIN" } });
  const wh = [id(), id()];
  await prisma.warehouse.createMany({ data: [{ id: wh[0], organizationId: org.id, name: "CD Principal", isDefault: true }, { id: wh[1], organizationId: org.id, name: "CD Secundário" }] });
  const suppliers = Array.from({ length: 50 }, (_, i) => ({ id: id(), organizationId: org.id, name: `Fornecedor ${String(i + 1).padStart(2, "0")}` }));
  await prisma.supplier.createMany({ data: suppliers });

  const products: { id: string; organizationId: string; sku: string; name: string; category: string; priceCents: number; tracksStock: boolean; quantity: number; minQuantity: number; description: string }[] = [];
  const lots: Record<string, unknown>[] = [];
  const purchases: Record<string, unknown>[] = [];
  const items: Record<string, unknown>[] = [];
  const installments: Record<string, unknown>[] = [];
  const payments: Record<string, unknown>[] = [];
  const orders: Record<string, unknown>[] = [];
  const orderItems: Record<string, unknown>[] = [];
  const allocations: Record<string, unknown>[] = [];
  const movements: Record<string, unknown>[] = [];
  const receipts: Record<string, unknown>[] = [];
  let orderNo = 100000;

  let currentPurchase: { id: string; total: number; items: number; received: Date; supplier: string; warehouse: string } | null = null;
  const flushPurchase = () => {
    if (!currentPurchase) return;
    const p = currentPurchase;
    purchases.push({ id: p.id, organizationId: org.id, supplierId: p.supplier, warehouseId: p.warehouse, reference: `STR-${p.id.slice(0, 10)}`, orderedAt: new Date(p.received.getTime() - 5 * DAY), receivedAt: p.received, status: "RECEIVED", totalCostCents: p.total });
    const n = int(1, 3);
    const base = Math.floor(p.total / n);
    for (let k = 0; k < n; k++) {
      const amount = k === n - 1 ? p.total - base * (n - 1) : base;
      const due = new Date(p.received.getTime() + (k + 1) * 30 * DAY);
      const instId = id();
      installments.push({ id: instId, organizationId: org.id, purchaseId: p.id, number: k + 1, dueDate: due, amountCents: amount });
      const r = rnd();
      if (due.getTime() < Date.now() && r < 0.8) payments.push({ id: id(), organizationId: org.id, installmentId: instId, paidAt: due, amountCents: amount });
      else if (r < 0.15) payments.push({ id: id(), organizationId: org.id, installmentId: instId, paidAt: ago(1), amountCents: Math.floor(amount / 2) });
    }
    currentPurchase = null;
  };

  for (let i = 0; i < N; i++) {
    const pid = id();
    const price = int(990, 99900);
    const kind = rnd();
    let qty = 0;
    if (!currentPurchase || currentPurchase.items >= 10) {
      flushPurchase();
      currentPurchase = { id: id(), total: 0, items: 0, received: ago(int(5, 400)), supplier: suppliers[int(0, 49)].id, warehouse: wh[rnd() < 0.8 ? 0 : 1] };
    }
    const nLots = kind < 0.1 ? 0 : kind < 0.7 ? 1 : 2;
    if (kind < 0.1) {
      // legado sem custo/data (dados faltantes)
      const q = int(1, 50);
      lots.push({ id: id(), organizationId: org.id, productId: pid, warehouseId: wh[0], receivedAt: null, quantityReceived: q, quantityRemaining: q, unitCostCents: null, sourceType: "LEGACY", createdAt: ago(500) });
      qty += q;
    }
    for (let l = 0; l < nLots; l++) {
      const cost = Math.floor(price * (0.4 + rnd() * 0.3));
      const received = l === 0 ? currentPurchase.received : ago(int(1, 60));
      const recQty = int(5, 200);
      const itemId = id();
      const purchaseId = l === 0 ? currentPurchase.id : null;
      if (purchaseId) {
        items.push({ id: itemId, purchaseId, productId: pid, quantity: recQty, unitCostCents: cost });
        currentPurchase.total += recQty * cost;
        currentPurchase.items++;
      }
      const lotId = id();
      // vendas: 45% dos SKUs com vendas; giro alto em 10%
      const r = rnd();
      const sold = r < 0.1 ? int(Math.floor(recQty * 0.5), recQty) : r < 0.45 ? int(0, Math.floor(recQty * 0.4)) : 0;
      lots.push({ id: lotId, organizationId: org.id, productId: pid, warehouseId: currentPurchase.warehouse, purchaseItemId: purchaseId ? itemId : null, receivedAt: received, quantityReceived: recQty, quantityRemaining: recQty - sold, unitCostCents: cost, sourceType: purchaseId ? "PURCHASE" : "ADJUSTMENT", createdAt: received });
      movements.push({ id: id(), organizationId: org.id, productId: pid, lotId, warehouseId: currentPurchase.warehouse, type: purchaseId ? "PURCHASE_RECEIPT" : "ADJUSTMENT_IN", quantityDelta: recQty, reason: "Carga de estresse", createdAt: received });
      qty += recQty - sold;
      if (sold > 0) {
        const daysSince = Math.max(1, Math.floor((Date.now() - received.getTime()) / DAY));
        const soldAt = ago(int(0, Math.min(daysSince - 1, 120)));
        const oid = id();
        const oiId = id();
        const total = sold * price;
        orders.push({ id: oid, organizationId: org.id, number: ++orderNo, channel: ["LOJA_FISICA", "LOJA_VIRTUAL", "B2B", "WHATSAPP"][int(0, 3)], status: "CONFIRMED", fulfillmentStatus: "CONCLUIDO", subtotalCents: total, totalCents: total, warehouseId: currentPurchase.warehouse, confirmedAt: soldAt, createdAt: soldAt, updatedAt: soldAt, receiptTracking: rnd() < 0.1 ? "UNKNOWN" : "TRACKED" });
        orderItems.push({ id: oiId, orderId: oid, productId: pid, skuSnapshot: `STR-${String(i + 1).padStart(6, "0")}`, nameSnapshot: `Produto de estresse ${i + 1}`, quantity: sold, unitPriceCents: price, totalCents: total, tracksStockSnapshot: true });
        allocations.push({ id: id(), organizationId: org.id, orderItemId: oiId, lotId, quantity: sold, unitCostCents: cost, netRevenueCents: total, soldAt, createdAt: soldAt });
        movements.push({ id: id(), organizationId: org.id, productId: pid, lotId, warehouseId: currentPurchase.warehouse, type: "SALE", quantityDelta: -sold, reason: "Venda (estresse)", orderId: oid, createdAt: soldAt });
        if (rnd() < 0.8) receipts.push({ id: id(), organizationId: org.id, orderId: oid, receivedAt: soldAt, amountCents: total });
      }
    }
    products.push({ id: pid, organizationId: org.id, sku: `STR-${String(i + 1).padStart(6, "0")}`, name: `Produto de estresse ${i + 1}`, category: `Categoria ${String((i % 20) + 1).padStart(2, "0")}`, priceCents: price, tracksStock: true, quantity: qty, minQuantity: int(0, 10), description: "" });
  }
  flushPurchase();
  console.log(`Gerado em memória em ${Date.now() - t0} ms: ${products.length} SKUs, ${lots.length} lotes, ${purchases.length} compras, ${orders.length} vendas.`);

  const t1 = Date.now();
  await inChunks(products, 2000, (c) => prisma.product.createMany({ data: c }));
  await inChunks(purchases, 2000, (c) => prisma.purchase.createMany({ data: c as never }));
  await inChunks(items, 2000, (c) => prisma.purchaseItem.createMany({ data: c as never }));
  await inChunks(installments, 2000, (c) => prisma.supplierInstallment.createMany({ data: c as never }));
  await inChunks(payments, 2000, (c) => prisma.supplierPayment.createMany({ data: c as never }));
  await inChunks(lots, 2000, (c) => prisma.inventoryLot.createMany({ data: c as never }));
  await inChunks(orders, 2000, (c) => prisma.order.createMany({ data: c as never }));
  await inChunks(orderItems, 2000, (c) => prisma.orderItem.createMany({ data: c as never }));
  await inChunks(allocations, 2000, (c) => prisma.saleLotAllocation.createMany({ data: c as never }));
  await inChunks(movements, 2000, (c) => prisma.inventoryMovement.createMany({ data: c as never }));
  await inChunks(receipts, 2000, (c) => prisma.customerReceipt.createMany({ data: c as never }));
  console.log(`Inserção em lotes: ${Date.now() - t1} ms`);

  const t2 = Date.now();
  const r = await ensureMetricsFresh(org.id, true);
  console.log(`Recálculo completo do motor (snapshots): ${Date.now() - t2} ms`, r);
  console.log("Login de estresse: estresse@xiters.local / xiters123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
