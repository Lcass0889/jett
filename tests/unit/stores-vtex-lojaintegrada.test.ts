import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vtexAdapter } from "@/server/stores/adapters/vtex";
import { lojaIntegradaAdapter } from "@/server/stores/adapters/loja-integrada";
import type { StoreConn, StorePlatform } from "@/server/stores/types";

/** fetch falso: cada rota casa por método + regex da URL. Sem rede. */
type Route = { method?: string; match: RegExp; status?: number; body?: unknown; headers?: Record<string, string> };
type Call = { url: string; method: string; body: unknown; headers: Record<string, string> };

function mockFetch(routes: Route[]): Call[] {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = routes.find((x) => (x.method ?? "GET") === method && x.match.test(url));
    if (!r) return new Response("nao encontrado", { status: 404 });
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

function conn(platform: StorePlatform, credentials: Record<string, string>): StoreConn {
  return {
    id: "c1",
    platform,
    storeUrl: "loja.test",
    externalStoreId: platform === "VTEX" ? "minhaloja" : null,
    credentials,
    webhookUrl: "https://app.test/api/lojas/webhook/c1",
    webhookSecret: "segredo-do-webhook-123",
    persistCredentials: vi.fn(async () => {}),
  };
}

const req = (rawBody: string, headers: Record<string, string> = {}, url = "https://app.test/api/lojas/webhook/c1") => ({ headers: new Headers(headers), rawBody, url });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// ======================================================================= VTEX

describe("VTEX", () => {
  const c = conn("VTEX", { account: "minhaloja", appKey: "vtexappkey-x", appToken: "tok", warehouseId: "wh1" });

  const order = (status: string, payment = { group: "creditCard", paymentSystemName: "Visa" }) => ({
    orderId: "1172452900788-01",
    sequence: "502556",
    status,
    creationDate: "2026-11-20T13:05:00.000000+00:00",
    value: 11480,
    totals: [
      { id: "Items", value: 10980 },
      { id: "Discounts", value: -1000 },
      { id: "Shipping", value: 1500 },
      { id: "Tax", value: 0 },
    ],
    items: [
      { id: "18", productId: "6", refId: "TEN-42", name: "Tênis Run 42", quantity: 2, price: 4990, listPrice: 5990, sellingPrice: 4490 },
      { id: "19", productId: "7", refId: null, name: "Meia", quantity: 1, price: 1000, sellingPrice: 1000 },
    ],
    clientProfileData: { email: "a1b2c3@ct.vtex.com.br", firstName: "Ana", lastName: "Souza", phone: "+5511999990000", userProfileId: "u-1" },
    paymentData: { transactions: [{ payments: [{ paymentSystem: "2", ...payment, value: 11480 }] }] },
  });

  it("mapeia pedido do OMS (centavos sem reconverter, linhas, cliente, pagamento)", async () => {
    const calls = mockFetch([{ match: /\/api\/oms\/pvt\/orders\/1172452900788-01$/, body: order("ready-for-handling") }]);
    const o = await vtexAdapter.getOrder(c, "1172452900788-01");
    expect(calls[0].url).toBe("https://minhaloja.vtexcommercestable.com.br/api/oms/pvt/orders/1172452900788-01");
    expect(calls[0].headers["X-VTEX-API-AppKey"]).toBe("vtexappkey-x");
    expect(calls[0].headers["X-VTEX-API-AppToken"]).toBe("tok");
    expect(o).toMatchObject({
      externalId: "1172452900788-01",
      number: "1172452900788-01",
      status: "PAID",
      createdAt: "2026-11-20T13:05:00.000Z",
      discountCents: 1000,
      shippingCents: 1500,
      totalCents: 11480,
      payment: "CARTAO_CREDITO",
      customer: { externalId: "u-1", name: "Ana Souza", email: null, phone: "+5511999990000", acceptsMarketing: null },
    });
    expect(o?.lines).toEqual([
      { externalProductId: "6", externalVariantId: "18", sku: "TEN-42", name: "Tênis Run 42", quantity: 2, unitPriceCents: 4990 },
      { externalProductId: "7", externalVariantId: "19", sku: "19", name: "Meia", quantity: 1, unitPriceCents: 1000 },
    ]);
  });

  it("status: pendente, cancelado, faturado; Pix e boleto", async () => {
    const cases: [string, { group: string; paymentSystemName: string }, string, string][] = [
      ["payment-pending", { group: "bankInvoice", paymentSystemName: "Boleto Bancário" }, "PENDING", "BOLETO"],
      ["canceled", { group: "instantPayment", paymentSystemName: "Pix" }, "CANCELLED", "PIX"],
      ["invoiced", { group: "debitCard", paymentSystemName: "Visa Electron" }, "PAID", "CARTAO_DEBITO"],
      ["cancel", { group: "giftCard", paymentSystemName: "Vale" }, "PENDING", "OUTRO"],
    ];
    for (const [status, pay, expected, payment] of cases) {
      mockFetch([{ match: /\/api\/oms\/pvt\/orders\//, body: order(status, pay) }]);
      const o = await vtexAdapter.getOrder(c, "1172452900788-01");
      expect([o?.status, o?.payment]).toEqual([expected, payment]);
    }
  });

  it("pedido inexistente → null", async () => {
    mockFetch([]);
    expect(await vtexAdapter.getOrder(c, "nao-existe")).toBeNull();
  });

  it("cada SKU vira um produto (RefId ou id do SKU, preço, estoque do warehouse escolhido)", async () => {
    mockFetch([
      { match: /GetProductAndSkuIds\?_from=1&_to=10$/, body: { data: { "6": [18, 19] }, range: { total: 1, from: 1, to: 10 } } },
      {
        match: /stockkeepingunitbyid\/18$/,
        body: { Id: 18, ProductId: 6, NameComplete: "Tênis Run 42", ProductName: "Tênis Run", SkuName: "42", IsActive: true, IsProductActive: true, AlternateIds: { RefId: "TEN-42" }, ProductCategories: { "3": "Calçados", "5": "Tênis" }, ProductCategoryIds: "/3/5/", ProductDescription: "<p>Leve e <b>macio</b></p>" },
      },
      { match: /stockkeepingunitbyid\/19$/, body: { Id: 19, ProductId: 6, ProductName: "Tênis Run", SkuName: "43", IsActive: false, AlternateIds: {}, ProductCategories: {}, ProductCategoryIds: "" } },
      { match: /api\.vtex\.com\/minhaloja\/pricing\/prices\/18$/, body: { itemId: "18", basePrice: 129.9, listPrice: 159.9, costPrice: 60, fixedPrices: [] } },
      { match: /inventory\/skus\/18$/, body: { skuId: "18", balance: [{ warehouseId: "wh2", totalQuantity: 99 }, { warehouseId: "wh1", totalQuantity: 7, reservedQuantity: 1, hasUnlimitedQuantity: false }] } },
      { match: /inventory\/skus\/19$/, body: { skuId: "19", balance: [{ warehouseId: "wh1", totalQuantity: 0, hasUnlimitedQuantity: true }] } },
    ]);
    const page = await vtexAdapter.listProducts(c, null);
    expect(page.next).toBeNull();
    expect(page.items).toEqual([
      // vendável = total 7 − reservado 1 (a VTEX só baixa o total quando o pedido é faturado)
      { externalId: "6", externalVariantId: "18", sku: "TEN-42", name: "Tênis Run – 42", baseName: "Tênis Run", variant: "42", priceCents: 12990, stock: 6, active: true, category: "Tênis", description: "Leve e macio", costCents: 6000 },
      { externalId: "6", externalVariantId: "19", sku: "19", name: "Tênis Run – 43", baseName: "Tênis Run", variant: "43", priceCents: 0, stock: null, active: false, category: null, description: "" },
    ]);
  });

  it("setStock: PATCH da quantidade no SKU + warehouse", async () => {
    const calls = mockFetch([
      { match: /inventory\/skus\/18$/, body: { balance: [{ warehouseId: "wh1", totalQuantity: 3, hasUnlimitedQuantity: false }] } },
      { method: "PATCH", match: /inventory\/skus\/18\/warehouses\/wh1\/quantity$/, body: true },
    ]);
    await vtexAdapter.setStock(c, { externalId: "6", externalVariantId: "18", quantity: 5 });
    const patch = calls.find((x) => x.method === "PATCH");
    expect(patch?.url).toBe("https://minhaloja.vtexcommercestable.com.br/api/logistics/pvt/inventory/skus/18/warehouses/wh1/quantity");
    expect(patch?.body).toEqual({ quantity: 5, unlimitedQuantity: false });
  });

  it("setStock não mexe em SKU com estoque infinito", async () => {
    const calls = mockFetch([{ match: /inventory\/skus\/18$/, body: { balance: [{ warehouseId: "wh1", totalQuantity: 1000000, hasUnlimitedQuantity: true }] } }]);
    await vtexAdapter.setStock(c, { externalId: "6", externalVariantId: "18", quantity: 5 });
    expect(calls.some((x) => x.method === "PATCH")).toBe(false);
  });

  it("registerWebhooks: hook FromWorkflow com cabeçalho do Jett", async () => {
    const calls = mockFetch([{ method: "POST", match: /\/api\/orders\/hook\/config$/, body: {} }]);
    await vtexAdapter.registerWebhooks!(c);
    expect(calls[0].body).toMatchObject({
      filter: { type: "FromWorkflow", status: expect.arrayContaining(["payment-approved", "canceled"]) },
      hook: { url: "https://app.test/api/lojas/webhook/c1", headers: { "X-Jett-Token": "segredo-do-webhook-123" } },
    });
  });

  it("webhook: aceita token certo (cabeçalho ou ?t=), recusa errado/ausente; ping vira PING", async () => {
    const body = JSON.stringify({ Domain: "Fulfillment", OrderId: "v40484048naf-01", State: "payment-approved", LastChange: "2019-08-14T17:11:39.2550122Z" });
    expect(vtexAdapter.verifyWebhook(c, req(body, { "X-Jett-Token": "segredo-do-webhook-123" }))).toBe(true);
    expect(vtexAdapter.verifyWebhook(c, req(body, {}, "https://app.test/api/lojas/webhook/c1?t=segredo-do-webhook-123"))).toBe(true);
    expect(vtexAdapter.verifyWebhook(c, req(body, { "X-Jett-Token": "segredo-errado" }))).toBe(false);
    expect(vtexAdapter.verifyWebhook(c, req(body))).toBe(false);
    expect(vtexAdapter.verifyWebhook(c, req(body, {}, "https://app.test/api/lojas/webhook/c1?t=x"))).toBe(false);

    const ping = JSON.stringify({ hookConfig: "ping" });
    expect(vtexAdapter.verifyWebhook(c, req(ping))).toBe(true);
    expect(await vtexAdapter.parseWebhook(c, req(ping))).toEqual([{ kind: "PING" }]);
    expect(await vtexAdapter.parseWebhook(c, req(body))).toEqual([{ kind: "ORDER_REF", externalId: "v40484048naf-01" }]);
  });

  it("connectWithKeys: valida o nome da conta e traduz recusa das chaves", async () => {
    await expect(vtexAdapter.connectWithKeys!({ account: "minha loja!", appKey: "k", appToken: "t" })).rejects.toThrow(/Nome da conta VTEX inválido/);
    mockFetch([{ match: /warehouses$/, status: 401 }]);
    await expect(vtexAdapter.connectWithKeys!({ account: "minhaloja", appKey: "k", appToken: "t" })).rejects.toThrow(/recusou as chaves/);
    mockFetch([
      { match: /warehouses$/, body: [{ id: "off", isActive: false }, { id: "wh1", name: "Principal", isActive: true }] },
      { match: /\/api\/oms\/pvt\/orders\?/, body: { list: [], paging: { total: 0, pages: 0 } } },
    ]);
    const r = await vtexAdapter.connectWithKeys!({ account: "https://MinhaLoja.myvtex.com/admin", appKey: "k", appToken: "t" });
    expect(r).toEqual({ credentials: { account: "minhaloja", appKey: "k", appToken: "t", warehouseId: "wh1" }, externalStoreId: "minhaloja", storeUrl: "minhaloja.vtexcommercestable.com.br", storeName: "minhaloja" });
  });
});

// ======================================================================= Loja Integrada

describe("Loja Integrada", () => {
  const c = conn("LOJA_INTEGRADA", { apiKey: "chave-da-loja" });
  beforeEach(() => vi.stubEnv("LOJA_INTEGRADA_APP_KEY", "app-do-jett"));

  const pedido = (codigo: string, extra: Record<string, unknown> = {}, pagamento: Record<string, unknown> = { pagamento_tipo: "creditCard", forma_pagamento: { codigo: "pagsegurov2", nome: "PagSeguro V2" } }) => ({
    numero: 165,
    data_criacao: "2026-11-20T10:05:00.704751",
    cliente: { id: 34220641, nome: "Cliente Teste", email: "Teste@Loja.com.br", telefone_celular: "21111111111", resource_uri: "/api/v1/cliente/34220641" },
    itens: [
      { id: 1, sku: "CAM-01-m", nome: "Camiseta M", tipo: "atributo_opcao", quantidade: "2.00", preco_cheio: "60.00", preco_venda: "50.00", produto: "/api/v1/produto/300", produto_pai: "/api/v1/produto/200" },
      { id: 2, sku: "CAN-1", nome: "Caneca", tipo: "normal", quantidade: "1.00", preco_cheio: "39.90", preco_venda: "39.90", produto: "/api/v1/produto/100", produto_pai: null },
    ],
    pagamentos: [{ id: 9, valor: "156.28", ...pagamento }],
    situacao: { codigo, aprovado: false, cancelado: false, final: false, ...extra },
    valor_desconto: "5.00",
    valor_envio: "21.38",
    valor_subtotal: "139.90",
    valor_total: "156.28",
  });

  it("available() depende da chave de aplicação do Jett", () => {
    expect(lojaIntegradaAdapter.available()).toEqual({ ok: true });
    vi.stubEnv("LOJA_INTEGRADA_APP_KEY", "");
    expect(lojaIntegradaAdapter.available()).toEqual({ ok: false, reason: "O Jett ainda não foi registrado como aplicativo na Loja Integrada." });
  });

  it("mapeia pedido (centavos, linhas com sku/variação, cliente, pagamento) e manda a autorização certa", async () => {
    const calls = mockFetch([{ match: /\/v1\/pedido\/165\/$/, body: pedido("pedido_pago", { aprovado: true }) }]);
    const o = await lojaIntegradaAdapter.getOrder(c, "165");
    expect(calls[0].url).toBe("https://api.awsli.com.br/v1/pedido/165/");
    expect(calls[0].headers.Authorization).toBe("chave_api chave-da-loja aplicacao app-do-jett");
    expect(o).toMatchObject({
      externalId: "165",
      number: "165",
      status: "PAID",
      createdAt: "2026-11-20T13:05:00.704Z",
      discountCents: 500,
      shippingCents: 2138,
      totalCents: 15628,
      payment: "CARTAO_CREDITO",
      customer: { externalId: "34220641", name: "Cliente Teste", email: "teste@loja.com.br", phone: "21111111111", acceptsMarketing: null },
    });
    expect(o?.lines).toEqual([
      { externalProductId: "200", externalVariantId: "300", sku: "CAM-01-m", name: "Camiseta M", quantity: 2, unitPriceCents: 5000 },
      { externalProductId: "100", externalVariantId: null, sku: "CAN-1", name: "Caneca", quantity: 1, unitPriceCents: 3990 },
    ]);
  });

  it("status por situação; Pix e boleto", async () => {
    const cases: [string, Record<string, unknown>, Record<string, unknown>, string, string][] = [
      ["aguardando_pagamento", {}, { pagamento_tipo: "boleto", forma_pagamento: { codigo: "wcboleto", nome: "Boleto Bancário" } }, "PENDING", "BOLETO"],
      ["pedido_cancelado", { cancelado: true, final: true }, { pagamento_tipo: null, forma_pagamento: { codigo: "pix", nome: "Pix" } }, "CANCELLED", "PIX"],
      ["pedido_enviado", { aprovado: true }, { pagamento_tipo: "debitCard", forma_pagamento: {} }, "PAID", "CARTAO_DEBITO"],
      ["situacao_da_loja", { aprovado: true }, { forma_pagamento: { codigo: "PAGAMENTOEXTERNO", nome: "Pagamento Externo" } }, "PAID", "OUTRO"],
      ["cancelamento_solicitado", { cancelado: true }, {}, "PENDING", "OUTRO"],
    ];
    for (const [codigo, flags, pay, status, payment] of cases) {
      mockFetch([{ match: /\/v1\/pedido\/165\/$/, body: pedido(codigo, flags, pay) }]);
      const o = await lojaIntegradaAdapter.getOrder(c, "165");
      expect([codigo, o?.status, o?.payment]).toEqual([codigo, status, payment]);
    }
  });

  it("produtos: normal e filho viram ExtProduct; pai 'atributo' é ignorado", async () => {
    mockFetch([
      {
        match: /\/v1\/produto\/\?limit=20&offset=0$/,
        body: { meta: { limit: 20, next: "/api/v1/produto?limit=20&offset=20", offset: 0, total_count: 23 }, objects: [{ id: 100, tipo: "normal" }, { id: 200, tipo: "atributo" }, { id: 300, tipo: "atributo_opcao" }, { id: 500, tipo: "normal", removido: true }] },
      },
      { match: /\/v1\/produto\/100\/\?/, body: { id: 100, nome: "Caneca", sku: "CAN-1", tipo: "normal", ativo: true, preco_cheio: "50.00", preco_promocional: "39.90", estoque_gerenciado: true, estoque_quantidade: 12, categorias: ["/api/v1/categoria/9"], descricao_completa: "<p>Caneca de <b>louça</b></p>", pai: null } },
      { match: /\/v1\/produto\/300\/\?/, body: { id: 300, nome: null, sku: "CAM-01-m", tipo: "atributo_opcao", ativo: true, preco_cheio: 100, preco_promocional: null, estoque_gerenciado: false, estoque_quantidade: 0, categorias: [], pai: "/api/v1/produto/200" } },
      { match: /\/v1\/produto\/200\/\?/, body: { id: 200, nome: "Camiseta", sku: "CAM-01", tipo: "atributo", ativo: true, categorias: ["/api/v1/categoria/9"], descricao_completa: "Algodão", filhos: ["/api/v1/produto/300"] } },
      { match: /\/v1\/categoria\/set\/9\/$/, body: { objects: [{ id: 9, nome: "Casa" }] } },
    ]);
    const page = await lojaIntegradaAdapter.listProducts(c, null);
    expect(page.next).toBe("20");
    expect(page.items).toEqual([
      { externalId: "100", externalVariantId: null, sku: "CAN-1", name: "Caneca", baseName: null, variant: null, priceCents: 3990, stock: 12, active: true, category: "Casa", description: "Caneca de louça" },
      { externalId: "200", externalVariantId: "300", sku: "CAM-01-m", name: "Camiseta – m", baseName: "Camiseta", variant: "m", priceCents: 10000, stock: null, active: true, category: "Casa", description: "Algodão" },
    ]);
  });

  it("setStock: lê o estoque e faz PUT preservando os prazos", async () => {
    const calls = mockFetch([
      { match: /\/v1\/produto_estoque\/300\/$/, body: { gerenciado: true, quantidade: 3, situacao_em_estoque: 2, situacao_sem_estoque: -1 } },
      { method: "PUT", match: /\/v1\/produto_estoque\/300\/$/, body: {} },
    ]);
    await lojaIntegradaAdapter.setStock(c, { externalId: "200", externalVariantId: "300", quantity: 8 });
    const put = calls.find((x) => x.method === "PUT");
    expect(put?.url).toBe("https://api.awsli.com.br/v1/produto_estoque/300/");
    expect(put?.body).toEqual({ gerenciado: true, quantidade: 8, situacao_em_estoque: 2, situacao_sem_estoque: -1 });
  });

  it("setStock não liga o controle de estoque se a loja não gerencia", async () => {
    const calls = mockFetch([{ match: /\/v1\/produto_estoque\/100\/$/, body: { gerenciado: false, quantidade: 0 } }]);
    await lojaIntegradaAdapter.setStock(c, { externalId: "100", externalVariantId: null, quantity: 8 });
    expect(calls.some((x) => x.method === "PUT")).toBe(false);
  });

  it("setPrice: com promoção ativa muda o preço promocional", async () => {
    const calls = mockFetch([
      { match: /\/v1\/produto_preco\/100\/$/, body: { cheio: "50.00", custo: "20.00", promocional: "39.90", sob_consulta: false } },
      { method: "PUT", match: /\/v1\/produto_preco\/100\/$/, body: {} },
    ]);
    await lojaIntegradaAdapter.setPrice!(c, { externalId: "100", externalVariantId: null, priceCents: 3500 });
    expect(calls.find((x) => x.method === "PUT")?.body).toEqual({ cheio: 50, promocional: 35, custo: 20, sob_consulta: false });
  });

  it("setFulfillment: muda a situação do pedido", async () => {
    const calls = mockFetch([{ method: "PUT", match: /\/v1\/situacao\/pedido\/165\/$/, body: {} }]);
    await lojaIntegradaAdapter.setFulfillment!(c, { externalOrderId: "165", status: "ENVIADO" });
    expect(calls[0].body).toEqual({ codigo: "pedido_enviado" });
  });

  it("webhook: Bearer com o segredo; pedido repetido é ignorado; produto aponta para o pai", async () => {
    const body = JSON.stringify({ tipo: "pedido_venda", id: 102866325, numero: 401, situacao: { codigo: "pedido_pago", situacao_alterada: true } });
    expect(lojaIntegradaAdapter.verifyWebhook(c, req(body, { Authorization: "Bearer segredo-do-webhook-123" }))).toBe(true);
    expect(lojaIntegradaAdapter.verifyWebhook(c, req(body, { Authorization: "Bearer outro" }))).toBe(false);
    expect(lojaIntegradaAdapter.verifyWebhook(c, req(body))).toBe(false);
    expect(await lojaIntegradaAdapter.parseWebhook(c, req(body))).toEqual([{ kind: "ORDER_REF", externalId: "401" }]);
    const repetido = JSON.stringify({ numero: 401, situacao: { codigo: "pedido_pago", situacao_alterada: false } });
    expect(await lojaIntegradaAdapter.parseWebhook(c, req(repetido))).toEqual([{ kind: "PING" }]);
    const produtos = JSON.stringify([{ id: 300, tipo: "atributo_opcao", pai: 200 }, { id: 92491242, tipo: "normal", pai: null }]);
    expect(await lojaIntegradaAdapter.parseWebhook(c, req(produtos))).toEqual([
      { kind: "PRODUCT", externalId: "200" },
      { kind: "PRODUCT", externalId: "92491242" },
    ]);
  });

  it("registerWebhooks: cadastra pedidos e produtos com o token", async () => {
    const calls = mockFetch([{ method: "PUT", match: /\/webhooks\/v1\/(pedido|produto)$/, body: { message: "Registros afetados: 1" } }]);
    await lojaIntegradaAdapter.registerWebhooks!(c);
    expect(calls.map((x) => x.url)).toEqual(["https://api.awsli.com.br/webhooks/v1/pedido", "https://api.awsli.com.br/webhooks/v1/produto"]);
    expect(calls[0].body).toEqual({ notifyUrl: "https://app.test/api/lojas/webhook/c1", token: "segredo-do-webhook-123" });
  });

  it("connectWithKeys: traduz chave recusada", async () => {
    mockFetch([{ match: /\/v1\/situacao\//, status: 401 }]);
    await expect(lojaIntegradaAdapter.connectWithKeys!({ storeUrl: "www.minhaloja.com.br", apiKey: "errada" })).rejects.toThrow(/recusou a chave de API/);
    mockFetch([{ match: /\/v1\/situacao\//, body: { meta: {}, objects: [] } }]);
    expect(await lojaIntegradaAdapter.connectWithKeys!({ storeUrl: "https://www.MinhaLoja.com.br/", apiKey: "certa" })).toEqual({ credentials: { apiKey: "certa" }, externalStoreId: null, storeUrl: "www.minhaloja.com.br", storeName: null });
  });
});
