import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createOrder, confirmOrder, registerReceipt } from "@/server/services/sales";
import { registerSupplierPayment } from "@/server/services/purchases";
import { addLot, transferStock } from "@/server/services/inventory";
import { listStock, exportStockCsv, listInstallments } from "@/server/services/inventory-queries";
import { inventoryOverview } from "@/server/services/dashboard";
import { recomputeProducts, ensureMetricsFresh } from "@/server/services/intelligence";
import { makeOrg, product, receive, qtyOf, lotsSum, T, type OrgFx } from "./helpers";
import { addDays, keyToDate } from "@/lib/dates";

let fx: OrgFx;
let corta: { id: string };
let trail: { id: string };

/** Confirma uma venda de 1 unidade numa data passada e registra recebimento (ou não). */
async function sellAt(productId: string, daysAgo: number, received = true) {
  const { order } = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId, quantity: 1 }] });
  const at = keyToDate(addDays(T, -daysAgo));
  await confirmOrder(fx.oper, order.id, { at });
  if (received) await registerReceipt(fx.oper, order.id, { amountCents: order.totalCents, receivedAt: addDays(T, -daysAgo) });
  return order;
}

beforeAll(async () => {
  fx = await makeOrg("Inventario");
  corta = await product(fx, "CORTA-VENTO-M", { price: 12000 });
  trail = await product(fx, "TRAIL-X-40", { price: 34990 });
  // 5.5.2.4: 100 un. a R$ 80, recebidas há 90 dias; R$ 4.000 pagos, R$ 4.000 vencem em 7 dias
  await receive(fx, corta.id, 100, 8000, 90, [
    { dueIn: -60, amount: 400000, paidDaysAgo: 60 },
    { dueIn: 7, amount: 400000 },
  ]);
  for (let i = 0; i < 40; i++) await sellAt(corta.id, i % 30);
  await receive(fx, trail.id, 20, 15000, 120, [{ dueIn: -90, amount: 300000, paidDaysAgo: 92 }]);
  await ensureMetricsFresh(fx.org.id, true);
});

const lotOf = (productId: string) => prisma.lotMetric.findFirstOrThrow({ where: { organizationId: fx.org.id, productId } });

describe("Inventário Inteligente (banco + motor)", () => {
  it("T21 — exemplo da seção 5.5.2.4 calculado a partir dos registros", async () => {
    const l = await lotOf(corta.id);
    expect(l.quantityRemaining).toBe(60);
    expect(l.capitalCents).toBe(480000);
    expect(l.paidCapitalCents).toBe(240000);
    expect(l.commercialBp).toBe(6000);
    expect(l.financialBp).toBe(6000);
    expect(l.originalCostCents! - l.financialCents!).toBe(320000);
    expect(l.depletionDays).toBe(45);
    expect(l.supplierStatus).toBe("PARCIAL");
    expect(l.dueRisk).toBe("GIRO_APOS_VENCIMENTO");
    const p = await prisma.productMetric.findFirstOrThrow({ where: { organizationId: fx.org.id, productId: corta.id, warehouseKey: "ALL" } });
    expect(p.coverageDays).toBe(45);
    expect(await qtyOf(corta.id)).toBe(await lotsSum(corta.id));
  });

  it("T22 — SKU pago sem venda há 120 dias: capital pago parado e sem previsão", async () => {
    const l = await lotOf(trail.id);
    expect(l.flags).toContain("|PAGO_PARADO|");
    expect(l.priorityGroup).toBe(1);
    expect(l.depletionDays).toBeNull();
    const p = await prisma.productMetric.findFirstOrThrow({ where: { organizationId: fx.org.id, productId: trail.id, warehouseKey: "ALL" } });
    expect(p.coverageDays).toBeNull();
    expect(p.daysWithoutSale).toBe(120);
    const ov = await inventoryOverview(fx.gestor, {});
    expect(ov.cards.paidStagnantCapital).toBe(300000);
  });

  it("T23 — venda a prazo não recebida: receita registrada sem aumentar recuperação financeira", async () => {
    const before = await lotOf(corta.id);
    await sellAt(corta.id, 0, false);
    await recomputeProducts(fx.org.id, [corta.id]);
    const after = await lotOf(corta.id);
    expect(after.commercialCents).toBe(before.commercialCents + 12000);
    expect(after.financialCents).toBe(before.financialCents);
  });

  it("T24 — duas parcelas com pagamento parcial e vencida; não duplica pagamento nem confunde com recuperação", async () => {
    const p = await product(fx, "PARC-2", { price: 3000 });
    const purchase = await receive(fx, p.id, 10, 1000, 40, [
      { dueIn: -10, amount: 5000 },
      { dueIn: 20, amount: 5000 },
    ]);
    const inst = await prisma.supplierInstallment.findMany({ where: { purchaseId: purchase.id }, orderBy: { number: "asc" } });
    await registerSupplierPayment(fx.gestor, { installmentId: inst[0].id, amountCents: 2000, paidAt: addDays(T, -5), requestId: "p1" });
    const dup = await registerSupplierPayment(fx.gestor, { installmentId: inst[0].id, amountCents: 2000, paidAt: addDays(T, -5), requestId: "p1" });
    expect(dup.duplicated).toBe(true);
    await expect(registerSupplierPayment(fx.gestor, { installmentId: inst[0].id, amountCents: 3001, paidAt: T })).rejects.toThrow(/acima do saldo/);
    await expect(registerSupplierPayment(fx.oper, { installmentId: inst[0].id, amountCents: 100, paidAt: T })).rejects.toMatchObject({ status: 403 });
    const rows = (await listInstallments(fx.gestor)).filter((r) => r.purchaseId === purchase.id);
    expect(rows.map((r) => [r.status, r.openCents])).toEqual([
      ["VENCIDO", 3000],
      ["A_VENCER", 5000],
    ]);
    const l = await lotOf(p.id);
    expect(l.supplierStatus).toBe("VENCIDO");
    expect(l.overdueCents).toBe(3000);
    expect(l.outstandingCents).toBe(8000);
    expect(l.paidFractionBp).toBe(2000);
    expect(l.financialStatus).toBe("NAO_RECUPERADO"); // pago ao fornecedor ≠ recuperado por vendas
  });

  it("T27 — SKU legado sem custo/data: N/D, alerta de qualidade e total parcial identificado", async () => {
    const p = await product(fx, "BONE-ABA", { price: 5990 });
    await prisma.$transaction((tx) => addLot(tx, fx.admin, { productId: p.id, warehouseId: fx.wh2.id, quantity: 15, unitCostCents: null, receivedAt: null, sourceType: "LEGACY", reason: "Saldo legado", movementType: "LEGACY" }));
    await recomputeProducts(fx.org.id, [p.id]);
    const l = await lotOf(p.id);
    expect(l.capitalCents).toBeNull();
    expect(l.ageDays).toBeNull();
    expect(l.flags).toContain("|DADOS_FALTANTES|");
    expect(l.missingFields).toMatch(/custo unitário/);
    const ov = await inventoryOverview(fx.gestor, {});
    expect(ov.cards.unknownCostLots).toBeGreaterThanOrEqual(1);
    expect(ov.cards.unknownCostUnits).toBeGreaterThanOrEqual(15);
  });

  it("T28 — filtros por depósito, idade e vencimento; CSV reconcilia; transferência preserva rastreio", async () => {
    await transferStock(fx.gestor, { productId: corta.id, fromWarehouseId: fx.wh.id, toWarehouseId: fx.wh2.id, quantity: 5, reason: "Abastecer loja" });
    expect(await qtyOf(corta.id)).toBe(await lotsSum(corta.id));
    const byWh = await listStock(fx.gestor, { view: "lote", warehouseId: fx.wh2.id, q: "CORTA" });
    expect(byWh.items).toHaveLength(1);
    expect(byWh.items[0].quantityRemaining).toBe(5);
    expect(byWh.items[0].ageDays).toBe(90); // idade herdada do lote original
    const old = await listStock(fx.gestor, { view: "lote", minAge: 100 });
    expect(old.items.map((r) => r.sku)).toContain("TRAIL-X-40");
    expect(old.items.every((r) => (r.ageDays ?? 0) >= 100)).toBe(true);
    const due = await listStock(fx.gestor, { view: "lote", dueBefore: addDays(T, 10) });
    expect(due.items.every((r) => r.nextDueDate && r.nextDueDate <= new Date(`${addDays(T, 10)}T23:59:59Z`))).toBe(true);
    const ov = await inventoryOverview(fx.gestor, { warehouseId: fx.wh2.id });
    const csv = await exportStockCsv(fx.gestor, { view: "lote", warehouseId: fx.wh2.id });
    const capCsv = csv.split("\n").slice(1).filter(Boolean).reduce((a, line) => a + Math.round(Number((line.split(";")[9] || "0").replace(",", ".")) * 100), 0);
    expect(capCsv).toBe(ov.cards.capitalTotal);
  });
});
