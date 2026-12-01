/**
 * Shopify simulado a partir da documentação oficial (shopify.dev):
 * - OAuth (authorization code grant): retorno com code, hmac, host, shop, state, timestamp; hmac = HMAC-SHA256 hex dos
 *   parâmetros ordenados ("k=v&k=v", sem o hmac) com o segredo do app. POST /admin/oauth/access_token (expiring=1 →
 *   expires_in + refresh_token).
 * - Admin GraphQL (POST /admin/api/{versão}/graphql.json, X-Shopify-Access-Token). Ids gid://shopify/Tipo/123,
 *   dinheiro em MoneyBag { shopMoney { amount } } com texto decimal ("299.9"), paginação por cursor (pageInfo).
 *   O fake não interpreta GraphQL: reconhece cada operação pelo campo raiz e devolve o objeto no formato do schema.
 * - Webhooks em JSON estilo REST: X-Shopify-Hmac-Sha256 = base64(HMAC-SHA256(corpo cru, segredo do app)),
 *   X-Shopify-Topic, X-Shopify-Shop-Domain. Pedido traz order_status_url (página do pedido para o cliente).
 * - Estoque: o pedido compromete o "available" na criação; cancelar com reposição devolve.
 */
import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { prisma } from "@/server/db";
import { startOAuth, finishOAuth, handleWebhook, loadForOrg } from "@/server/stores/engine";
import { hmacHex, hmacBase64 } from "@/server/stores/http";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, brl, nextId, runVirtualStoreSuite, type FakeReq, type VirtualStore } from "./virtual-store-helpers";

const KEY = "shopify-api-key-teste";
const SECRET = "shopify-api-secret-teste";
const SHOP = "loja-teste.myshopify.com";
const VERSION = "2026-10";
const TOKEN = "shpat_token_de_teste_0123456789";
const LOCATION = "gid://shopify/Location/1";

type Variant = { id: number; title: string; sku: string; price: string; itemId: number; tracked: boolean; available: number; cost: string | null };
type Product = { id: number; title: string; status: string; productType: string; description: string; variants: Variant[] };
type Line = { variantId: number; productId: number; sku: string; name: string; qty: number; price: string };
type Order = { id: number; number: number; financial: string; cancelledAt: string | null; createdAt: string; updatedAt: string; email: string; name: string; customerId: number; lines: Line[]; shipping: string; fulfilled: boolean };

const gid = (t: string, id: number | string) => `gid://shopify/${t}/${id}`;
const num = (g: string) => Number(String(g).split("/").pop());
const money = (amount: string) => ({ shopMoney: { amount: String(Number(amount)), currencyCode: "BRL" } });
const restMoney = (amount: string) => ({ shop_money: { amount, currency_code: "BRL" }, presentment_money: { amount, currency_code: "BRL" } });

function make(): VirtualStore {
  const products: Product[] = [
    { id: 701, title: "Tênis Run Pro 42", status: "ACTIVE", productType: "Calçados", description: "Corrida", variants: [{ id: 8001, title: "Default Title", sku: "RUN-PRO-42", price: "299.90", itemId: 6001, tracked: true, available: 14, cost: "160.00" }] },
    { id: 702, title: "Camiseta Dry", status: "ACTIVE", productType: "", description: "", variants: [
      { id: 8002, title: "P", sku: "DRY-P", price: "89.90", itemId: 6002, tracked: true, available: 6, cost: null },
      { id: 8003, title: "M", sku: "DRY-M", price: "79.90", itemId: 6003, tracked: true, available: 4, cost: null },
    ] },
  ];
  const customers = [{ id: 51, first: "Cliente", last: "Shopify", email: "cliente.shopify@example.com", marketing: "SUBSCRIBED", phone: null as string | null }];
  const orders = new Map<number, Order>();
  const checkouts: { id: number; url: string; customerId: number; lines: Line[]; updatedAt: string; completedAt: string | null }[] = [];
  const subs: { id: number; topic: string; uri: string }[] = [];
  let codeIssued = "";
  let refreshCalls = 0;
  let token = TOKEN;
  let refreshToken = "shprt_teste";
  const variants = () => products.flatMap((p) => p.variants.map((v) => ({ p, v })));
  const bySku = (sku: string) => variants().find((x) => x.v.sku === sku)!;
  const byVariant = (id: number) => variants().find((x) => x.v.id === id)!;

  const gProduct = (p: Product) => ({ id: gid("Product", p.id), title: p.title, status: p.status, productType: p.productType, description: p.description, hasOnlyDefaultVariant: p.variants.length === 1 && p.variants[0].title === "Default Title", category: null });
  const gVariant = (v: Variant) => ({ id: gid("ProductVariant", v.id), title: v.title, sku: v.sku, price: v.price, inventoryQuantity: v.available, inventoryItem: { id: gid("InventoryItem", v.itemId), tracked: v.tracked, unitCost: v.cost ? { amount: v.cost, currencyCode: "BRL" } : null } });
  const gCustomer = (id: number) => {
    const c = customers.find((x) => x.id === id)!;
    return { id: gid("Customer", c.id), displayName: `${c.first} ${c.last}`, defaultEmailAddress: { emailAddress: c.email, marketingState: c.marketing }, defaultPhoneNumber: c.phone ? { phoneNumber: c.phone } : null };
  };
  const total = (o: Order) => o.lines.reduce((s, l) => s + Number(l.price) * l.qty, 0) + Number(o.shipping);
  const gOrder = (o: Order) => ({
    id: gid("Order", o.id), legacyResourceId: String(o.id), name: `#${o.number}`, createdAt: o.createdAt, cancelledAt: o.cancelledAt, displayFinancialStatus: o.financial,
    paymentGatewayNames: ["Pix"], email: o.email, phone: null,
    totalPriceSet: money(String(total(o))), totalDiscountsSet: money("0.00"), totalShippingPriceSet: money(o.shipping),
    customer: gCustomer(o.customerId),
    lineItems: { nodes: o.lines.map((l) => ({ name: l.name, sku: l.sku, quantity: l.qty, product: { id: gid("Product", l.productId) }, variant: { id: gid("ProductVariant", l.variantId) }, originalUnitPriceSet: money(l.price) })) },
    displayFulfillmentStatus: o.fulfilled ? "FULFILLED" : "UNFULFILLED",
    fulfillments: o.fulfilled ? [{ status: "SUCCESS", displayStatus: "FULFILLED", trackingInfo: [] }] : [],
    refunds: [],
  });
  const restOrder = (o: Order) => {
    const c = customers.find((x) => x.id === o.customerId)!;
    const t = brl(Math.round(total(o) * 100));
    return {
      id: o.id, admin_graphql_api_id: gid("Order", o.id), name: `#${o.number}`, order_number: o.number, number: o.number - 1000,
      email: o.email, financial_status: o.financial.toLowerCase(), fulfillment_status: o.fulfilled ? "fulfilled" : null,
      cancelled_at: o.cancelledAt, cancel_reason: o.cancelledAt ? "customer" : null, created_at: o.createdAt, updated_at: o.updatedAt, currency: "BRL",
      total_price: t, total_price_set: restMoney(t), subtotal_price: brl(Math.round((total(o) - Number(o.shipping)) * 100)),
      total_discounts: "0.00", total_discounts_set: restMoney("0.00"), total_shipping_price_set: restMoney(o.shipping),
      payment_gateway_names: ["Pix"],
      order_status_url: `https://${SHOP}/90000/orders/${o.id}abc/authenticate?key=k${o.id}`,
      customer: { id: c.id, email: c.email, first_name: c.first, last_name: c.last, phone: c.phone, email_marketing_consent: { state: c.marketing.toLowerCase(), opt_in_level: "single_opt_in" } },
      line_items: o.lines.map((l) => ({ id: nextId(), product_id: l.productId, variant_id: l.variantId, sku: l.sku, name: l.name, title: l.name, quantity: l.qty, price: l.price, price_set: restMoney(l.price) })),
      shipping_lines: [{ price: o.shipping }], fulfillments: o.fulfilled ? [{ id: nextId(), status: "success", shipment_status: null, tracking_number: null, tracking_company: null }] : [], refunds: [],
    };
  };
  const page = <T,>(all: T[], v: Record<string, unknown>, first = 50) => {
    const start = v.after ? Number(v.after) : 0;
    const nodes = all.slice(start, start + first);
    return { nodes, pageInfo: { hasNextPage: start + first < all.length, endCursor: String(start + first) } };
  };
  const firstOf = (q: string, field: string) => Number(new RegExp(`${field}\\(first:\\s*(\\d+)`).exec(q)?.[1] ?? 50);
  const sinceOf = (q: unknown) => {
    const m = /updated_at:>='([^']+)'/.exec(String(q ?? ""));
    return m ? Date.parse(m[1]) : 0;
  };
  const userErrors = (errors: { field: string[]; message: string }[] = []) => errors;

  /** Uma operação GraphQL → resposta { data } ou { errors }. */
  function graphql(query: string, v: Record<string, unknown>): unknown {
    const q = query.replace(/\s+/g, " ");
    if (/webhookSubscriptionCreate/.test(q)) {
      const s = { id: nextId(), topic: String(v.topic), uri: String((v.sub as { uri: string }).uri) };
      subs.push(s);
      return { webhookSubscriptionCreate: { webhookSubscription: { id: gid("WebhookSubscription", s.id) }, userErrors: userErrors() } };
    }
    if (/inventoryItemUpdate/.test(q)) {
      const it = variants().find((x) => gid("InventoryItem", x.v.itemId) === v.id)!;
      it.v.tracked = (v.input as { tracked: boolean }).tracked;
      return { inventoryItemUpdate: { inventoryItem: { id: v.id }, userErrors: userErrors() } };
    }
    if (/inventorySetQuantities/.test(q)) {
      // 2026-04+: @idempotent obrigatório; changeFromQuantity (null = sem conferência) substitui compareQuantity
      if (!/@idempotent\(key:/.test(q)) return { errors: [{ message: "The @idempotent directive is required", extensions: { code: "BAD_REQUEST" } }] };
      const input = v.input as { name: string; reason: string; quantities: { inventoryItemId: string; locationId: string; quantity: number; changeFromQuantity: number | null }[] };
      if (input.name !== "available") return { inventorySetQuantities: { userErrors: userErrors([{ field: ["input", "name"], message: "invalid name" }]) } };
      for (const x of input.quantities) {
        const it = variants().find((y) => gid("InventoryItem", y.v.itemId) === x.inventoryItemId);
        if (!it || x.locationId !== LOCATION) return { inventorySetQuantities: { userErrors: userErrors([{ field: ["input"], message: "not stocked at location" }]) } };
        if (x.changeFromQuantity !== null && x.changeFromQuantity !== undefined && x.changeFromQuantity !== it.v.available) return { inventorySetQuantities: { userErrors: userErrors([{ field: ["input"], message: "changeFromQuantity mismatch" }]) } };
        it.v.available = x.quantity;
      }
      return { inventorySetQuantities: { inventoryAdjustmentGroup: { id: gid("InventoryAdjustmentGroup", nextId()) }, userErrors: userErrors() } };
    }
    if (/productVariantsBulkUpdate/.test(q)) {
      for (const x of v.v as { id: string; price?: string }[]) {
        const it = byVariant(num(x.id));
        if (gid("Product", it.p.id) !== v.pid) return { productVariantsBulkUpdate: { userErrors: userErrors([{ field: ["variants"], message: "variant does not belong to product" }]) } };
        if (x.price !== undefined) it.v.price = String(x.price);
      }
      return { productVariantsBulkUpdate: { productVariants: [], userErrors: userErrors() } };
    }
    if (/fulfillmentCreate/.test(q)) {
      const f = v.f as { lineItemsByFulfillmentOrder: { fulfillmentOrderId: string }[] };
      for (const x of f.lineItemsByFulfillmentOrder) orders.get(num(x.fulfillmentOrderId) - 100000)!.fulfilled = true;
      return { fulfillmentCreate: { fulfillment: { id: gid("Fulfillment", nextId()) }, userErrors: userErrors() } };
    }
    if (/\bshop \{ name \}/.test(q)) return { shop: { name: "Loja Teste Shopify" }, location: { id: LOCATION } };
    if (/^\{ location \{ id \} \}$/.test(q.trim())) return { location: { id: LOCATION } };
    if (/webhookSubscriptions\(/.test(q)) return { webhookSubscriptions: { nodes: subs.filter((s) => !v.uri || s.uri === v.uri).map((s) => ({ id: gid("WebhookSubscription", s.id), topic: s.topic, uri: s.uri })) } };
    if (/abandonedCheckouts\(/.test(q)) {
      const since = sinceOf(v.q);
      const list = checkouts.filter((k) => !k.completedAt && Date.parse(k.updatedAt) >= since);
      const pg = page(list, v, firstOf(q, "abandonedCheckouts"));
      return { abandonedCheckouts: { ...pg, nodes: pg.nodes.map((k) => ({
        id: gid("AbandonedCheckout", k.id), abandonedCheckoutUrl: k.url, updatedAt: k.updatedAt, completedAt: k.completedAt, customer: gCustomer(k.customerId),
        totalPriceSet: money(String(k.lines.reduce((s, l) => s + Number(l.price) * l.qty, 0))),
        lineItems: { nodes: k.lines.map((l) => ({ title: byVariant(l.variantId).p.title, variantTitle: byVariant(l.variantId).v.title, sku: l.sku, quantity: l.qty, product: { id: gid("Product", l.productId) }, variant: { id: gid("ProductVariant", l.variantId) }, originalUnitPriceSet: money(l.price) })) },
      })) } };
    }
    if (/productVariants\(/.test(q)) {
      const pg = page(variants(), v, firstOf(q, "productVariants"));
      return { productVariants: { ...pg, nodes: pg.nodes.map(({ p, v: x }) => ({ ...gVariant(x), product: gProduct(p) })) } };
    }
    if (/productVariant\(id/.test(q)) {
      const it = byVariant(num(String(v.id)));
      return { productVariant: it ? { inventoryItem: { id: gid("InventoryItem", it.v.itemId), tracked: it.v.tracked } } : null };
    }
    if (/\bproduct\(id/.test(q)) {
      const p = products.find((x) => gid("Product", x.id) === v.id);
      if (!p) return { product: null };
      if (/variants\(first: 1\) \{ nodes \{ id \} \}/.test(q)) return { product: { variants: { nodes: [{ id: gid("ProductVariant", p.variants[0].id) }] } } };
      return { product: { ...gProduct(p), variants: { ...page(p.variants.map(gVariant), v, 100) } } };
    }
    if (/\bcustomers\(/.test(q)) {
      const pg = page(customers, v, firstOf(q, "customers"));
      return { customers: { ...pg, nodes: pg.nodes.map((c) => gCustomer(c.id)) } };
    }
    if (/\borders\(/.test(q)) {
      const since = sinceOf(v.q);
      const list = [...orders.values()].filter((o) => Date.parse(o.updatedAt) >= since).sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
      const pg = page(list, v, firstOf(q, "orders"));
      return { orders: { ...pg, nodes: pg.nodes.map(gOrder) } };
    }
    if (/\border\(id/.test(q)) {
      const o = orders.get(num(String(v.id)));
      if (!o) return { order: null };
      if (/fulfillmentOrders/.test(q))
        return { order: { fulfillmentOrders: { nodes: [{ id: gid("FulfillmentOrder", 100000 + o.id), status: o.fulfilled ? "CLOSED" : "OPEN", supportedActions: o.fulfilled ? [] : [{ action: "CREATE_FULFILLMENT" }, { action: "HOLD" }] }] } } };
      return { order: gOrder(o) };
    }
    return null;
  }

  const admin = new FakeApi("Shopify");
  admin.on("POST", SHOP, /^\/admin\/oauth\/access_token$/, (r: FakeReq) => {
    const b = r.fields();
    if (b.client_id !== KEY || b.client_secret !== SECRET) return { status: 400, json: { error: "invalid_client" } };
    if (b.grant_type === "refresh_token") {
      if (b.refresh_token !== refreshToken) return { status: 400, json: { error: "invalid_grant" } };
      refreshCalls++;
      token = `${TOKEN}_${refreshCalls}`;
      refreshToken = `shprt_novo_${refreshCalls}`; // o refresh token muda a cada renovação
      return { json: { access_token: token, scope: "write_products,write_inventory,read_locations,read_orders,read_customers,write_merchant_managed_fulfillment_orders", expires_in: 3600, refresh_token: refreshToken, refresh_token_expires_in: 7776000 } };
    }
    if (b.code !== codeIssued) return { status: 400, json: { error: "invalid_request", error_description: "The authorization code was not found or was already used" } };
    // write_* inclui read_*: a Shopify devolve só os escopos pedidos, sem repetir os read_ cobertos
    return { json: { access_token: TOKEN, scope: "write_products,write_inventory,read_locations,read_orders,read_customers,write_merchant_managed_fulfillment_orders", expires_in: 3600, refresh_token: "shprt_teste", refresh_token_expires_in: 7776000 } };
  });
  admin.on("POST", SHOP, new RegExp(`^/admin/api/${VERSION}/graphql\\.json$`), (r) => {
    if (r.headers.get("x-shopify-access-token") !== token) return { status: 401, json: { errors: "[API] Invalid API key or access token (unrecognized login or wrong password)" } };
    const { query, variables } = r.json<{ query: string; variables: Record<string, unknown> }>();
    const data = graphql(query, variables ?? {});
    if (data === null) {
      admin.unmatched.push(`GraphQL: ${query.replace(/\s+/g, " ").slice(0, 120)}`);
      return { json: { errors: [{ message: "Field doesn't exist", extensions: { code: "undefinedField" } }] } };
    }
    if (data && typeof data === "object" && "errors" in data) return { json: data };
    return { json: { data, extensions: { cost: { requestedQueryCost: 10, actualQueryCost: 5, throttleStatus: { maximumAvailable: 2000, currentlyAvailable: 1990, restoreRate: 100 } } } } };
  });

  const touch = (o: Order) => (o.updatedAt = new Date(Date.now() + 1000).toISOString());
  const webhook = (c: StoreConn, topic: string, body: unknown, secret = SECRET, shop = SHOP) => {
    const rawBody = JSON.stringify(body);
    return {
      headers: new Headers({ "x-shopify-topic": topic, "x-shopify-hmac-sha256": hmacBase64(secret, rawBody), "x-shopify-shop-domain": shop, "x-shopify-api-version": VERSION, "x-shopify-webhook-id": String(nextId()), "content-type": "application/json" }),
      rawBody,
      url: c.webhookUrl,
    };
  };

  return {
    platform: "SHOPIFY",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.shopify@example.com",
    apis: [admin],
    env: { SHOPIFY_API_KEY: KEY, SHOPIFY_API_SECRET: SECRET },
    async connect(fx) {
      const { url, cookie } = await startOAuth(fx.admin, "SHOPIFY", { storeUrl: "loja-teste" });
      const u = new URL(url);
      expect(u.host).toBe(SHOP);
      expect(u.pathname).toBe("/admin/oauth/authorize");
      expect(u.searchParams.get("client_id")).toBe(KEY);
      codeIssued = "codigo-shopify";
      const params: Record<string, string> = { code: codeIssued, host: Buffer.from(`admin.shopify.com/store/loja-teste`).toString("base64"), shop: SHOP, state: u.searchParams.get("state")!, timestamp: String(Math.floor(Date.now() / 1000)) };
      const message = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
      const hmac = createHmac("sha256", SECRET).update(message).digest("hex");
      expect(hmac).toBe(hmacHex(SECRET, message));
      // retorno adulterado é recusado
      await expect(finishOAuth(fx.admin, "SHOPIFY", new URLSearchParams({ ...params, hmac: "0".repeat(64) }), cookie)).rejects.toThrow(/Shopify/);
      await finishOAuth(fx.admin, "SHOPIFY", new URLSearchParams({ ...params, hmac }), cookie);
    },
    afterConnectChecks(c) {
      const topics = subs.filter((s) => s.uri === c.webhookUrl).map((s) => s.topic);
      expect(topics).toEqual(expect.arrayContaining(["ORDERS_CREATE", "ORDERS_PAID", "ORDERS_CANCELLED", "PRODUCTS_UPDATE", "APP_UNINSTALLED"]));
      expect(c.credentials.locationId).toBe(LOCATION);
      expect(c.credentials.refreshToken).toBe("shprt_teste");
      expect(refreshCalls).toBe(0);
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const { p, v } = bySku(sku);
      const id = 5_000_000 + nextId();
      const [first, ...rest] = name.split(" ");
      const cust = { id: nextId(), first, last: rest.join(" "), email, marketing: "NOT_SUBSCRIBED", phone: null };
      customers.push(cust);
      const now = new Date().toISOString();
      orders.set(id, { id, number: 1000 + (id % 1000), financial: paid ? "PAID" : "PENDING", cancelledAt: null, createdAt: now, updatedAt: now, email, name, customerId: cust.id, lines: [{ variantId: v.id, productId: p.id, sku: v.sku, name: p.title, qty, price: v.price }], shipping: "15.00", fulfilled: false });
      v.available -= qty; // compromete o "available" na criação
      return String(id);
    },
    async payOrder(id) {
      const o = orders.get(Number(id))!;
      o.financial = "PAID";
      touch(o);
    },
    async cancelOrder(id) {
      const o = orders.get(Number(id))!;
      o.cancelledAt = new Date().toISOString();
      o.financial = "REFUNDED";
      for (const l of o.lines) byVariant(l.variantId).v.available += l.qty; // cancelado com "repor estoque"
      touch(o);
    },
    adjustStoreStock(sku, delta) {
      bySku(sku).v.available += delta;
    },
    async abandonCart({ sku, qty, email, name }) {
      const { p, v } = bySku(sku);
      const [first, ...rest] = name.split(" ");
      const cust = { id: nextId(), first, last: rest.join(" "), email, marketing: "SUBSCRIBED", phone: null };
      customers.push(cust);
      const id = nextId();
      const url = `https://${SHOP}/90000/checkouts/ac/${id}/recover?key=r${id}`;
      checkouts.push({ id, url, customerId: cust.id, lines: [{ variantId: v.id, productId: p.id, sku: v.sku, name: p.title, qty, price: v.price }], updatedAt: new Date(Date.now() + 1000).toISOString(), completedAt: null });
      return { id: String(id), recoveryUrl: url };
    },
    orderWebhook(c, id, event) {
      return webhook(c, event === "created" ? "orders/create" : event === "paid" ? "orders/paid" : "orders/cancelled", restOrder(orders.get(Number(id))!));
    },
    forgedWebhook(c, id) {
      return webhook(c, "orders/paid", restOrder(orders.get(Number(id))!), "outro-segredo");
    },
    storeStock(sku) {
      const { v } = bySku(sku);
      return v.tracked ? v.available : null;
    },
    storePriceCents(sku) {
      return Math.round(Number(bySku(sku).v.price) * 100);
    },
    storeFulfillment(id) {
      return orders.get(Number(id))!.fulfilled ? "ENVIADO" : null;
    },
    caps: { paymentUrl: true, orderEmail: true, carts: true, fulfillment: true, price: true },
    extra({ orgId, sync, lastErrors }) {
      it("token com validade (expiring offline token) é renovado antes de vencer, com o refresh token novo guardado", async () => {
        const l = (await loadForOrg(orgId()))!;
        await l.conn.persistCredentials({ ...l.conn.credentials, expiresAt: String(Date.now() + 60_000) });
        const before = refreshCalls;
        await sync();
        expect(refreshCalls).toBe(before + 1);
        expect(await lastErrors()).toEqual([]);
        const again = (await loadForOrg(orgId()))!;
        expect(again.conn.credentials.accessToken).toBe(token);
        expect(again.conn.credentials.refreshToken).toBe(refreshToken);
      });

      it("aviso assinado certo, mas de outra loja (X-Shopify-Shop-Domain), é recusado", async () => {
        const c = (await loadForOrg(orgId()))!.conn;
        const id = [...orders.keys()][0];
        await expect(handleWebhook(c.id, webhook(c, "orders/paid", restOrder(orders.get(id)!), SECRET, "outra-loja.myshopify.com"))).rejects.toThrow(/Assinatura/);
      });

      it("app desinstalado: a conexão fica em erro e a equipe é avisada", async () => {
        const c = (await loadForOrg(orgId()))!.conn;
        await handleWebhook(c.id, webhook(c, "app/uninstalled", { id: 90000, name: "Loja Teste Shopify", domain: SHOP, myshopify_domain: SHOP }));
        const row = (await loadForOrg(orgId()))!.row;
        expect(row.status).toBe("ERRO");
        expect(await prisma.notification.count({ where: { organizationId: orgId(), title: { contains: "removeu o acesso" } } })).toBe(1);
      });
    },
  };
}

runVirtualStoreSuite("Shopify", make);
