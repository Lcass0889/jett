import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shopifyAdapter } from "@/server/stores/adapters/shopify";
import { woocommerceAdapter } from "@/server/stores/adapters/woocommerce";
import type { StoreConn, StoreCredentials } from "@/server/stores/types";

const SECRET = "shpss_test_secret";
type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** fetch falso: responde em ordem e guarda cada chamada (sem rede). */
function mockFetch(...responses: { body: unknown; status?: number; headers?: Record<string, string> }[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const raw = typeof init?.body === "string" ? init.body : null;
    let body: unknown = raw;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = raw;
    }
    calls.push({ url: String(url), method: init?.method ?? "GET", headers: (init?.headers ?? {}) as Record<string, string>, body });
    const r = responses.shift();
    if (!r) throw new Error(`chamada inesperada: ${String(url)}`);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}

function conn(platform: StoreConn["platform"], over: Partial<StoreConn> = {}): StoreConn {
  const c: StoreConn = {
    id: "conn1",
    platform,
    storeUrl: platform === "SHOPIFY" ? "minhaloja.myshopify.com" : "www.loja.com.br",
    externalStoreId: platform === "SHOPIFY" ? "minhaloja.myshopify.com" : null,
    credentials: platform === "SHOPIFY" ? { accessToken: "shpat_x", locationId: "gid://shopify/Location/77" } : { consumerKey: "ck_" + "a".repeat(40), consumerSecret: "cs_" + "b".repeat(40) },
    webhookUrl: "https://app.jett.example/api/lojas/webhook/conn1",
    webhookSecret: "whsec_jett_123",
    async persistCredentials(next: StoreCredentials) {
      c.credentials = next;
    },
    ...over,
  };
  return c;
}
const req = (headers: Record<string, string>, rawBody: string) => ({ headers: new Headers(headers), rawBody, url: "https://app.jett.example/api/lojas/webhook/conn1" });
const b64 = (secret: string, body: string) => createHmac("sha256", secret).update(body, "utf8").digest("base64");

beforeEach(() => {
  vi.stubEnv("SHOPIFY_API_KEY", "key123");
  vi.stubEnv("SHOPIFY_API_SECRET", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// ------------------------------------------------------------------ Shopify

describe("Shopify", () => {
  it("available() depende das variáveis do app", () => {
    expect(shopifyAdapter.available()).toEqual({ ok: true });
    vi.stubEnv("SHOPIFY_API_SECRET", "");
    expect(shopifyAdapter.available()).toEqual({ ok: false, reason: "O Jett ainda não foi registrado como aplicativo no Shopify." });
  });

  it("webhook: aceita HMAC certo e recusa corpo alterado, assinatura ausente ou outra loja", () => {
    const c = conn("SHOPIFY");
    const body = JSON.stringify({ id: 1 });
    const h = { "X-Shopify-Hmac-Sha256": b64(SECRET, body), "X-Shopify-Shop-Domain": "minhaloja.myshopify.com", "X-Shopify-Topic": "orders/paid" };
    expect(shopifyAdapter.verifyWebhook(c, req(h, body))).toBe(true);
    expect(shopifyAdapter.verifyWebhook(c, req(h, body + " "))).toBe(false);
    expect(shopifyAdapter.verifyWebhook(c, req({ ...h, "X-Shopify-Hmac-Sha256": b64("outro", body) }, body))).toBe(false);
    expect(shopifyAdapter.verifyWebhook(c, req({ "X-Shopify-Topic": "orders/paid" }, body))).toBe(false);
    expect(shopifyAdapter.verifyWebhook(c, req({ ...h, "X-Shopify-Shop-Domain": "outra.myshopify.com" }, body))).toBe(false);
  });

  it("authorizeUrl valida o domínio myshopify", () => {
    const url = new URL(shopifyAdapter.authorizeUrl!({ state: "st1", redirectUri: "https://app.jett.example/cb", fields: { storeUrl: "https://MinhaLoja.myshopify.com/admin" } }));
    expect(url.host).toBe("minhaloja.myshopify.com");
    expect(url.pathname).toBe("/admin/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("key123");
    expect(url.searchParams.get("state")).toBe("st1");
    expect(url.searchParams.get("scope")).toContain("write_inventory");
    expect(new URL(shopifyAdapter.authorizeUrl!({ state: "s", redirectUri: "https://x.example/cb", fields: { storeUrl: "minhaloja" } })).host).toBe("minhaloja.myshopify.com");
    expect(() => shopifyAdapter.authorizeUrl!({ state: "s", redirectUri: "https://x.example/cb", fields: { storeUrl: "www.minhaloja.com.br" } })).toThrow(/myshopify/);
    expect(() => shopifyAdapter.authorizeUrl!({ state: "s", redirectUri: "https://x.example/cb", fields: { storeUrl: "minhaloja.myshopify.com.evil.example" } })).toThrow();
  });

  function signedQuery(params: Record<string, string>, secret = SECRET) {
    const msg = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
    return new URLSearchParams({ ...params, hmac: createHmac("sha256", secret).update(msg).digest("hex") });
  }
  const base = { code: "abc123", host: "YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUvbWluaGFsb2Jh", shop: "minhaloja.myshopify.com", state: "st1", timestamp: "1764250000" };

  it("OAuth: aceita retorno com hmac válido e troca o código", async () => {
    const { calls } = mockFetch(
      { body: { access_token: "shpat_new", scope: "write_products,write_inventory,read_locations,read_orders,read_customers,write_merchant_managed_fulfillment_orders", expires_in: 3600, refresh_token: "shprt_1" } },
      { body: { data: { shop: { name: "Minha Loja" }, location: { id: "gid://shopify/Location/9" } } } },
    );
    const r = await shopifyAdapter.exchangeCode!({ query: signedQuery(base), redirectUri: "https://app.jett.example/cb" });
    expect(r.externalStoreId).toBe("minhaloja.myshopify.com");
    expect(r.storeUrl).toBe("minhaloja.myshopify.com");
    expect(r.storeName).toBe("Minha Loja");
    expect(r.credentials.accessToken).toBe("shpat_new");
    expect(r.credentials.refreshToken).toBe("shprt_1");
    expect(r.credentials.locationId).toBe("gid://shopify/Location/9");
    expect(calls[0].url).toBe("https://minhaloja.myshopify.com/admin/oauth/access_token");
    expect(calls[0].body).toContain("code=abc123");
    expect(calls[1].url).toBe("https://minhaloja.myshopify.com/admin/api/2026-10/graphql.json");
    expect(calls[1].headers["X-Shopify-Access-Token"]).toBe("shpat_new");
  });

  it("OAuth: recusa hmac inválido e loja fora de *.myshopify.com", async () => {
    const { fn } = mockFetch();
    const bad = signedQuery(base);
    bad.set("code", "trocado");
    await expect(shopifyAdapter.exchangeCode!({ query: bad, redirectUri: "x" })).rejects.toThrow(/confirmar/);
    await expect(shopifyAdapter.exchangeCode!({ query: signedQuery(base, "segredo-errado"), redirectUri: "x" })).rejects.toThrow(/confirmar/);
    await expect(shopifyAdapter.exchangeCode!({ query: signedQuery({ ...base, shop: "evil.example.com" }), redirectUri: "x" })).rejects.toThrow(/inválido/);
    await expect(shopifyAdapter.exchangeCode!({ query: signedQuery({ ...base, shop: "minhaloja.myshopify.com.evil.example" }), redirectUri: "x" })).rejects.toThrow(/inválido/);
    expect(fn).not.toHaveBeenCalled();
  });

  const restOrder = {
    id: 5550001,
    admin_graphql_api_id: "gid://shopify/Order/5550001",
    name: "#1042",
    order_number: 1042,
    created_at: "2026-11-20T10:15:00-03:00",
    cancelled_at: null,
    financial_status: "paid",
    payment_gateway_names: ["Pix"],
    total_price: "289.80",
    total_price_set: { shop_money: { amount: "289.80", currency_code: "BRL" } },
    total_discounts: "30.00",
    total_discounts_set: { shop_money: { amount: "30.00", currency_code: "BRL" } },
    total_shipping_price_set: { shop_money: { amount: "19.90", currency_code: "BRL" } },
    email: "ana@example.com",
    customer: { id: 9001, first_name: "Ana", last_name: "Souza", email: "ana@example.com", phone: "+5511988887777", email_marketing_consent: { state: "subscribed" } },
    line_items: [
      { id: 1, product_id: 700, variant_id: 7001, sku: "RUN-42", name: "Tênis Run – 42", quantity: 1, price: "199.90", price_set: { shop_money: { amount: "199.90" } } },
      { id: 2, product_id: 800, variant_id: 8001, sku: "MEIA", name: "Meia", quantity: 2, price: "50.00", price_set: { shop_money: { amount: "50.00" } } },
    ],
  };

  it("webhook de pedido pago vira ORDER completo", async () => {
    const ev = await shopifyAdapter.parseWebhook(conn("SHOPIFY"), req({ "X-Shopify-Topic": "orders/paid" }, JSON.stringify(restOrder)));
    expect(ev).toEqual([
      {
        kind: "ORDER",
        order: {
          externalId: "5550001",
          number: "1042",
          status: "PAID",
          createdAt: "2026-11-20T13:15:00.000Z",
          customer: { externalId: "9001", name: "Ana Souza", email: "ana@example.com", phone: "+5511988887777", acceptsMarketing: true },
          lines: [
            { externalProductId: "700", externalVariantId: "7001", sku: "RUN-42", name: "Tênis Run – 42", quantity: 1, unitPriceCents: 19990 },
            { externalProductId: "800", externalVariantId: "8001", sku: "MEIA", name: "Meia", quantity: 2, unitPriceCents: 5000 },
          ],
          discountCents: 3000,
          shippingCents: 1990,
          totalCents: 28980,
          payment: "PIX",
        },
      },
    ]);
    const cancelled = await shopifyAdapter.parseWebhook(conn("SHOPIFY"), req({ "X-Shopify-Topic": "orders/cancelled" }, JSON.stringify({ ...restOrder, cancelled_at: "2026-11-21T10:00:00Z" })));
    expect(cancelled[0]).toMatchObject({ kind: "ORDER", order: { status: "CANCELLED" } });
    expect(await shopifyAdapter.parseWebhook(conn("SHOPIFY"), req({ "X-Shopify-Topic": "app/uninstalled" }, "{}"))).toEqual([{ kind: "UNINSTALLED" }]);
    expect(await shopifyAdapter.parseWebhook(conn("SHOPIFY"), req({ "X-Shopify-Topic": "products/update" }, '{"id":700}'))).toEqual([{ kind: "PRODUCT", externalId: "700" }]);
  });

  it("getOrder (GraphQL) mapeia status, centavos, itens, cliente e pagamento", async () => {
    mockFetch({
      body: {
        data: {
          order: {
            id: "gid://shopify/Order/5550002", legacyResourceId: "5550002", name: "#1043", createdAt: "2026-11-22T12:00:00Z", cancelledAt: null,
            displayFinancialStatus: "PENDING", paymentGatewayNames: ["Boleto Bancário"], email: null, phone: null,
            totalPriceSet: { shopMoney: { amount: "109.90" } }, totalDiscountsSet: { shopMoney: { amount: "0.0" } }, totalShippingPriceSet: { shopMoney: { amount: "10.00" } },
            customer: { id: "gid://shopify/Customer/9002", displayName: "Bruno Lima", defaultEmailAddress: { emailAddress: "bruno@example.com", marketingState: "NOT_SUBSCRIBED" }, defaultPhoneNumber: null },
            lineItems: { nodes: [{ name: "Camiseta – M", sku: "CAM-M", quantity: 1, product: { id: "gid://shopify/Product/900" }, variant: { id: "gid://shopify/ProductVariant/9001" }, originalUnitPriceSet: { shopMoney: { amount: "99.90" } } }] },
          },
        },
      },
    });
    const o = await shopifyAdapter.getOrder(conn("SHOPIFY"), "5550002");
    expect(o).toEqual({
      externalId: "5550002", number: "1043", status: "PENDING", createdAt: "2026-11-22T12:00:00.000Z",
      customer: { externalId: "9002", name: "Bruno Lima", email: "bruno@example.com", phone: null, acceptsMarketing: false },
      lines: [{ externalProductId: "900", externalVariantId: "9001", sku: "CAM-M", name: "Camiseta – M", quantity: 1, unitPriceCents: 9990 }],
      discountCents: 0, shippingCents: 1000, totalCents: 10990, payment: "BOLETO",
    });
  });

  it("produto com 2 variações vira 2 ExtProduct", async () => {
    const { calls } = mockFetch({
      body: {
        data: {
          product: {
            id: "gid://shopify/Product/700", title: "Tênis Run", status: "ACTIVE", productType: "Calçados", description: "Leve e macio", hasOnlyDefaultVariant: false, category: null,
            variants: {
              nodes: [
                { id: "gid://shopify/ProductVariant/7001", title: "42", sku: "RUN-42", price: "199.90", inventoryQuantity: 5, inventoryItem: { tracked: true } },
                { id: "gid://shopify/ProductVariant/7002", title: "43", sku: "RUN-43", price: "199.90", inventoryQuantity: 0, inventoryItem: { tracked: false } },
              ],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      },
    });
    const items = await shopifyAdapter.getProduct(conn("SHOPIFY"), "700");
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ externalId: "700", externalVariantId: "7001", sku: "RUN-42", name: "Tênis Run – 42", baseName: "Tênis Run", variant: "42", priceCents: 19990, stock: 5, active: true, category: "Calçados", description: "Leve e macio" });
    expect(items[1]).toMatchObject({ externalVariantId: "7002", variant: "43", stock: null });
    expect((calls[0].body as { variables: { id: string } }).variables.id).toBe("gid://shopify/Product/700");
  });

  it("setStock grava 'available' no local principal com inventorySetQuantities", async () => {
    const { calls } = mockFetch(
      { body: { data: { productVariant: { inventoryItem: { id: "gid://shopify/InventoryItem/55", tracked: true } } } } },
      { body: { data: { inventorySetQuantities: { userErrors: [] } } } },
    );
    await shopifyAdapter.setStock(conn("SHOPIFY"), { externalId: "700", externalVariantId: "7001", quantity: 12 });
    expect(calls).toHaveLength(2);
    expect((calls[0].body as { variables: { id: string } }).variables.id).toBe("gid://shopify/ProductVariant/7001");
    const m = calls[1].body as { query: string; variables: { input: Record<string, unknown>; key: string } };
    expect(m.query).toContain("inventorySetQuantities");
    expect(m.query).toContain("@idempotent");
    expect(m.variables.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(m.variables.input).toMatchObject({ name: "available", reason: "correction", quantities: [{ inventoryItemId: "gid://shopify/InventoryItem/55", locationId: "gid://shopify/Location/77", quantity: 12, changeFromQuantity: null }] });
  });

  it("erro do Shopify em userErrors vira StoreApiError em português", async () => {
    mockFetch(
      { body: { data: { productVariant: { inventoryItem: { id: "gid://shopify/InventoryItem/55", tracked: true } } } } },
      { body: { data: { inventorySetQuantities: { userErrors: [{ message: "Location not found" }] } } } },
    );
    await expect(shopifyAdapter.setStock(conn("SHOPIFY"), { externalId: "700", externalVariantId: "7001", quantity: 1 })).rejects.toThrow(/não aceitou o novo saldo/);
  });
});

// ------------------------------------------------------------------ WooCommerce

describe("WooCommerce", () => {
  it("assinatura: aceita a certa, recusa alterada ou com outro segredo", () => {
    const c = conn("WOOCOMMERCE");
    const body = JSON.stringify({ id: 10 });
    expect(woocommerceAdapter.verifyWebhook(c, req({ "X-WC-Webhook-Signature": b64(c.webhookSecret, body), "X-WC-Webhook-Topic": "order.updated" }, body))).toBe(true);
    expect(woocommerceAdapter.verifyWebhook(c, req({ "X-WC-Webhook-Signature": b64(c.webhookSecret, body), "X-WC-Webhook-Topic": "order.updated" }, body.replace("10", "11")))).toBe(false);
    expect(woocommerceAdapter.verifyWebhook(c, req({ "X-WC-Webhook-Signature": b64("outro", body) }, body))).toBe(false);
    expect(woocommerceAdapter.verifyWebhook(c, req({}, body))).toBe(false);
  });

  it("ping de criação do webhook (webhook_id=..., sem assinatura) vira PING", async () => {
    const c = conn("WOOCOMMERCE");
    const r = req({ "content-type": "application/x-www-form-urlencoded" }, "webhook_id=42");
    expect(woocommerceAdapter.verifyWebhook(c, r)).toBe(true);
    expect(await woocommerceAdapter.parseWebhook(c, r)).toEqual([{ kind: "PING" }]);
  });

  const wooOrder = {
    id: 7310, number: "7310", status: "processing", date_created: "2026-11-20T10:15:00", date_created_gmt: "2026-11-20T13:15:00",
    customer_id: 31, payment_method: "woo-mercado-pago-pix", payment_method_title: "Pix",
    discount_total: "20.00", discount_tax: "0.00", shipping_total: "15.00", shipping_tax: "0.00", total: "174.80", total_tax: "0.00",
    billing: { first_name: "Carla", last_name: "Dias", email: "carla@example.com", phone: "11977776666" },
    line_items: [
      { id: 1, name: "Camiseta Dry – M", product_id: 10, variation_id: 11, quantity: 2, subtotal: "119.80", subtotal_tax: "0.00", total: "99.80", sku: "DRY-M", price: 49.9 },
      { id: 2, name: "Garrafa", product_id: 20, variation_id: 0, quantity: 1, subtotal: "60.00", subtotal_tax: "0.00", total: "60.00", sku: "GAR", price: 60 },
    ],
  };

  it("webhook de pedido vira ORDER (status, centavos, itens, cliente, pagamento)", async () => {
    const ev = await woocommerceAdapter.parseWebhook(conn("WOOCOMMERCE"), req({ "X-WC-Webhook-Topic": "order.updated" }, JSON.stringify(wooOrder)));
    expect(ev).toEqual([
      {
        kind: "ORDER",
        order: {
          externalId: "7310", number: "7310", status: "PAID", createdAt: "2026-11-20T13:15:00.000Z",
          customer: { externalId: "31", name: "Carla Dias", email: "carla@example.com", phone: "11977776666", acceptsMarketing: null },
          lines: [
            { externalProductId: "10", externalVariantId: "11", sku: "DRY-M", name: "Camiseta Dry – M", quantity: 2, unitPriceCents: 5990 },
            { externalProductId: "20", externalVariantId: null, sku: "GAR", name: "Garrafa", quantity: 1, unitPriceCents: 6000 },
          ],
          discountCents: 2000, shippingCents: 1500, totalCents: 17480, payment: "PIX",
        },
      },
    ]);
    for (const [status, want] of [["completed", "PAID"], ["on-hold", "PENDING"], ["pending", "PENDING"], ["cancelled", "CANCELLED"], ["refunded", "CANCELLED"], ["failed", "CANCELLED"]] as const) {
      const [e] = await woocommerceAdapter.parseWebhook(conn("WOOCOMMERCE"), req({ "X-WC-Webhook-Topic": "order.updated" }, JSON.stringify({ ...wooOrder, status })));
      expect(e).toMatchObject({ kind: "ORDER", order: { status: want } });
    }
    const guest = await woocommerceAdapter.parseWebhook(conn("WOOCOMMERCE"), req({ "X-WC-Webhook-Topic": "order.created" }, JSON.stringify({ ...wooOrder, customer_id: 0 })));
    expect(guest[0]).toMatchObject({ order: { customer: { externalId: "guest:carla@example.com" } } });
  });

  it("produto variável com 2 variações vira 2 ExtProduct", async () => {
    const { calls } = mockFetch(
      { body: { id: 10, name: "Camiseta Dry", type: "variable", status: "publish", sku: "DRY", price: "59.90", manage_stock: false, categories: [{ id: 3, name: "Vestuário" }], description: "<p>Tecido leve</p>" } },
      {
        body: [
          { id: 11, sku: "DRY-M", price: "59.90", regular_price: "59.90", status: "publish", manage_stock: true, stock_quantity: 7, attributes: [{ id: 1, name: "Tamanho", option: "M" }] },
          { id: 12, sku: "DRY-G", price: "64.90", regular_price: "64.90", status: "publish", manage_stock: "parent", stock_quantity: null, attributes: [{ id: 1, name: "Tamanho", option: "G" }] },
        ],
        headers: { "X-WP-TotalPages": "1", "X-WP-Total": "2" },
      },
    );
    const items = await woocommerceAdapter.getProduct(conn("WOOCOMMERCE"), "10");
    expect(items).toEqual([
      { externalId: "10", externalVariantId: "11", sku: "DRY-M", name: "Camiseta Dry – M", baseName: "Camiseta Dry", variant: "M", priceCents: 5990, stock: 7, active: true, category: "Vestuário", description: "Tecido leve" },
      { externalId: "10", externalVariantId: "12", sku: "DRY-G", name: "Camiseta Dry – G", baseName: "Camiseta Dry", variant: "G", priceCents: 6490, stock: null, active: true, category: "Vestuário", description: "Tecido leve" },
    ]);
    expect(calls[0].url).toBe("https://www.loja.com.br/wp-json/wc/v3/products/10");
    expect(calls[1].url).toContain("/wp-json/wc/v3/products/10/variations?per_page=100&page=1");
  });

  it("setStock envia PUT na variação com manage_stock e Basic auth", async () => {
    const { calls } = mockFetch({ body: { id: 11 } });
    const c = conn("WOOCOMMERCE");
    await woocommerceAdapter.setStock(c, { externalId: "10", externalVariantId: "11", quantity: 4 });
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toBe("https://www.loja.com.br/wp-json/wc/v3/products/10/variations/11");
    expect(calls[0].body).toEqual({ manage_stock: true, stock_quantity: 4 });
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from(`${c.credentials.consumerKey}:${c.credentials.consumerSecret}`).toString("base64")}`);
  });

  it("connectWithKeys confere formato, https e faz chamada real", async () => {
    const { fn } = mockFetch();
    const ck = "ck_" + "1".repeat(40);
    const cs = "cs_" + "2".repeat(40);
    await expect(woocommerceAdapter.connectWithKeys!({ storeUrl: "www.loja.com.br", consumerKey: "abc", consumerSecret: cs })).rejects.toThrow(/ck_/);
    await expect(woocommerceAdapter.connectWithKeys!({ storeUrl: "www.loja.com.br", consumerKey: ck, consumerSecret: "xyz" })).rejects.toThrow(/cs_/);
    await expect(woocommerceAdapter.connectWithKeys!({ storeUrl: "http://www.loja.com.br", consumerKey: ck, consumerSecret: cs })).rejects.toThrow(/https/);
    await expect(woocommerceAdapter.connectWithKeys!({ storeUrl: "localhost", consumerKey: ck, consumerSecret: cs })).rejects.toThrow(/público/);
    expect(fn).not.toHaveBeenCalled();

    mockFetch({ body: { environment: { site_url: "https://www.loja.com.br" }, settings: { currency: "BRL" } } }, { body: { name: "Loja da Carla" } });
    const r = await woocommerceAdapter.connectWithKeys!({ storeUrl: "https://www.loja.com.br/", consumerKey: ck, consumerSecret: cs });
    expect(r).toEqual({ credentials: { consumerKey: ck, consumerSecret: cs }, externalStoreId: null, storeUrl: "www.loja.com.br", storeName: "Loja da Carla" });

    mockFetch({ body: { code: "woocommerce_rest_cannot_view" }, status: 401 });
    await expect(woocommerceAdapter.connectWithKeys!({ storeUrl: "www.loja.com.br", consumerKey: ck, consumerSecret: cs })).rejects.toThrow(/recusou as chaves/);
  });
});
