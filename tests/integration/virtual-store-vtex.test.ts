/**
 * VTEX simulada a partir da documentação oficial (developers.vtex.com / help.vtex.com):
 * - X-VTEX-API-AppKey / X-VTEX-API-AppToken; conta em {conta}.vtexcommercestable.com.br; Pricing em api.vtex.com/{conta}.
 * - Catálogo: GetProductAndSkuIds { data: { produto: [skus] }, range: { total, from, to } }; contexto do SKU
 *   (stockkeepingunitbyid) com ProductName, SkuName, AlternateIds.RefId, ProductCategories...
 * - Pricing em reais decimais (basePrice 299.9); OMS (pedidos) em CENTAVOS inteiros (value 61480).
 * - Logística: balance[] { warehouseId, totalQuantity, reservedQuantity, hasUnlimitedQuantity }. O pedido RESERVA
 *   (reservedQuantity) ao ser feito; o saldo total só baixa quando o pedido é faturado; cancelar libera a reserva.
 *   O que a loja vende é total − reservado.
 * - OMS: e-mail do comprador mascarado ("…@ct.vtex.com.br"); boleto traz payments[].url.
 * - Hook do OMS (POST /api/orders/hook/config): ping { hookConfig: "ping" } e depois
 *   { Domain, OrderId, State, LastState, LastChange, CurrentChange, Origin } com os cabeçalhos cadastrados no hook.
 * - Sem API de carrinho abandonado; sem "enviado" sem nota fiscal (o adaptador não implementa setFulfillment).
 */
import { expect } from "vitest";
import { connectWithKeys, handleWebhook } from "@/server/stores/engine";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, nextId, runVirtualStoreSuite, type Handler, type VirtualStore } from "./virtual-store-helpers";

const ACCOUNT = "lojavtex";
const HOST = `${ACCOUNT}.vtexcommercestable.com.br`;
const PRICING = "api.vtex.com";
const APP_KEY = "vtexappkey-lojavtex-ABCDEF";
const APP_TOKEN = "vtex-app-token-de-teste-0123456789";
const WH = "1_1";

type Sku = { id: number; productId: number; productName: string; skuName: string; refId: string; total: number; reserved: number; price: { basePrice: number; listPrice: number; costPrice: number | null; fixedPrices: unknown[] } };
type Order = { orderId: string; status: string; creationDate: string; email: string; first: string; last: string; items: { sku: number; qty: number; price: number }[]; group: string; url: string | null };

function make(): VirtualStore {
  const skus: Sku[] = [
    { id: 1, productId: 1, productName: "Tênis Run Pro 42", skuName: "Tênis Run Pro 42", refId: "RUN-PRO-42", total: 14, reserved: 0, price: { basePrice: 299.9, listPrice: 349.9, costPrice: 160, fixedPrices: [] } },
    { id: 2, productId: 2, productName: "Camiseta Dry", skuName: "P", refId: "DRY-P", total: 6, reserved: 0, price: { basePrice: 89.9, listPrice: 89.9, costPrice: null, fixedPrices: [] } },
    { id: 3, productId: 2, productName: "Camiseta Dry", skuName: "M", refId: "DRY-M", total: 4, reserved: 0, price: { basePrice: 89.9, listPrice: 89.9, costPrice: null, fixedPrices: [{ tradePolicyId: "1", value: 79.9, listPrice: 89.9, minQuantity: 1 }] } },
  ];
  const clients = [{ id: "a1b2c3", email: "cliente.vtex@example.com", firstName: "Cliente", lastName: "VTEX", phone: "+5511999990000", isNewsletterOptIn: true }];
  const orders = new Map<string, Order>();
  let hook: { filter: { type: string; status: string[] }; hook: { url: string; headers?: Record<string, string> } } | null = null;
  let pinged = 0;
  const bySku = (ref: string) => skus.find((s) => s.refId === ref)!;
  const byId = (id: number) => skus.find((s) => s.id === id)!;

  const api = new FakeApi("VTEX");
  const authed =
    (h: Handler): Handler =>
    (r, m) =>
      r.headers.get("x-vtex-api-appkey") === APP_KEY && r.headers.get("x-vtex-api-apptoken") === APP_TOKEN ? h(r, m) : { status: 401, text: "" };
  const route = (method: string, host: string, path: string, h: Handler) => api.on(method, host, new RegExp(`^${path}$`), authed(h));

  route("GET", HOST, "/api/logistics/pvt/configuration/warehouses", () => ({ json: [{ id: WH, name: "Principal", warehouseDocks: [], isActive: true }] }));
  route("GET", HOST, "/api/catalog_system/pvt/products/GetProductAndSkuIds", (r) => {
    // TODO confirmar com loja real: a doc lista categoryId; tratamos como opcional (sem ele vem o catálogo todo)
    const from = Number(r.query.get("_from") ?? 1);
    const to = Number(r.query.get("_to") ?? 10);
    const pids = [...new Set(skus.map((s) => s.productId))].sort((a, b) => a - b);
    const slice = pids.slice(from - 1, to);
    return { json: { data: Object.fromEntries(slice.map((p) => [String(p), skus.filter((s) => s.productId === p).map((s) => s.id)])), range: { total: pids.length, from, to } } };
  });
  route("GET", HOST, "/api/catalog_system/pvt/sku/stockkeepingunitbyid/(\\d+)", (_r, m) => {
    const s = byId(Number(m[1]));
    if (!s) return { status: 404, text: "" };
    return { json: { Id: s.id, ProductId: s.productId, NameComplete: `${s.productName} ${s.skuName}`, ProductName: s.productName, ProductDescription: "<p>Descrição</p>", SkuName: s.skuName, IsActive: true, IsProductActive: true, AlternateIds: { RefId: s.refId, Ean: null }, ProductCategoryIds: "/1/5/", ProductCategories: { "5": "Roupas e calçados", "1": "Moda" }, BrandName: "Marca" } };
  });
  route("GET", HOST, "/api/catalog_system/pvt/sku/stockkeepingunitByProductId/(\\d+)", (_r, m) => {
    const list = skus.filter((s) => s.productId === Number(m[1]));
    return list.length ? { json: list.map((s) => ({ Id: s.id, ProductId: s.productId, RefId: s.refId, Name: s.skuName, IsActive: true })) } : { status: 404, text: "" };
  });
  route("GET", PRICING, `/${ACCOUNT}/pricing/prices/(\\d+)`, (_r, m) => {
    const s = byId(Number(m[1]));
    return s ? { json: { itemId: String(s.id), markup: null, ...s.price } } : { status: 404, text: "" };
  });
  route("PUT", PRICING, `/${ACCOUNT}/pricing/prices/(\\d+)`, (r, m) => {
    const s = byId(Number(m[1]));
    if (!s) return { status: 404, text: "" };
    const b = r.json<{ basePrice?: number; listPrice?: number; costPrice?: number; markup?: number; fixedPrices?: unknown[] }>();
    if (b.basePrice !== undefined && b.costPrice !== undefined && b.markup !== undefined) return { status: 400, json: { message: "Send at most two of basePrice, costPrice and markup" } };
    s.price = { basePrice: b.basePrice ?? s.price.basePrice, listPrice: b.listPrice ?? s.price.listPrice, costPrice: b.costPrice ?? s.price.costPrice, fixedPrices: b.fixedPrices ?? [] };
    return { text: "" };
  });
  route("GET", HOST, "/api/logistics/pvt/inventory/skus/(\\d+)", (_r, m) => {
    const s = byId(Number(m[1]));
    return s ? { json: { skuId: String(s.id), balance: [{ warehouseId: WH, warehouseName: "Principal", totalQuantity: s.total, reservedQuantity: s.reserved, hasUnlimitedQuantity: false, timeToRefill: null, dateOfSupplyUtc: null, leadTime: "00:00:00" }] } } : { status: 404, text: "" };
  });
  // TODO confirmar com loja real: o PATCH documentado recebe { quantity }; "unlimitedQuantity" junto é aceito aqui
  route("PATCH", HOST, `/api/logistics/pvt/inventory/skus/(\\d+)/warehouses/${WH}/quantity`, (r, m) => {
    const s = byId(Number(m[1]));
    if (!s) return { status: 404, text: "" };
    const b = r.json<{ quantity: number }>();
    if (typeof b.quantity !== "number" || b.quantity < 0) return { status: 400, json: { error: "quantity" } };
    s.total = b.quantity; // grava o saldo TOTAL (as reservas continuam valendo por cima)
    return { json: true };
  });
  route("GET", HOST, "/api/dataentities/CL/scroll", (r) => {
    if (r.query.get("_token")) return { json: [], headers: { "x-vtex-md-token": r.query.get("_token")! } };
    const size = Number(r.query.get("_size") ?? 100);
    return { json: clients.slice(0, size), headers: { "x-vtex-md-token": "scroll-token-1" } };
  });
  route("GET", HOST, "/api/oms/pvt/orders", (r) => {
    const f = r.query.get("f_creationDate");
    const m = f ? /creationDate:\[(.+) TO (.+)\]/.exec(f) : null;
    const per = Number(r.query.get("per_page") ?? 15);
    const page = Number(r.query.get("page") ?? 1);
    const all = [...orders.values()].filter((o) => !m || (o.creationDate >= m[1] && o.creationDate <= m[2])).sort((a, b) => a.creationDate.localeCompare(b.creationDate));
    const list = all.slice((page - 1) * per, page * per).map((o) => ({ orderId: o.orderId, creationDate: o.creationDate, status: o.status, totalValue: value(o), clientName: `${o.first} ${o.last}` }));
    return { json: { list, paging: { total: all.length, pages: Math.ceil(all.length / per), currentPage: page, perPage: per }, stats: {} } };
  });
  route("GET", HOST, "/api/oms/pvt/orders/([\\w-]+)", (_r, m) => {
    const o = orders.get(m[1]);
    return o ? { json: full(o) } : { status: 404, text: "" };
  });
  route("POST", HOST, "/api/orders/hook/config", (r) => {
    hook = r.json();
    pinged++; // a VTEX valida o endereço com { hookConfig: "ping" }
    return { json: hook };
  });

  const value = (o: Order) => o.items.reduce((s, i) => s + i.price * i.qty, 0) + 1500;
  const full = (o: Order) => ({
    orderId: o.orderId, sequence: o.orderId.slice(0, 7), status: o.status, statusDescription: o.status, value: value(o), creationDate: o.creationDate, lastChange: o.creationDate,
    totals: [{ id: "Items", name: "Total dos Itens", value: value(o) - 1500 }, { id: "Discounts", name: "Total dos Descontos", value: 0 }, { id: "Shipping", name: "Total do Frete", value: 1500 }, { id: "Tax", name: "Total da Taxa", value: 0 }],
    items: o.items.map((i) => ({ uniqueId: String(nextId()), id: String(i.sku), productId: String(byId(i.sku).productId), refId: byId(i.sku).refId, name: `${byId(i.sku).productName} ${byId(i.sku).skuName}`, quantity: i.qty, price: i.price, listPrice: i.price, sellingPrice: i.price })),
    clientProfileData: { id: "clientProfileData", email: `${o.orderId.replace(/-/g, "")}@ct.vtex.com.br`, firstName: o.first, lastName: o.last, phone: "+5511988887777", userProfileId: `up-${o.orderId}`, document: "00000000000" },
    paymentData: { transactions: [{ isActive: true, transactionId: `T${o.orderId}`, payments: [{ id: `P${o.orderId}`, paymentSystem: o.group === "bankInvoice" ? "6" : "125", paymentSystemName: o.group === "bankInvoice" ? "Boleto Bancário" : "Pix", value: value(o), group: o.group, url: o.url }] }] },
    packageAttachment: { packages: [] },
  });
  const webhook = (c: StoreConn, o: Order, headers?: Record<string, string>) => ({
    headers: new Headers({ "content-type": "application/json", ...(headers ?? hook?.hook.headers ?? {}) }),
    rawBody: JSON.stringify({ Domain: "Fulfillment", OrderId: o.orderId, State: o.status, LastState: "payment-pending", LastChange: new Date().toISOString(), CurrentChange: new Date().toISOString(), Origin: { Account: ACCOUNT, Key: APP_KEY } }),
    url: hook?.hook.url ?? c.webhookUrl,
  });

  return {
    platform: "VTEX",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.vtex@example.com",
    apis: [api],
    async connect(fx) {
      await connectWithKeys(fx.admin, "VTEX", { account: `https://${ACCOUNT}.myvtex.com/`, appKey: APP_KEY, appToken: APP_TOKEN });
    },
    async afterConnectChecks(c) {
      expect(hook?.hook.url).toBe(c.webhookUrl);
      expect(hook?.filter.type).toBe("FromWorkflow");
      expect(hook?.filter.status).toEqual(expect.arrayContaining(["payment-pending", "payment-approved", "canceled"]));
      expect(c.credentials.warehouseId).toBe(WH);
      expect(pinged).toBe(1);
      // ping de validação: aceito e ignorado (com ou sem os cabeçalhos cadastrados)
      const r = await handleWebhook(c.id, { headers: new Headers({ "content-type": "application/json" }), rawBody: JSON.stringify({ hookConfig: "ping" }), url: c.webhookUrl });
      expect(r.processed).toBe(0);
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const s = bySku(sku);
      const orderId = `${1172452900000 + nextId()}-01`;
      const [first, ...rest] = name.split(" ");
      const fixed = s.price.fixedPrices.map((f) => f as { tradePolicyId: string; value: number }).find((f) => f.tradePolicyId === "1");
      orders.set(orderId, {
        orderId, status: paid ? "ready-for-handling" : "payment-pending", creationDate: new Date().toISOString(), email, first, last: rest.join(" "),
        items: [{ sku: s.id, qty, price: Math.round((fixed?.value ?? s.price.basePrice) * 100) }],
        group: paid ? "instantPayment" : "bankInvoice", url: paid ? null : `https://lojavtex.vtexpayments.com.br/boleto/${orderId}.pdf`,
      });
      s.reserved += qty; // a VTEX reserva na hora; o total só baixa no faturamento
      return orderId;
    },
    async payOrder(id) {
      orders.get(id)!.status = "ready-for-handling";
    },
    async cancelOrder(id) {
      const o = orders.get(id)!;
      o.status = "canceled";
      for (const i of o.items) byId(i.sku).reserved -= i.qty; // a reserva é liberada
    },
    adjustStoreStock(sku, delta) {
      bySku(sku).total += delta;
    },
    orderWebhook(c, id) {
      return webhook(c, orders.get(id)!);
    },
    forgedWebhook(c, id) {
      return webhook(c, orders.get(id)!, { "X-Jett-Token": "token-errado" });
    },
    storeStock(sku) {
      const s = bySku(sku);
      return s.total - s.reserved; // o que a loja vende
    },
    storePriceCents(sku) {
      const s = bySku(sku);
      const fixed = s.price.fixedPrices.map((f) => f as { tradePolicyId: string; value: number }).find((f) => f.tradePolicyId === "1");
      return Math.round((fixed?.value ?? s.price.basePrice) * 100);
    },
    storeFulfillment() {
      return null;
    },
    caps: { paymentUrl: true, orderEmail: false, carts: false, fulfillment: false, price: true },
  };
}

runVirtualStoreSuite("VTEX", make);
