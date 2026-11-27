import { describe, expect, it } from "vitest";
import { computeStockMetrics, computeInventoryCards, DEFAULT_ENGINE_SETTINGS, type EngineInput } from "@/lib/stock-engine";
import { addDays } from "@/lib/dates";
import { allocateProportional } from "@/lib/money";

const REF = "2026-06-30";

/** Cenário da seção 5.5.2.4 (T21) e SKU pago sem venda há 120 dias (T22). */
function scenario(): EngineInput {
  const allocations = [];
  const orders = new Map();
  // 40 unidades a R$ 120,00 nos últimos 30 dias, todas recebidas
  for (let i = 0; i < 40; i++) {
    const soldAt = addDays(REF, -(i % 30));
    allocations.push({ lotId: "L1", orderId: `O${i}`, quantity: 1, returnedQuantity: 0, netRevenueCents: 12000, returnedRevenueCents: 0, unitCostCents: 8000, soldAt, reversed: false });
    orders.set(`O${i}`, { netTotalCents: 12000, receivedCents: 12000, tracking: "TRACKED" });
  }
  return {
    ref: REF,
    settings: DEFAULT_ENGINE_SETTINGS,
    products: [
      { id: "P1", sku: "RUN-PRO-42", name: "Tênis", category: "Calçados", active: true, tracksStock: true, minQuantity: 5, priceCents: 12000 },
      { id: "P2", sku: "JAQ-01", name: "Jaqueta", category: "Vestuário", active: true, tracksStock: true, minQuantity: 0, priceCents: 30000 },
    ],
    lots: [
      { id: "L1", productId: "P1", warehouseId: "W1", warehouseName: "Central", receivedAt: addDays(REF, -90), createdAt: addDays(REF, -90), quantityReceived: 100, quantityRemaining: 60, quantityTransferredOut: 0, unitCostCents: 8000, sourceType: "PURCHASE", purchaseId: "C1", purchaseItemId: "I1", supplierId: "S1", supplierName: "Fornecedor A" },
      { id: "L2", productId: "P2", warehouseId: "W1", warehouseName: "Central", receivedAt: addDays(REF, -120), createdAt: addDays(REF, -120), quantityReceived: 20, quantityRemaining: 20, quantityTransferredOut: 0, unitCostCents: 15000, sourceType: "PURCHASE", purchaseId: "C2", purchaseItemId: "I2", supplierId: "S1", supplierName: "Fornecedor A" },
    ],
    purchases: [
      {
        id: "C1",
        items: [{ id: "I1", quantity: 100, unitCostCents: 8000 }],
        installments: [
          { id: "N1", purchaseItemId: null, dueDate: addDays(REF, -60), amountCents: 400000, payments: [{ paidAt: addDays(REF, -60), amountCents: 400000 }] },
          { id: "N2", purchaseItemId: null, dueDate: addDays(REF, 7), amountCents: 400000, payments: [] },
        ],
      },
      { id: "C2", items: [{ id: "I2", quantity: 20, unitCostCents: 15000 }], installments: [{ id: "N3", purchaseItemId: null, dueDate: addDays(REF, -100), amountCents: 300000, payments: [{ paidAt: addDays(REF, -100), amountCents: 300000 }] }] },
    ],
    allocations,
    orders,
    movements: [],
  };
}

describe("motor de inteligência de estoque", () => {
  it("T21 — exemplo de compra/lote da seção 5.5.2.4", () => {
    const { lots, products } = computeStockMetrics(scenario());
    const l1 = lots.find((l) => l.lotId === "L1")!;
    expect(l1.quantityRemaining).toBe(60);
    expect(l1.capitalCents).toBe(480000);
    expect(l1.paidCapitalCents).toBe(240000);
    expect(l1.commercialCents).toBe(480000);
    expect(l1.commercialBp).toBe(6000);
    expect(l1.financialCents).toBe(480000);
    expect(l1.financialBp).toBe(6000);
    expect(l1.financialStatus).toBe("PARCIAL");
    expect(l1.originalCostCents! - l1.financialCents!).toBe(320000);
    expect(l1.depletionDays).toBe(45);
    expect(l1.supplierStatus).toBe("PARCIAL");
    expect(l1.outstandingCents).toBe(400000);
    expect(l1.dueRisk).toBe("GIRO_APOS_VENCIMENTO");
    expect(l1.flags).toContain("GIRO_APOS_VENCIMENTO");
    const p1 = products.find((p) => p.productId === "P1" && p.warehouseKey === "ALL")!;
    expect(p1.coverageDays).toBe(45);
    expect(p1.velocity).toBeCloseTo(40 / 30, 10);
  });

  it("T22 — SKU pago sem venda há 120 dias: alerta e sem previsão (sem divisão por zero)", () => {
    const { lots, products } = computeStockMetrics(scenario());
    const l2 = lots.find((l) => l.lotId === "L2")!;
    expect(l2.supplierStatus).toBe("PAGO");
    expect(l2.flags).toContain("PAGO_PARADO");
    expect(l2.priorityGroup).toBe(1);
    expect(l2.depletionDays).toBeNull();
    const p2 = products.find((p) => p.productId === "P2" && p.warehouseKey === "ALL")!;
    expect(p2.coverageDays).toBeNull();
    expect(p2.daysWithoutSale).toBe(120);
    expect(p2.neverSold).toBe(true);
  });

  it("T23 — venda a prazo não recebida não aumenta recuperação financeira", () => {
    const s = scenario();
    s.orders.set("O0", { netTotalCents: 12000, receivedCents: 0, tracking: "TRACKED" });
    const l1 = computeStockMetrics(s).lots.find((l) => l.lotId === "L1")!;
    expect(l1.commercialCents).toBe(480000);
    expect(l1.financialCents).toBe(468000);
  });

  it("recebimento desconhecido → recuperação financeira não mensurada", () => {
    const s = scenario();
    s.orders.set("O1", { netTotalCents: 12000, receivedCents: 0, tracking: "UNKNOWN" });
    const l1 = computeStockMetrics(s).lots.find((l) => l.lotId === "L1")!;
    expect(l1.financialStatus).toBe("NAO_MENSURADO");
    expect(l1.financialCents).toBeNull();
  });

  it("T27 — lote legado sem custo/data gera N/D e alerta de qualidade, totais parciais", () => {
    const s = scenario();
    s.lots.push({ id: "L3", productId: "P2", warehouseId: "W1", warehouseName: "Central", receivedAt: null, createdAt: addDays(REF, -10), quantityReceived: 5, quantityRemaining: 5, quantityTransferredOut: 0, unitCostCents: null, sourceType: "LEGACY", purchaseId: null, purchaseItemId: null, supplierId: null, supplierName: null });
    const { lots, products } = computeStockMetrics(s);
    const l3 = lots.find((l) => l.lotId === "L3")!;
    expect(l3.capitalCents).toBeNull();
    expect(l3.ageDays).toBeNull();
    expect(l3.flags).toContain("DADOS_FALTANTES");
    expect(l3.missingFields).toEqual(expect.arrayContaining(["custo unitário", "data de recebimento"]));
    const cards = computeInventoryCards(lots, [], products, REF);
    expect(cards.unknownCostLots).toBe(1);
    expect(cards.capitalTotal).toBe(480000 + 300000);
  });

  it("cards não fazem dupla contagem de lotes em várias categorias", () => {
    const { lots, products } = computeStockMetrics(scenario());
    const cards = computeInventoryCards(lots, [], products, REF);
    expect(cards.stagnantCapital).toBe(300000); // apenas L2 está parado
    expect(cards.paidStagnantCapital).toBe(300000);
  });

  it("rateio por maior resto conserva centavos", () => {
    const parts = allocateProportional(1001, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1001);
    expect(parts).toEqual([334, 334, 333]);
    expect(allocateProportional(-100, [1, 2]).reduce((a, b) => a + b, 0)).toBe(-100);
  });
});
