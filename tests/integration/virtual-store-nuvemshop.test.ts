/**
 * Nuvemshop simulada a partir da documentação oficial (https://tiendanube.github.io/api-documentation):
 * - OAuth: /apps/{app_id}/authorize → POST /apps/authorize/token { access_token, token_type, scope, user_id }.
 * - API: https://api.nuvemshop.com.br/2025-03/{store_id}, "Authorization: Bearer" + User-Agent obrigatório.
 * - Paginação page/per_page com cabeçalho Link (rel="next") e x-total-count.
 * - Dinheiro em texto decimal ("299.90"); datas "2026-11-30T12:00:00+0000".
 * - Webhook: corpo { store_id, event, id }, x-linkedstore-hmac-sha256 = HMAC-SHA256 hex do corpo com o client secret.
 * - Carrinho abandonado (GET /checkouts): só contact_email/contact_name/contact_phone, SEM objeto customer.
 */
import { startOAuth, finishOAuth } from "@/server/stores/engine";
import { expect, it } from "vitest";
import { fulfillmentOf } from "@/server/stores/adapters/nuvemshop";
import { hmacHex } from "@/server/stores/http";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, brl, nextId, runVirtualStoreSuite, type Handler, type VirtualStore } from "./virtual-store-helpers";

const APP_ID = "4321";
const SECRET = "ns-client-secret-de-teste";
const STORE_ID = "987654";
const TOKEN = "ns-access-token-0123456789";
const API = "api.nuvemshop.com.br";
const AUTH = "www.nuvemshop.com.br";

type Variant = { id: number; product_id: number; sku: string; price: string; promotional_price: string | null; stock_management: boolean; stock: number | null; values: { pt: string }[]; cost: string | null };
type Product = { id: number; name: { pt: string }; description: { pt: string }; attributes: { pt: string }[]; published: boolean; categories: { id: number; name: { pt: string } }[]; variants: Variant[]; updated_at: string };
type FO = { id: string; status: string; shipping: { type: string }; tracking_info: { code: string | null } | null };
type Order = Record<string, unknown> & { id: number; products: (Record<string, unknown> & { product_id: number; variant_id: number; quantity: string })[]; fos: FO[] };

const nsDate = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "+0000");

function make(): VirtualStore {
  const products: Product[] = [
    { id: 501, name: { pt: "Tênis Run Pro 42" }, description: { pt: "<p>Corrida</p>" }, attributes: [], published: true, categories: [{ id: 1, name: { pt: "Calçados" } }], updated_at: nsDate(),
      variants: [{ id: 9001, product_id: 501, sku: "RUN-PRO-42", price: "299.90", promotional_price: null, stock_management: true, stock: 14, values: [], cost: "160.00" }] },
    { id: 502, name: { pt: "Camiseta Dry" }, description: { pt: "Leve" }, attributes: [{ pt: "Tamanho" }], published: true, categories: [], updated_at: nsDate(),
      variants: [
        { id: 9002, product_id: 502, sku: "DRY-P", price: "89.90", promotional_price: null, stock_management: true, stock: 6, values: [{ pt: "P" }], cost: null },
        { id: 9003, product_id: 502, sku: "DRY-M", price: "89.90", promotional_price: "79.90", stock_management: true, stock: 4, values: [{ pt: "M" }], cost: null },
      ] },
  ];
  const customers = [{ id: 71, name: "Cliente Nuvem", email: "cliente.nuvem@example.com", phone: "+5511999990000", accepts_marketing: true, created_at: nsDate(), updated_at: nsDate() }];
  const orders = new Map<number, Order>();
  const checkouts: Record<string, unknown>[] = [];
  const webhooks: { id: number; event: string; url: string }[] = [];
  const variantBySku = (sku: string) => products.flatMap((p) => p.variants).find((v) => v.sku === sku)!;
  const productOf = (v: Variant) => products.find((p) => p.id === v.product_id)!;
  let codeIssued = "";

  const api = new FakeApi("Nuvemshop");
  const base = `/2025-03/${STORE_ID}`;
  const guard =
    (h: Handler): Handler =>
    (r, m) => {
      if (r.headers.get("authorization") !== `Bearer ${TOKEN}`) return { status: 401, json: { code: 401, message: "Unauthorized" } };
      if (!r.headers.get("user-agent")) return { status: 400, json: { code: 400, message: "User-Agent required" } };
      return h(r, m);
    };
  /** Página com Link rel="next". TODO confirmar com loja real: página além da última responde 404 ("Last page is N"). */
  const paged = (r: { query: URLSearchParams; url: URL }, all: unknown[]) => {
    const page = Number(r.query.get("page") ?? 1);
    const per = Math.min(200, Number(r.query.get("per_page") ?? 30));
    const last = Math.max(1, Math.ceil(all.length / per));
    if (page > last && all.length) return { status: 404, json: { code: 404, message: "Not Found", description: `Last page is ${last}` } };
    const items = all.slice((page - 1) * per, page * per);
    const link = page < last ? `<https://${API}${r.url.pathname}?page=${page + 1}&per_page=${per}>; rel="next"` : "";
    return { json: items, headers: { "x-total-count": String(all.length), ...(link ? { link } : {}) } };
  };
  const orderJson = (o: Order, withFos: boolean) => {
    const { fos, ...rest } = o;
    return withFos ? { ...rest, fulfillments: fos } : rest;
  };

  // OAuth
  api.on("POST", AUTH, /^\/apps\/authorize\/token$/, (r) => {
    const b = r.fields();
    if (b.client_id !== APP_ID || b.client_secret !== SECRET || b.grant_type !== "authorization_code" || b.code !== codeIssued) return { status: 400, json: { error: "invalid_grant" } };
    return { json: { access_token: TOKEN, token_type: "bearer", scope: "read_products,write_products,read_orders,write_orders,read_customers", user_id: Number(STORE_ID) } };
  });
  api.on("GET", API, new RegExp(`^${base}/store$`), guard(() => ({ json: { id: Number(STORE_ID), name: { pt: "Loja Nuvem Teste" }, original_domain: "lojanuvemteste.lojavirtualnuvem.com.br", domains: ["www.lojanuvemteste.com.br"] } })));
  // webhooks
  api.on("GET", API, new RegExp(`^${base}/webhooks$`), guard((r) => ({ json: webhooks.filter((w) => !r.query.get("url") || w.url === r.query.get("url")) })));
  api.on("POST", API, new RegExp(`^${base}/webhooks$`), guard((r) => {
    const b = r.json<{ event: string; url: string }>();
    if (!/^https:\/\//.test(b.url) && !/^http:\/\/localhost/.test(b.url)) return { status: 422, json: { url: ["must be https"] } };
    const w = { id: nextId(), event: b.event, url: b.url };
    webhooks.push(w);
    return { status: 201, json: w };
  }));
  // produtos
  api.on("GET", API, new RegExp(`^${base}/products$`), guard((r) => paged(r, products)));
  api.on("GET", API, new RegExp(`^${base}/products/(\\d+)$`), guard((_r, m) => {
    const p = products.find((x) => x.id === Number(m[1]));
    return p ? { json: p } : { status: 404, json: { code: 404, message: "Not Found" } };
  }));
  api.on("POST", API, new RegExp(`^${base}/products/(\\d+)/variants/stock$`), guard((r, m) => {
    const p = products.find((x) => x.id === Number(m[1]));
    if (!p) return { status: 404, json: { code: 404 } };
    const b = r.json<{ action: string; value: number | null; id?: number }>();
    if (!["replace", "variation"].includes(b.action)) return { status: 422, json: { action: ["invalid"] } };
    const targets = p.variants.filter((v) => b.id === undefined || v.id === b.id);
    for (const v of targets) v.stock = b.action === "replace" ? b.value : (v.stock ?? 0) + (b.value ?? 0);
    return { json: targets };
  }));
  api.on("PUT", API, new RegExp(`^${base}/products/(\\d+)/variants/(\\d+)$`), guard((r, m) => {
    const v = products.find((x) => x.id === Number(m[1]))?.variants.find((x) => x.id === Number(m[2]));
    if (!v) return { status: 404, json: { code: 404 } };
    const b = r.json<Partial<Variant>>();
    if (b.price !== undefined) v.price = String(b.price);
    if (b.stock !== undefined) v.stock = b.stock;
    return { json: v };
  }));
  // clientes
  api.on("GET", API, new RegExp(`^${base}/customers$`), guard((r) => paged(r, customers)));
  api.on("GET", API, new RegExp(`^${base}/customers/(\\d+)$`), guard((_r, m) => {
    const c = customers.find((x) => x.id === Number(m[1]));
    return c ? { json: c } : { status: 404, json: { code: 404 } };
  }));
  // pedidos
  api.on("GET", API, new RegExp(`^${base}/orders$`), guard((r) => {
    const min = r.query.get("updated_at_min");
    const list = [...orders.values()].filter((o) => !min || Date.parse(String(o.updated_at).replace("+0000", "Z")) >= Date.parse(min));
    const withFos = (r.query.get("aggregates") ?? "").includes("fulfillment_orders");
    const res = paged(r, list.map((o) => orderJson(o, withFos)));
    return res;
  }));
  api.on("GET", API, new RegExp(`^${base}/orders/(\\d+)$`), guard((r, m) => {
    const o = orders.get(Number(m[1]));
    return o ? { json: orderJson(o, (r.query.get("aggregates") ?? "").includes("fulfillment_orders")) } : { status: 404, json: { code: 404 } };
  }));
  // https://tiendanube.github.io/api-documentation/resources/fulfillment-order (lista = array; PATCH status)
  api.on("GET", API, new RegExp(`^${base}/orders/(\\d+)/fulfillment-orders$`), guard((_r, m) => {
    const o = orders.get(Number(m[1]));
    return o ? { json: o.fos } : { status: 404, json: { code: 404 } };
  }));
  api.on("PATCH", API, new RegExp(`^${base}/orders/(\\d+)/fulfillment-orders/([\\w-]+)$`), guard((r, m) => {
    const fo = orders.get(Number(m[1]))?.fos.find((f) => f.id === m[2]);
    if (!fo) return { status: 404, json: { code: 404 } };
    const want = r.json<{ status: string }>().status;
    // TODO confirmar com loja real: quais saltos de status são aceitos (a doc só diz que voltar atrás é recusado)
    const order = ["UNPACKED", "IN_PREPARATION", "PACKED", "DISPATCHED", "READY_FOR_PICKUP", "DELIVERED"];
    if (!order.includes(want) || order.indexOf(want) < order.indexOf(fo.status)) return { status: 422, json: { status: ["invalid transition"] } };
    fo.status = want;
    return { json: fo };
  }));
  api.on("POST", API, new RegExp(`^${base}/orders/(\\d+)/close$`), guard((_r, m) => {
    const o = orders.get(Number(m[1]));
    if (!o) return { status: 404, json: { code: 404 } };
    o.status = "closed";
    return { json: orderJson(o, false) };
  }));
  // carrinhos abandonados (GET /checkouts; só os últimos 30 dias)
  api.on("GET", API, new RegExp(`^${base}/checkouts$`), guard((r) => paged(r, checkouts)));

  const touch = (o: Order) => (o.updated_at = nsDate(new Date(Date.now() + 1000)));
  const moveStock = (o: Order, sign: 1 | -1) => {
    for (const l of o.products) {
      const v = products.find((p) => p.id === l.product_id)!.variants.find((x) => x.id === l.variant_id)!;
      if (v.stock !== null) v.stock += sign * Number(l.quantity);
    }
  };
  const webhook = (c: StoreConn, event: string, id: number | string, secret = SECRET) => {
    const rawBody = JSON.stringify({ store_id: Number(STORE_ID), event, id: Number(id) });
    return { headers: new Headers({ "x-linkedstore-hmac-sha256": hmacHex(secret, rawBody), "content-type": "application/json" }), rawBody, url: c.webhookUrl };
  };

  return {
    platform: "NUVEMSHOP",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.nuvem@example.com",
    apis: [api],
    env: { NUVEMSHOP_APP_ID: APP_ID, NUVEMSHOP_CLIENT_SECRET: SECRET },
    async connect(fx) {
      const { url, cookie } = await startOAuth(fx.admin, "NUVEMSHOP", {});
      const u = new URL(url);
      expect(u.host).toBe(AUTH);
      expect(u.pathname).toBe(`/apps/${APP_ID}/authorize`);
      codeIssued = "codigo-de-uso-unico";
      // a Nuvemshop volta para a URL de retorno cadastrada no app com ?code= (e o state enviado)
      await finishOAuth(fx.admin, "NUVEMSHOP", new URLSearchParams({ code: codeIssued, state: u.searchParams.get("state")! }), cookie);
    },
    afterConnectChecks(c) {
      const events = webhooks.filter((w) => w.url === c.webhookUrl).map((w) => w.event);
      expect(events).toEqual(expect.arrayContaining(["order/created", "order/paid", "order/cancelled", "product/updated", "app/uninstalled"]));
      expect(c.externalStoreId).toBe(STORE_ID);
      expect(c.storeUrl).toBe("www.lojanuvemteste.com.br");
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const v = variantBySku(sku);
      const p = productOf(v);
      const id = nextId();
      const price = Number(v.promotional_price ?? v.price);
      const subtotal = price * qty;
      const cust = { id: nextId(), name, email, phone: null, accepts_marketing: false, created_at: nsDate(), updated_at: nsDate() };
      const o: Order = {
        id, number: 100 + (id % 1000), token: `tok${id}`, store_id: STORE_ID, contact_name: name, contact_email: email,
        status: "open", payment_status: paid ? "paid" : "pending", shipping_status: "unpacked",
        subtotal: brl(Math.round(subtotal * 100)), discount: "0.00", total: brl(Math.round((subtotal + 15) * 100)), currency: "BRL",
        gateway: "pix", gateway_name: "Pix", payment_details: { method: "pix", credit_card_company: null, installments: 1 },
        customer: cust, created_at: nsDate(), updated_at: nsDate(), paid_at: paid ? nsDate() : null, cancelled_at: null,
        products: [{ id: nextId(), product_id: p.id, variant_id: v.id, name: p.name.pt, price: v.promotional_price ?? v.price, quantity: String(qty), sku: v.sku }],
        fos: [{ id: `fo-${id}`, status: "UNPACKED", shipping: { type: "ship" }, tracking_info: null }],
      } as Order;
      orders.set(id, o);
      // TODO confirmar com loja real: a Nuvemshop baixa o estoque já na criação do pedido (mesmo sem pagamento) e devolve ao cancelar
      moveStock(o, -1);
      return String(id);
    },
    async payOrder(id) {
      const o = orders.get(Number(id))!;
      o.payment_status = "paid";
      o.paid_at = nsDate();
      touch(o);
    },
    async cancelOrder(id) {
      const o = orders.get(Number(id))!;
      o.status = "cancelled";
      o.payment_status = "voided";
      o.cancelled_at = nsDate();
      moveStock(o, 1);
      touch(o);
    },
    adjustStoreStock(sku, delta) {
      variantBySku(sku).stock! += delta;
    },
    async abandonCart({ sku, qty, email, name }) {
      const v = variantBySku(sku);
      const id = nextId();
      const url = `https://www.lojanuvemteste.com.br/checkout/v3/proxy/${id}/tok${id}`;
      checkouts.push({
        id, token: `tok${id}`, store_id: STORE_ID, abandoned_checkout_url: url, contact_email: email, contact_name: name, contact_phone: "+5511988887777",
        subtotal: v.price, discount: "0.00", total: brl(Math.round(Number(v.price) * qty * 100)), currency: "BRL",
        products: [{ id: nextId(), product_id: v.product_id, variant_id: v.id, name: `${productOf(v).name.pt} (${v.values[0]?.pt})`, price: v.price, quantity: qty, sku: v.sku }],
        created_at: nsDate(), updated_at: nsDate(new Date(Date.now() + 1000)), completed_at: null,
      });
      return { id: String(id), recoveryUrl: url };
    },
    orderWebhook(c, id, event) {
      return webhook(c, `order/${event === "created" ? "created" : event === "paid" ? "paid" : "cancelled"}`, id);
    },
    forgedWebhook(c, id) {
      return webhook(c, "order/paid", id, "outro-segredo");
    },
    storeStock(sku) {
      return variantBySku(sku).stock;
    },
    storePriceCents(sku) {
      const v = variantBySku(sku);
      const price = Math.round(Number(v.price) * 100);
      const promo = v.promotional_price ? Math.round(Number(v.promotional_price) * 100) : 0;
      return promo > 0 && promo < price ? promo : price;
    },
    storeFulfillment(id) {
      const st = orders.get(Number(id))!.fos.map((f) => f.status);
      return st.every((s) => s === "DELIVERED") ? "ENTREGUE" : st.every((s) => ["DISPATCHED", "DELIVERED"].includes(s)) ? "ENVIADO" : null;
    },
    caps: { paymentUrl: false, orderEmail: true, carts: true, fulfillment: true, price: true },
    extra() {
      it("shipping_status documentado: delivered = entregue, shipped = enviado (pedido sem fulfillment orders)", () => {
        expect(fulfillmentOf({ shipping_status: "delivered", shipping_tracking_number: "QB1BR" })).toEqual({ status: "ENTREGUE", trackingCode: "QB1BR", carrier: null });
        expect(fulfillmentOf({ shipping_status: "shipped" })?.status).toBe("ENVIADO");
        expect(fulfillmentOf({ shipping_status: "unpacked" })).toBeNull();
      });
    },
  };
}

runVirtualStoreSuite("Nuvemshop", make);
