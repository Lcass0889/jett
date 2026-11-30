import { describe, expect, it } from "vitest";
import { fulfillmentFrom, mapWebhookOrder, refundsFrom } from "@/server/stores/adapters/shopify";
import { mapOrder as mapWooOrder, mapRefunds } from "@/server/stores/adapters/woocommerce";
import { fulfillmentOf as nuvemFulfillment } from "@/server/stores/adapters/nuvemshop";
import { fulfillmentOf as trayFulfillment } from "@/server/stores/adapters/tray";
import { fulfillmentOf as liFulfillment } from "@/server/stores/adapters/loja-integrada";
import { fulfillmentOf as vtexFulfillment } from "@/server/stores/adapters/vtex";

describe("envio informado pela loja", () => {
  it("Shopify: enviado com rastreio; entregue só quando a transportadora confirma; parcial não conta", () => {
    const ok = { status: "SUCCESS", displayStatus: "IN_TRANSIT", tracking: { number: "QB123BR", company: "Correios" } };
    expect(fulfillmentFrom("FULFILLED", [ok])).toEqual({ status: "ENVIADO", trackingCode: "QB123BR", carrier: "Correios" });
    expect(fulfillmentFrom("FULFILLED", [{ ...ok, displayStatus: "DELIVERED" }])?.status).toBe("ENTREGUE");
    expect(fulfillmentFrom("PARTIALLY_FULFILLED", [ok])).toBeNull();
    expect(fulfillmentFrom("FULFILLED", [{ ...ok, status: "CANCELLED" }])).toBeNull();
  });

  it("Shopify (webhook): fulfillment_status + shipment_status", () => {
    const o = mapWebhookOrder({ id: 1, order_number: 1001, financial_status: "paid", fulfillment_status: "fulfilled", fulfillments: [{ status: "success", tracking_number: "AA1BR", tracking_company: "Correios", shipment_status: "delivered" }], line_items: [] });
    expect(o?.fulfillment).toEqual({ status: "ENTREGUE", trackingCode: "AA1BR", carrier: "Correios" });
  });

  it("Nuvemshop, Tray, Loja Integrada e VTEX", () => {
    expect(nuvemFulfillment({ fulfillment_orders: [{ status: "DISPATCHED", tracking_info: { code: "X1" } }] })).toEqual({ status: "ENVIADO", trackingCode: "X1", carrier: null });
    expect(nuvemFulfillment({ fulfillment_orders: [{ status: "DELIVERED" }, { status: "DELIVERED" }] })?.status).toBe("ENTREGUE");
    expect(nuvemFulfillment({ fulfillment_orders: [{ status: "PACKED" }] })).toBeNull();
    expect(trayFulfillment("ENVIADO", { sending_code: "T9", shipment: "Sedex" })).toEqual({ status: "ENVIADO", trackingCode: "T9", carrier: "Sedex" });
    expect(trayFulfillment("FINALIZADO", {})?.status).toBe("ENTREGUE");
    expect(trayFulfillment("A ENVIAR", {})).toBeNull();
    expect(liFulfillment({ situacao: { codigo: "pedido_enviado" }, envios: [{ objeto: "LI7" }] })).toEqual({ status: "ENVIADO", trackingCode: "LI7", carrier: null });
    expect(liFulfillment({ situacao: { codigo: "pedido_pago" } })).toBeNull();
    expect(vtexFulfillment({ status: "invoiced", packageAttachment: { packages: [{ trackingNumber: "V1", courier: "Loggi" }] } })).toEqual({ status: "ENVIADO", trackingCode: "V1", carrier: "Loggi" });
    expect(vtexFulfillment({ status: "invoiced", packageAttachment: { packages: [{ courierStatus: { finished: true } }] } })?.status).toBe("ENTREGUE");
    expect(vtexFulfillment({ status: "handling" })).toBeNull();
  });

  it("WooCommerce: concluído = entregue", () => {
    const o = mapWooOrder({ id: 5, status: "completed", line_items: [], meta_data: [{ key: "_correios_tracking_code", value: "BR1,BR2" }] });
    expect(o?.fulfillment).toEqual({ status: "ENTREGUE", trackingCode: "BR1", carrier: null });
    expect(mapWooOrder({ id: 6, status: "processing", line_items: [] })?.fulfillment).toBeUndefined();
  });
});

describe("devoluções informadas pela loja", () => {
  it("Shopify: separa peças que voltaram ao estoque das que não voltaram", () => {
    const r = refundsFrom([
      {
        id: "77",
        amountCents: 15000,
        lines: [
          { quantity: 1, restockType: "RETURN", productId: "p1", variantId: "v1", sku: "A" },
          { quantity: 1, restockType: "NO_RESTOCK", productId: "p2", variantId: "v2", sku: "B" },
        ],
      },
      { id: "78", amountCents: 990, lines: [] },
    ]);
    expect(r).toEqual([
      { externalId: "77", amountCents: 15000, restock: true, lines: [{ externalProductId: "p1", externalVariantId: "v1", sku: "A", quantity: 1 }] },
      { externalId: "77:sem-estoque", amountCents: 0, restock: false, lines: [{ externalProductId: "p2", externalVariantId: "v2", sku: "B", quantity: 1 }] },
      { externalId: "78", amountCents: 990, restock: false, lines: [] },
    ]);
  });

  it("WooCommerce: quantidades negativas viram positivas e o estoque fica para a equipe conferir", () => {
    const r = mapRefunds([{ id: 9, amount: "-89.90", line_items: [{ product_id: 3, variation_id: 0, sku: "DRY-M", quantity: -1 }] }]);
    expect(r).toEqual([{ externalId: "9", amountCents: 8990, restock: false, restockUnknown: true, lines: [{ externalProductId: "3", externalVariantId: null, sku: "DRY-M", quantity: 1 }] }]);
  });
});
