import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nuvemshopAdapter } from "@/server/stores/adapters/nuvemshop";
import { trayAdapter } from "@/server/stores/adapters/tray";
import { hmacHex } from "@/server/stores/http";
import type { StoreConn, StoreCredentials } from "@/server/stores/types";

type Route = { match: (url: string, method: string) => boolean; body: unknown; status?: number };
type Call = { url: string; method: string; body: unknown };

let calls: Call[] = [];

/** Troca o fetch global por respostas fixas, na ordem das rotas. Nada sai para a rede. */
function mockFetch(routes: Route[]) {
  calls = [];
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const raw = typeof init?.body === "string" ? init.body : null;
    let body: unknown = raw;
    if (raw && raw.trim().startsWith("{")) body = JSON.parse(raw);
    calls.push({ url, method, body });
    const r = routes.find((x) => x.match(url, method));
    if (!r) return new Response(JSON.stringify({ error: "not mocked" }), { status: 404 });
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

function conn(platform: StoreConn["platform"], credentials: StoreCredentials, externalStoreId: string): StoreConn {
  const c: StoreConn = {
    id: `conn-${platform}`,
    platform,
    storeUrl: "www.lojateste.com.br",
    externalStoreId,
    credentials,
    webhookUrl: "https://app.jett.test/api/lojas/webhook/conn",
    webhookSecret: "segredo-da-conexao",
    persistCredentials: vi.fn(async (next: StoreCredentials) => {
      c.credentials = next;
    }),
  };
  return c;
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  process.env.NUVEMSHOP_APP_ID = "123";
  process.env.NUVEMSHOP_CLIENT_SECRET = "ns-secret";
  process.env.TRAY_CONSUMER_KEY = "tray-key";
  process.env.TRAY_CONSUMER_SECRET = "tray-secret";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- Nuvemshop

// pedido no formato de GET /orders/{id} (https://tiendanube.github.io/api-documentation/resources/order), em BRL
const nsOrder = (over: Record<string, unknown> = {}) => ({
  id: 871254203,
  store_id: "817495",
  contact_email: "buyer@tiendanube.com",
  contact_name: "Maria Silva",
  number: 306,
  subtotal: "120.00",
  discount: "12.00",
  total: "123.90",
  currency: "BRL",
  gateway: "pagseguro",
  created_at: "2022-11-15T19:36:59+0000",
  payment_details: { method: "pix", credit_card_company: null, installments: 1 },
  customer: { id: 105799009, name: "Maria Silva", email: "buyer@tiendanube.com", phone: "+551533276436", accepts_marketing: true },
  products: [
    { id: 1069053829, name: "Mesa de Roble (Grande)", price: "60.00", product_id: 111334785, quantity: "2", variant_id: "426215948", sku: "MESA-G" },
  ],
  status: "open",
  payment_status: "paid",
  fulfillment_orders: [{ id: "01BX5ZZKBKACTAV9WEVGEMMVRZ", status: "UNPACKED", shipping: { type: "ship", consumer_cost: { value: 15.9, currency: "BRL" } } }],
  ...over,
});

// produto de GET /products/{id} (https://tiendanube.github.io/api-documentation/resources/product)
const nsProduct = {
  id: 1234,
  name: { pt: "Camiseta Básica", es: "Remera Básica" },
  description: { pt: "<p>Algodão 100%</p>" },
  attributes: [{ pt: "Tamanho" }],
  categories: [{ id: 4567, name: { pt: "Camisetas" } }],
  published: true,
  visibility: "visible",
  variants: [
    { id: 101, product_id: 1234, price: "59.90", promotional_price: null, stock_management: true, stock: 5, sku: "CAM-P", values: [{ pt: "P" }] },
    { id: 112, product_id: 1234, price: "59.90", promotional_price: "49.90", stock_management: false, stock: null, sku: "CAM-M", values: [{ pt: "M" }] },
  ],
};

describe("Nuvemshop", () => {
  const c = () => conn("NUVEMSHOP", { accessToken: "tok-ns", userId: "817495" }, "817495");

  it("aceita webhook com assinatura certa e recusa a errada", () => {
    const rawBody = JSON.stringify({ store_id: 817495, event: "order/paid", id: 871254203 });
    const good = new Headers({ "x-linkedstore-hmac-sha256": hmacHex("ns-secret", rawBody) });
    const bad = new Headers({ "x-linkedstore-hmac-sha256": hmacHex("outro-segredo", rawBody) });
    expect(nuvemshopAdapter.verifyWebhook(c(), { headers: good, rawBody, url: c().webhookUrl })).toBe(true);
    expect(nuvemshopAdapter.verifyWebhook(c(), { headers: bad, rawBody, url: c().webhookUrl })).toBe(false);
    expect(nuvemshopAdapter.verifyWebhook(c(), { headers: new Headers(), rawBody, url: c().webhookUrl })).toBe(false);
  });

  it("webhook de pedido vira ORDER_REF e de desinstalação vira UNINSTALLED", async () => {
    const req = (b: unknown) => ({ headers: new Headers(), rawBody: JSON.stringify(b), url: c().webhookUrl });
    expect(await nuvemshopAdapter.parseWebhook(c(), req({ store_id: 817495, event: "order/paid", id: 9 }))).toEqual([{ kind: "ORDER_REF", externalId: "9" }]);
    expect(await nuvemshopAdapter.parseWebhook(c(), req({ store_id: 817495, event: "app/uninstalled", id: 123 }))).toEqual([{ kind: "UNINSTALLED" }]);
  });

  it("converte pedido pago em ExtOrder (centavos, itens, cliente)", async () => {
    mockFetch([{ match: (u) => u.includes("/817495/orders/871254203"), body: nsOrder() }]);
    const o = await nuvemshopAdapter.getOrder(c(), "871254203");
    expect(calls[0].url).toContain("https://api.nuvemshop.com.br/2025-03/817495/orders/871254203");
    expect(o).toEqual({
      externalId: "871254203",
      number: "306",
      status: "PAID",
      createdAt: "2022-11-15T19:36:59.000Z",
      customer: { externalId: "105799009", name: "Maria Silva", email: "buyer@tiendanube.com", phone: "+551533276436", acceptsMarketing: true },
      lines: [{ externalProductId: "111334785", externalVariantId: "426215948", sku: "MESA-G", name: "Mesa de Roble (Grande)", quantity: 2, unitPriceCents: 6000 }],
      discountCents: 1200,
      shippingCents: 1590,
      totalCents: 12390,
      payment: "PIX",
    });
  });

  it("status: pendente, cancelado e estornado", async () => {
    const statusOf = async (over: Record<string, unknown>) => {
      mockFetch([{ match: () => true, body: nsOrder(over) }]);
      return (await nuvemshopAdapter.getOrder(c(), "1"))?.status;
    };
    expect(await statusOf({ payment_status: "pending" })).toBe("PENDING");
    expect(await statusOf({ payment_status: "authorized" })).toBe("PENDING");
    expect(await statusOf({ status: "cancelled", payment_status: "voided" })).toBe("CANCELLED");
    expect(await statusOf({ payment_status: "refunded" })).toBe("CANCELLED");
  });

  it("produto com 2 variações vira 2 ExtProduct", async () => {
    mockFetch([{ match: (u) => u.endsWith("/products/1234"), body: nsProduct }]);
    const items = await nuvemshopAdapter.getProduct(c(), "1234");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ externalId: "1234", externalVariantId: "101", sku: "CAM-P", name: "Camiseta Básica – P", baseName: "Camiseta Básica", variant: "P", priceCents: 5990, stock: 5, active: true, category: "Camisetas", description: "Algodão 100%" });
    expect(items[1]).toMatchObject({ externalVariantId: "112", sku: "CAM-M", variant: "M", priceCents: 4990, stock: null });
  });

  it("setStock substitui o estoque da variação", async () => {
    mockFetch([{ match: (u, m) => m === "POST" && u.endsWith("/products/1234/variants/stock"), body: [] }]);
    await nuvemshopAdapter.setStock(c(), { externalId: "1234", externalVariantId: "112", quantity: 7 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ url: "https://api.nuvemshop.com.br/2025-03/817495/products/1234/variants/stock", method: "POST", body: { action: "replace", value: 7, id: 112 } });
    const h = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    expect((h.headers as Record<string, string>).Authorization).toBe("Bearer tok-ns");
  });

  it("available() avisa quando o app não está registrado", () => {
    delete process.env.NUVEMSHOP_CLIENT_SECRET;
    expect(nuvemshopAdapter.available()).toEqual({ ok: false, reason: "O Jett ainda não foi registrado como aplicativo na Nuvemshop." });
  });
});

// ---------------------------------------------------------------- Tray

// GET /orders/:id/complete (https://developers.tray.com.br/#dados-completo-do-pedido-get), resumido
const trayOrder = {
  Order: {
    status: "A ENVIAR",
    id: "1167",
    date: "2025-02-06",
    hour: "09:46:09",
    customer_id: "21",
    partial_total: "900.00",
    taxes: "0",
    discount: "0",
    shipment_value: "15.39",
    payment_method_rate: "-90.00",
    payment_method: "Pix - Vindi",
    payment_method_type: "pix",
    total: "825.39",
    OrderStatus: { id: "1", type: "open", status: "A ENVIAR" },
    Customer: { id: "21", name: "Danilo Carlos Ribeiro", phone: "14999999999", cellphone: "18999898989", email: "danilo.Carlos123@tray.net.br", newsletter: "1" },
    ProductsSold: [
      { ProductsSold: { product_id: "351", quantity: "1", id: "1425", name: "tenis azul (Ref. ref351)", original_name: "tenis azul", price: "900.00", reference: "ref351", variant_id: "0" } },
    ],
  },
};

const trayCreds = (expiresAt: string): StoreCredentials => ({
  accessToken: "tok-antigo",
  refreshToken: "ref-antigo",
  expiresAt,
  apiAddress: "https://loja.commercesuite.com.br/web_api",
});
const future = () => new Date(Date.now() + 3600_000).toISOString();

describe("Tray", () => {
  const c = (expiresAt = future()) => conn("TRAY", trayCreds(expiresAt), "391250");
  const hook = (t: string | null, body: string) => ({
    headers: new Headers({ "content-type": "application/x-www-form-urlencoded" }),
    rawBody: body,
    url: `https://app.jett.test/api/lojas/webhook/conn${t === null ? "" : `?t=${encodeURIComponent(t)}`}`,
  });

  it("webhook sem assinatura: aceita o segredo certo na URL e recusa o errado", () => {
    const body = "seller_id=391250&scope_id=4375797&scope_name=order&act=update&app_code=718";
    expect(trayAdapter.verifyWebhook(c(), hook("segredo-da-conexao", body))).toBe(true);
    expect(trayAdapter.verifyWebhook(c(), hook("errado", body))).toBe(false);
    expect(trayAdapter.verifyWebhook(c(), hook(null, body))).toBe(false);
    // segredo certo, mas de outra loja
    expect(trayAdapter.verifyWebhook(c(), hook("segredo-da-conexao", body.replace("391250", "999")))).toBe(false);
  });

  it("webhook de pedido vira ORDER_REF", async () => {
    const ev = await trayAdapter.parseWebhook(c(), hook("segredo-da-conexao", "seller_id=391250&scope_id=4375797&scope_name=order&act=update"));
    expect(ev).toEqual([{ kind: "ORDER_REF", externalId: "4375797" }]);
  });

  it("converte pedido completo em ExtOrder", async () => {
    mockFetch([{ match: (u) => u.includes("/web_api/orders/1167/complete"), body: trayOrder }]);
    const o = await trayAdapter.getOrder(c(), "1167");
    expect(calls[0].url).toContain("access_token=tok-antigo");
    expect(o).toEqual({
      externalId: "1167",
      number: "1167",
      status: "PAID",
      createdAt: "2025-02-06T12:46:09.000Z",
      customer: { externalId: "21", name: "Danilo Carlos Ribeiro", email: "danilo.Carlos123@tray.net.br", phone: "18999898989", acceptsMarketing: true },
      lines: [{ externalProductId: "351", externalVariantId: null, sku: "ref351", name: "tenis azul", quantity: 1, unitPriceCents: 90000 }],
      discountCents: 9000,
      shippingCents: 1539,
      totalCents: 82539,
      payment: "PIX",
    });
  });

  it("status AGUARDANDO PAGAMENTO e CANCELADO", async () => {
    const statusOf = async (status: string) => {
      mockFetch([{ match: () => true, body: { Order: { ...trayOrder.Order, status } } }]);
      return (await trayAdapter.getOrder(c(), "1167"))?.status;
    };
    expect(await statusOf("AGUARDANDO PAGAMENTO")).toBe("PENDING");
    expect(await statusOf("CANCELADO")).toBe("CANCELLED");
    expect(await statusOf("FINALIZADO")).toBe("PAID");
  });

  it("produto com 2 variações vira 2 ExtProduct", async () => {
    mockFetch([
      { match: (u) => u.includes("/web_api/products/3?"), body: { Product: { id: "3", name: "Tênis Run", price: "199.90", reference: "RUN", stock: "10", available: "1", has_variation: "1", category_name: "Calçados", description: "<b>Leve</b>", Variant: [{ id: "204" }, { id: "205" }] } } },
      {
        match: (u) => u.includes("/web_api/products/variants?") && u.includes("product_id=3"),
        body: {
          paging: { total: 2, page: 1, limit: 50 },
          Variants: [
            { Variant: { id: "204", product_id: "3", price: "199.90", promotional_price: "0.00", stock: "4", reference: "RUN-41", available: "1", Sku: [{ type: "Tamanho", value: "41" }] } },
            { Variant: { id: "205", product_id: "3", price: "199.90", promotional_price: "0.00", stock: "6", reference: "RUN-42", available: "1", Sku: [{ type: "Tamanho", value: "42" }] } },
          ],
        },
      },
    ]);
    const items = await trayAdapter.getProduct(c(), "3");
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ externalId: "3", externalVariantId: "204", sku: "RUN-41", name: "Tênis Run – 41", baseName: "Tênis Run", variant: "41", priceCents: 19990, stock: 4, active: true, category: "Calçados", description: "Leve" });
    expect(items[1]).toMatchObject({ externalVariantId: "205", sku: "RUN-42", stock: 6 });
  });

  it("setStock atualiza a variação", async () => {
    mockFetch([{ match: (u, m) => m === "PUT" && u.includes("/web_api/products/variants/204?"), body: { message: "Saved", id: "204", code: 200 } }]);
    await trayAdapter.setStock(c(), { externalId: "3", externalVariantId: "204", quantity: 7 });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toBe("https://loja.commercesuite.com.br/web_api/products/variants/204?access_token=tok-antigo");
    expect(calls[0].body).toEqual({ Variant: { stock: 7 } });
  });

  it("renova a chave vencida e guarda as novas credenciais", async () => {
    mockFetch([
      {
        match: (u) => u.startsWith("https://loja.commercesuite.com.br/web_api/auth?refresh_token=ref-antigo"),
        body: { message: "Refreshed tokens", code: "200", access_token: "tok-novo", refresh_token: "ref-novo", date_expiration_access_token: "2099-03-02 14:58:21", date_expiration_refresh_token: "2099-04-01 11:58:21", store_id: "391250" },
      },
      { match: (u, m) => m === "PUT" && u.includes("/products/3?"), body: { message: "Saved", id: "3", code: 200 } },
    ]);
    const cx = c(new Date(Date.now() - 60_000).toISOString());
    await trayAdapter.setStock(cx, { externalId: "3", externalVariantId: null, quantity: 2 });
    expect(cx.persistCredentials).toHaveBeenCalledTimes(1);
    expect(cx.persistCredentials).toHaveBeenCalledWith({ accessToken: "tok-novo", refreshToken: "ref-novo", expiresAt: "2099-03-02T17:58:21.000Z", apiAddress: "https://loja.commercesuite.com.br/web_api" });
    expect(calls[1].url).toBe("https://loja.commercesuite.com.br/web_api/products/3?access_token=tok-novo");
    expect(calls[1].body).toEqual({ Product: { stock: 2 } });
  });

  it("monta a URL de autorização na loja com o state no callback", () => {
    const u = new URL(trayAdapter.authorizeUrl!({ state: "abc", redirectUri: "https://app.jett.test/api/lojas/oauth/tray", fields: { storeUrl: "https://www.sualoja.com.br/" } }));
    expect(u.origin + u.pathname).toBe("https://www.sualoja.com.br/auth.php");
    expect(u.searchParams.get("consumer_key")).toBe("tray-key");
    expect(new URL(u.searchParams.get("callback")!).searchParams.get("state")).toBe("abc");
  });
});
