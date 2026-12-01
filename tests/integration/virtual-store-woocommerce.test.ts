/**
 * WooCommerce simulado a partir da documentação oficial (https://woocommerce.github.io/woocommerce-rest-api-docs/):
 * - REST /wp-json/wc/v3 com Basic auth (ck_/cs_) por HTTPS; paginação page/per_page com X-WP-Total e X-WP-TotalPages.
 * - Dinheiro em texto decimal ("299.90"); datas *_gmt sem fuso.
 * - Pedido: status pending/on-hold/processing/completed/cancelled/refunded/failed; payment_url (link "pagar pedido").
 * - Estoque (comportamento do núcleo do WooCommerce, wc_maybe_reduce_stock_levels): baixa quando o pedido vai para
 *   on-hold/processing/completed e volta ao cancelar. Pix/boleto aguardando = on-hold.
 * - Webhook: corpo = recurso em JSON; X-WC-Webhook-Signature = base64(HMAC-SHA256(corpo, secret)), X-WC-Webhook-Topic.
 *   Ao criar o webhook o WooCommerce manda um "ping" (corpo form "webhook_id=N", sem assinatura).
 * - Carrinhos abandonados: não existem sem plugin (o adaptador não implementa).
 */
import { expect } from "vitest";
import { connectWithKeys } from "@/server/stores/engine";
import { hmacBase64 } from "@/server/stores/http";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, brl, nextId, runVirtualStoreSuite, type Handler, type VirtualStore } from "./virtual-store-helpers";

const HOST = "www.lojawoo.com.br";
const CK = `ck_${"a1".repeat(20)}`;
const CS = `cs_${"b2".repeat(20)}`;
const BASE = "/wp-json/wc/v3";

type Item = { id: number; parent_id: number; name: string; type: string; status: string; sku: string; regular_price: string; sale_price: string; manage_stock: boolean | "parent"; stock_quantity: number | null; attributes: { id: number; name: string; option?: string; options?: string[] }[]; variations: number[]; categories: { id: number; name: string }[] };
type Order = Record<string, unknown> & { id: number; status: string; line_items: (Record<string, unknown> & { product_id: number; variation_id: number; quantity: number })[]; notes: string[] };

const gmtNow = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString().replace(/\.\d{3}Z$/, "");

function make(): VirtualStore {
  const items: Item[] = [
    { id: 301, parent_id: 0, name: "Tênis Run Pro 42", type: "simple", status: "publish", sku: "RUN-PRO-42", regular_price: "299.90", sale_price: "", manage_stock: true, stock_quantity: 14, attributes: [], variations: [], categories: [{ id: 9, name: "Calçados" }] },
    { id: 302, parent_id: 0, name: "Camiseta Dry", type: "variable", status: "publish", sku: "DRY", regular_price: "", sale_price: "", manage_stock: false, stock_quantity: null, attributes: [{ id: 1, name: "Tamanho", options: ["P", "M"] }], variations: [303, 304], categories: [] },
    { id: 303, parent_id: 302, name: "Camiseta Dry - P", type: "variation", status: "publish", sku: "DRY-P", regular_price: "89.90", sale_price: "", manage_stock: true, stock_quantity: 6, attributes: [{ id: 1, name: "Tamanho", option: "P" }], variations: [], categories: [] },
    { id: 304, parent_id: 302, name: "Camiseta Dry - M", type: "variation", status: "publish", sku: "DRY-M", regular_price: "89.90", sale_price: "79.90", manage_stock: true, stock_quantity: 4, attributes: [{ id: 1, name: "Tamanho", option: "M" }], variations: [], categories: [] },
  ];
  const customers = [{ id: 21, email: "cliente.woo@example.com", first_name: "Cliente", last_name: "Woo", username: "clientewoo", billing: { first_name: "Cliente", last_name: "Woo", email: "cliente.woo@example.com", phone: "11999990000" } }];
  const orders = new Map<number, Order>();
  const webhooks: Record<string, unknown>[] = [];
  const pings: string[] = [];
  const bySku = (sku: string) => items.find((i) => i.sku === sku)!;
  const price = (i: Item) => (i.sale_price && Number(i.sale_price) < Number(i.regular_price) ? i.sale_price : i.regular_price);
  const json = (i: Item) => ({ ...i, price: i.type === "variable" ? "79.90" : price(i), permalink: `https://${HOST}/?p=${i.id}`, date_modified_gmt: gmtNow() });

  const api = new FakeApi("WooCommerce");
  const authed =
    (h: Handler): Handler =>
    (r, m) => {
      const want = `Basic ${Buffer.from(`${CK}:${CS}`).toString("base64")}`;
      if (r.headers.get("authorization") !== want) return { status: 401, json: { code: "woocommerce_rest_cannot_view", message: "Sorry, you cannot list resources.", data: { status: 401 } } };
      return h(r, m);
    };
  const paged = (r: { query: URLSearchParams }, all: unknown[]) => {
    const per = Number(r.query.get("per_page") ?? 10);
    if (per > 100) return { status: 400, json: { code: "rest_invalid_param", message: "Invalid parameter(s): per_page", data: { status: 400 } } };
    const page = Number(r.query.get("page") ?? 1);
    return { json: all.slice((page - 1) * per, page * per), headers: { "x-wp-total": String(all.length), "x-wp-totalpages": String(Math.max(1, Math.ceil(all.length / per))) } };
  };
  const route = (method: string, path: string, h: Handler) => api.on(method, HOST, new RegExp(`^${BASE}${path}$`), authed(h));

  api.on("GET", HOST, /^\/wp-json\/?$/, () => ({ json: { name: "Loja Woo Teste", url: `https://${HOST}`, namespaces: ["wc/v3"] } }));
  route("GET", "/system_status", () => ({ json: { environment: { home_url: `https://${HOST}`, version: "9.4.0" }, database: {}, active_plugins: [] } }));
  route("GET", "/webhooks", (r) => paged(r, r.query.get("status") === "all" ? webhooks : webhooks.filter((w) => w.status === "active")));
  route("POST", "/webhooks", (r) => {
    const b = r.json<Record<string, unknown>>();
    const w = { id: nextId(), status: "active", ...b };
    webhooks.push(w);
    pings.push(`webhook_id=${w.id}`); // o WooCommerce manda o ping logo depois de criar
    return { status: 201, json: w };
  });
  route("PUT", "/webhooks/(\\d+)", (r, m) => {
    const w = webhooks.find((x) => x.id === Number(m[1]));
    if (!w) return { status: 404, json: { code: "woocommerce_rest_webhook_invalid_id" } };
    Object.assign(w, r.json());
    return { json: w };
  });
  route("GET", "/products", (r) => {
    // status=any é aceito; a listagem só traz produtos (variações saem em /products/{id}/variations)
    const list = items.filter((i) => i.type !== "variation").sort((a, b) => a.id - b.id);
    return paged(r, list.map(json));
  });
  route("GET", "/products/(\\d+)", (_r, m) => {
    const i = items.find((x) => x.id === Number(m[1]) && x.type !== "variation");
    return i ? { json: json(i) } : { status: 404, json: { code: "woocommerce_rest_product_invalid_id", message: "Invalid ID.", data: { status: 404 } } };
  });
  route("GET", "/products/(\\d+)/variations", (r, m) => paged(r, items.filter((i) => i.parent_id === Number(m[1])).map(json)));
  const update: Handler = (r, m) => {
    const i = items.find((x) => x.id === Number(m[2] ?? m[1]) && (!m[2] || x.parent_id === Number(m[1])));
    if (!i) return { status: 404, json: { code: "woocommerce_rest_product_invalid_id" } };
    const b = r.json<Partial<Item>>();
    if (b.regular_price !== undefined) i.regular_price = String(b.regular_price);
    if (b.manage_stock !== undefined) i.manage_stock = b.manage_stock;
    if (b.stock_quantity !== undefined) i.stock_quantity = b.stock_quantity;
    return { json: json(i) };
  };
  route("PUT", "/products/(\\d+)", update);
  route("PUT", "/products/(\\d+)/variations/(\\d+)", update);
  route("GET", "/customers", (r) => paged(r, customers));
  route("GET", "/orders", (r) => {
    const after = r.query.get("modified_after");
    const gmt = r.query.get("dates_are_gmt") === "true";
    const list = [...orders.values()].filter((o) => !after || Date.parse(`${String(o.date_modified_gmt)}Z`) > Date.parse(gmt ? `${after}Z` : `${after}-03:00`));
    return paged(r, list);
  });
  route("GET", "/orders/(\\d+)", (_r, m) => {
    const o = orders.get(Number(m[1]));
    return o ? { json: o } : { status: 404, json: { code: "woocommerce_rest_shop_order_invalid_id", message: "Invalid ID.", data: { status: 404 } } };
  });
  route("PUT", "/orders/(\\d+)", (r, m) => {
    const o = orders.get(Number(m[1]));
    if (!o) return { status: 404, json: { code: "woocommerce_rest_shop_order_invalid_id" } };
    setStatus(o, String(r.json<{ status: string }>().status));
    return { json: o };
  });
  route("POST", "/orders/(\\d+)/notes", (r, m) => {
    const o = orders.get(Number(m[1]));
    if (!o) return { status: 404, json: { code: "woocommerce_rest_shop_order_invalid_id" } };
    const b = r.json<{ note: string; customer_note?: boolean }>();
    if (!b.note) return { status: 400, json: { code: "rest_missing_callback_param" } };
    if (b.customer_note) o.notes.push(b.note);
    return { status: 201, json: { id: nextId(), note: b.note, customer_note: !!b.customer_note } };
  });

  const REDUCED = new Set(["on-hold", "processing", "completed"]);
  const moveStock = (o: Order, sign: 1 | -1) => {
    for (const l of o.line_items) {
      const it = items.find((i) => i.id === (l.variation_id || l.product_id))!;
      if (it.manage_stock === true && it.stock_quantity !== null) it.stock_quantity += sign * l.quantity;
    }
  };
  function setStatus(o: Order, to: string) {
    const was = REDUCED.has(o.status) && o._stock_reduced === true;
    if (!was && REDUCED.has(to)) {
      moveStock(o, -1);
      o._stock_reduced = true;
    }
    if (was && (to === "cancelled" || to === "refunded" || to === "failed")) {
      moveStock(o, 1);
      o._stock_reduced = false;
    }
    o.status = to;
    o.date_modified_gmt = gmtNow(1000);
    if (to === "processing") o.date_paid_gmt = gmtNow();
  }
  const webhook = (c: StoreConn, topic: string, body: unknown, secret = c.webhookSecret) => {
    const rawBody = JSON.stringify(body);
    return {
      headers: new Headers({ "x-wc-webhook-topic": topic, "x-wc-webhook-resource": topic.split(".")[0], "x-wc-webhook-event": topic.split(".")[1], "x-wc-webhook-signature": hmacBase64(secret, rawBody), "x-wc-webhook-source": `https://${HOST}/`, "content-type": "application/json" }),
      rawBody,
      url: c.webhookUrl,
    };
  };
  const publicOrder = (o: Order) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith("_") && k !== "notes"));

  return {
    platform: "WOOCOMMERCE",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.woo@example.com",
    apis: [api],
    async connect(fx) {
      await connectWithKeys(fx.admin, "WOOCOMMERCE", { storeUrl: `https://${HOST}/`, consumerKey: CK, consumerSecret: CS });
    },
    async afterConnectChecks(c) {
      const mine = webhooks.filter((w) => w.delivery_url === c.webhookUrl);
      expect(mine.map((w) => w.topic)).toEqual(expect.arrayContaining(["order.created", "order.updated", "product.updated"]));
      expect(mine.every((w) => w.secret === c.webhookSecret)).toBe(true);
      // o ping de criação (sem assinatura) é aceito e não faz nada
      const { handleWebhook } = await import("@/server/stores/engine");
      const r = await handleWebhook(c.id, { headers: new Headers({ "content-type": "application/x-www-form-urlencoded" }), rawBody: pings[0], url: c.webhookUrl });
      expect(r.processed).toBe(0);
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const it = bySku(sku);
      const parent = it.parent_id ? items.find((i) => i.id === it.parent_id)! : it;
      const id = nextId();
      const p = price(it);
      const sub = brl(Math.round(Number(p) * qty * 100));
      const [first, ...rest] = name.split(" ");
      const o: Order = {
        id, parent_id: 0, number: String(id), order_key: `wc_order_${id}`, created_via: "checkout", status: "pending", currency: "BRL",
        date_created: gmtNow(), date_created_gmt: gmtNow(), date_modified: gmtNow(), date_modified_gmt: gmtNow(), date_paid_gmt: null,
        discount_total: "0.00", discount_tax: "0.00", shipping_total: "15.00", shipping_tax: "0.00", cart_tax: "0.00", total: brl(Math.round((Number(p) * qty + 15) * 100)), total_tax: "0.00",
        customer_id: 0, billing: { first_name: first, last_name: rest.join(" "), email, phone: "11988887777" }, shipping: {},
        payment_method: "woo-mercado-pago-pix", payment_method_title: "Pix", transaction_id: "",
        line_items: [{ id: nextId(), name: it.name, product_id: parent.id, variation_id: it.parent_id ? it.id : 0, quantity: qty, subtotal: sub, subtotal_tax: "0.00", total: sub, total_tax: "0.00", sku: it.sku, price: Number(p), meta_data: [] }],
        refunds: [], meta_data: [], payment_url: `https://${HOST}/finalizar-compra/order-pay/${id}/?pay_for_order=true&key=wc_order_${id}`,
        notes: [],
      } as Order;
      orders.set(id, o);
      setStatus(o, paid ? "processing" : "on-hold");
      o.date_modified_gmt = gmtNow();
      return String(id);
    },
    async payOrder(id) {
      setStatus(orders.get(Number(id))!, "processing");
    },
    async cancelOrder(id) {
      setStatus(orders.get(Number(id))!, "cancelled");
    },
    adjustStoreStock(sku, delta) {
      bySku(sku).stock_quantity! += delta;
    },
    orderWebhook(c, id, event) {
      return webhook(c, event === "created" ? "order.created" : "order.updated", publicOrder(orders.get(Number(id))!));
    },
    forgedWebhook(c, id) {
      return webhook(c, "order.updated", publicOrder(orders.get(Number(id))!), "outro-segredo");
    },
    storeStock(sku) {
      const it = bySku(sku);
      return it.manage_stock === true ? it.stock_quantity : null;
    },
    storePriceCents(sku) {
      return Math.round(Number(price(bySku(sku))) * 100);
    },
    storeFulfillment(id) {
      const o = orders.get(Number(id))!;
      return o.status === "completed" ? "ENTREGUE" : o.notes.length ? "ENVIADO" : null;
    },
    caps: { paymentUrl: true, orderEmail: true, carts: false, fulfillment: true, price: true },
  };
}

runVirtualStoreSuite("WooCommerce", make);
