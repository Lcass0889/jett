/**
 * Tray Commerce — API REST (https://developers.tray.com.br/).
 *
 * Credenciais guardadas: { accessToken, refreshToken, expiresAt (ISO), apiAddress (https://<loja>/web_api) }.
 * App credenciado na Tray: TRAY_CONSUMER_KEY + TRAY_CONSUMER_SECRET.
 * Webhook: a Tray não assina as notificações e só aceita UMA URL por aplicativo (cadastrada por chamado no suporte),
 * por isso a autenticidade vem de um segredo na própria URL (?t=...). Ver verifyWebhook.
 */
import type { ExtCustomer, ExtFulfillment, ExtLine, ExtOrder, ExtOrderStatus, ExtPayment, ExtProduct, StoreAdapter, StoreConn, StoreCredentials } from "../types";
import { StoreApiError, cleanStoreUrl, fromCents, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";
import { platformEnv } from "@/server/platform/env";

const PLATFORM = "A Tray";
const LIMIT = 50; // maxLimit da Tray
const ORDER_LIMIT = 25; // cada pedido pede mais uma chamada (/complete): página menor respeita os 180 pedidos/min
const REFRESH_MARGIN_MS = 5 * 60_000;

type Json = Record<string, unknown>;
type TrayCreds = { accessToken: string; refreshToken: string; expiresAt: string; apiAddress: string };

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(str(v) ?? NaN);
  return Number.isFinite(n) ? n : 0;
};
const noAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
/** Data de hoje (aaaa-mm-dd) no fuso da loja (Brasília). */
const todaySP = (offsetDays = 0) => new Date(Date.now() - 3 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

/** "2021-03-02 14:58:21" (horário de Brasília) → ISO. */
function trayDate(date: unknown, hour?: unknown): string | null {
  const d = str(date);
  if (!d || d.startsWith("0000")) return null;
  // TODO confirmar com loja real: as datas da Tray vêm sem fuso; assumimos horário de Brasília (-03:00)
  const iso = d.includes(" ") ? d.replace(" ", "T") : `${d}T${str(hour) ?? "00:00:00"}`;
  const t = new Date(`${iso}-03:00`);
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

function appKeys() {
  const key = platformEnv("TRAY_CONSUMER_KEY")?.trim();
  const secret = platformEnv("TRAY_CONSUMER_SECRET")?.trim();
  if (!key || !secret) throw new StoreApiError("O Jett ainda não foi registrado como aplicativo na Tray.");
  return { key, secret };
}

/**
 * O api_address chega como parâmetro do retorno e recebe o consumer_secret: aceitamos só https, domínio público e caminho /web_api.
 * TODO confirmar com loja real: idealmente restringir aos domínios servidos pela Tray (ex.: *.commercesuite.com.br).
 */
function safeApiAddress(raw: string | null): string {
  let u: URL;
  try {
    u = new URL(raw && /^https?:\/\//i.test(raw) ? raw : `https://${raw ?? ""}`);
  } catch {
    throw new StoreApiError("A Tray devolveu um endereço de loja inválido. Tente conectar de novo.");
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/+$/, "");
  const ip = /^\d+(\.\d+){3}$/.test(host) || host.includes(":");
  if (!host.includes(".") || ip || host === "localhost" || host.endsWith(".localhost") || !path.endsWith("/web_api") || u.username || u.password)
    throw new StoreApiError("A Tray devolveu um endereço de loja inválido. Tente conectar de novo.");
  return `https://${host}${path}`;
}

function readCreds(c: StoreConn): TrayCreds {
  const { accessToken, refreshToken, expiresAt, apiAddress } = c.credentials;
  if (!accessToken || !refreshToken || !apiAddress) throw new StoreApiError("A conexão com a Tray está incompleta. Conecte a loja de novo.", null, true);
  return { accessToken, refreshToken, expiresAt: expiresAt ?? "", apiAddress };
}

// https://developers.tray.com.br/#gerar-chaves-de-acesso-post e #atualizar-chave-de-acesso-get (mesmo formato de retorno)
function tokensFrom(d: Json, apiAddress: string): TrayCreds & StoreCredentials {
  const accessToken = str(d.access_token);
  const refreshToken = str(d.refresh_token);
  if (!accessToken || !refreshToken) throw new StoreApiError("A Tray não liberou o acesso do Jett. Conecte a loja de novo.", null, true);
  const expiresAt = trayDate(d.date_expiration_access_token) ?? new Date(Date.now() + 3600_000).toISOString();
  return { accessToken, refreshToken, expiresAt, apiAddress };
}

/** Uma renovação por conexão de cada vez (a Tray troca o refresh_token a cada renovação). */
const refreshing = new Map<string, Promise<TrayCreds>>();

// https://developers.tray.com.br/#atualizar-chave-de-acesso-get (GET {api_address}/auth?refresh_token=...)
async function ensureToken(c: StoreConn, force = false): Promise<TrayCreds> {
  const cur = readCreds(c);
  if (!force && Date.parse(cur.expiresAt) - Date.now() > REFRESH_MARGIN_MS) return cur;
  let p = refreshing.get(c.id);
  if (!p) {
    p = (async () => {
      const r = await storeFetch<unknown>(PLATFORM, `${cur.apiAddress}/auth?${new URLSearchParams({ refresh_token: cur.refreshToken })}`);
      const next = tokensFrom(obj(r.data), cur.apiAddress);
      await c.persistCredentials(next);
      return next;
    })().finally(() => refreshing.delete(c.id));
    refreshing.set(c.id, p);
  }
  return p;
}

/** Chamada autenticada (access_token vai na query, como na doc). Em 401 renova a chave uma vez e repete. */
async function api<T = unknown>(c: StoreConn, path: string, params: Record<string, string> = {}, init: { method?: string; body?: unknown } = {}) {
  let cr = await ensureToken(c);
  const go = (t: TrayCreds) => storeFetch<T>(PLATFORM, `${t.apiAddress}${path}?${new URLSearchParams({ ...params, access_token: t.accessToken })}`, init);
  try {
    return await go(cr);
  } catch (e) {
    if (!(e instanceof StoreApiError) || e.status !== 401) throw e;
    cr = await ensureToken(c, true);
    return go(cr);
  }
}

const isNotFound = (e: unknown) => e instanceof StoreApiError && e.status === 404;
/** Lista vazia na Tray responde 404 ("No records found"). */
async function listOrEmpty(c: StoreConn, path: string, params: Record<string, string>): Promise<Json> {
  try {
    return obj((await api<unknown>(c, path, params)).data);
  } catch (e) {
    if (isNotFound(e)) return {};
    throw e;
  }
}
function nextPage(d: Json, page: number): string | null {
  const p = obj(d.paging);
  return page * (num(p.limit) || LIMIT) < num(p.total) ? String(page + 1) : null;
}

// -------- mapeamentos

/** Preço de venda: promocional quando vigente. */
function currentPrice(x: Json): number {
  const price = toCents(x.price);
  const promo = toCents(x.promotional_price);
  if (promo <= 0 || promo >= price) return price;
  const today = todaySP();
  const start = str(x.start_promotion);
  const end = str(x.end_promotion);
  const started = !start || start.startsWith("0000") || start <= today;
  const notEnded = !end || end.startsWith("0000") || end >= today;
  return started && notEnded ? promo : price;
}

/** Preço de custo (cost_price). TODO confirmar com loja real: se vem preenchido na listagem e nas variações. */
function costOf(x: Json): number | null {
  const v = toCents(x.cost_price);
  return v > 0 ? v : null;
}

// https://developers.tray.com.br/#consultar-dados-do-produto-get e #listagem-de-variacoes-get
export function mapTrayProduct(p: Json, variants: Json[]): ExtProduct[] {
  const id = str(p.id);
  if (!id) return [];
  const name = str(p.name) ?? "Produto sem nome";
  const category = str(p.category_name);
  const description = stripHtml(str(p.description) ?? str(p.description_small));
  const active = str(p.available) !== "0"; // Tabela A: 0 indisponível, 1 disponível
  if (!variants.length) {
    return [{ externalId: id, externalVariantId: null, sku: str(p.reference), name, baseName: null, variant: null, priceCents: currentPrice(p), stock: Math.trunc(num(p.stock)), active, category, description, costCents: costOf(p) ?? undefined }];
  }
  return variants.map((v) => {
    const label = arr(v.Sku).map((s) => str(obj(s).value)).filter(Boolean).join(" / ") || null;
    return {
      externalId: id,
      externalVariantId: str(v.id),
      sku: str(v.reference),
      name: label ? `${name} – ${label}` : name,
      baseName: name,
      variant: label,
      priceCents: currentPrice(v),
      stock: Math.trunc(num(v.stock)),
      active: active && str(v.available) !== "0",
      category,
      description,
      costCents: costOf(v) ?? costOf(p) ?? undefined,
    };
  });
}

async function productVariants(c: StoreConn, productId: string): Promise<Json[]> {
  const out: Json[] = [];
  for (let page = 1; page <= 20; page++) {
    const d = await listOrEmpty(c, "/products/variants", { product_id: productId, limit: String(LIMIT), page: String(page) });
    out.push(...arr(d.Variants).map((x) => obj(obj(x).Variant)));
    if (!nextPage(d, page)) break;
  }
  return out;
}

async function withVariants(c: StoreConn, p: Json): Promise<ExtProduct[]> {
  const id = str(p.id);
  const hasVariants = str(p.has_variation) === "1" || arr(p.Variant).length > 0;
  return mapTrayProduct(p, id && hasVariants ? await productVariants(c, id) : []);
}

// https://developers.tray.com.br/#consultar-dados-do-cliente-get
function mapCustomer(x: Json): ExtCustomer | null {
  const id = str(x.id);
  if (!id) return null;
  return {
    externalId: id,
    name: str(x.name) ?? str(x.email) ?? "Cliente",
    email: str(x.email),
    phone: str(x.cellphone) ?? str(x.phone),
    acceptsMarketing: x.newsletter === undefined ? null : str(x.newsletter) === "1",
  };
}

// https://developers.tray.com.br/#status-de-pedidos (status padrão: AGUARDANDO PAGAMENTO, A ENVIAR, ENVIADO, FINALIZADO, CANCELADO...)
function orderStatus(raw: string | null): ExtOrderStatus {
  const s = noAccents(raw ?? "");
  if (/CANCEL|ESTORN|DEVOLVID|REEMBOLS|NEGAD|RECUSAD/.test(s)) return "CANCELLED";
  if (s.startsWith("AGUARDANDO") || /NAO PAGO|PENDENTE|EM ANALISE/.test(s)) return "PENDING";
  if (/^(A ENVIAR|ENVIADO|FINALIZADO|ENTREGUE|PRONTO PARA RETIRADA|EM SEPARACAO)/.test(s) || /\b(PAGO|APROVADO)\b/.test(s)) return "PAID";
  // TODO confirmar com loja real: status personalizados da loja caem em PENDENTE
  return "PENDING";
}

function paymentOf(o: Json): ExtPayment | null {
  // TODO confirmar com loja real: a doc só mostra payment_method_type "pix"; os demais tipos vêm de payment_option_details (credit_card, bank_billet)
  const type = (str(o.payment_method_type) ?? "").toLowerCase();
  const map: Record<string, ExtPayment> = { pix: "PIX", credit_card: "CARTAO_CREDITO", debit_card: "CARTAO_DEBITO", bank_billet: "BOLETO", boleto: "BOLETO" };
  if (map[type]) return map[type];
  const text = noAccents(`${str(o.payment_method) ?? ""} ${str(o.payment_form) ?? ""}`);
  if (!text.trim()) return type ? "OUTRO" : null;
  if (text.includes("PIX")) return "PIX";
  if (text.includes("BOLETO")) return "BOLETO";
  if (text.includes("DEBITO")) return "CARTAO_DEBITO";
  if (/CARTAO|CREDITO/.test(text)) return "CARTAO_CREDITO";
  return "OUTRO";
}

/**
 * Status padrão da Tray: ENVIADO → enviado; FINALIZADO/ENTREGUE → entregue. Rastreio em sending_code.
 * TODO confirmar com loja real: status personalizados com outros nomes não contam como envio.
 */
export function fulfillmentOf(status: string | null, o: Json): ExtFulfillment | null {
  const s = noAccents(status ?? "");
  const code = str(o.sending_code);
  const carrier = str(o.shipment);
  if (/^(FINALIZADO|ENTREGUE)/.test(s)) return { status: "ENTREGUE", trackingCode: code, carrier };
  if (/^ENVIADO/.test(s)) return { status: "ENVIADO", trackingCode: code, carrier };
  return null;
}

// https://developers.tray.com.br/#dados-completo-do-pedido-get
export function mapTrayOrder(o: Json): ExtOrder {
  const id = str(o.id) ?? "";
  const lines: ExtLine[] = arr(o.ProductsSold).map((raw) => {
    const l = obj(obj(raw).ProductsSold ?? raw);
    const variantId = str(l.variant_id);
    return {
      externalProductId: str(l.product_id),
      externalVariantId: variantId && variantId !== "0" ? variantId : null,
      sku: str(l.reference),
      name: str(l.original_name) ?? str(l.name) ?? "Item",
      quantity: Math.trunc(num(l.quantity)),
      unitPriceCents: toCents(l.price),
    };
  });
  const partial = o.partial_total !== undefined ? toCents(o.partial_total) : lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  const shipping = toCents(o.shipment_value);
  const total = toCents(o.total);
  const taxes = Math.max(0, toCents(o.taxes));
  // TODO confirmar com loja real: o desconto do pedido somado (discount, cupom, desconto do meio de pagamento em payment_method_rate negativo)
  // é derivado dos totais, porque a Tray espalha esses valores em vários campos
  const discount = Math.max(0, partial + shipping + taxes - total);
  const status = str(o.status) ?? str(obj(o.OrderStatus).status);
  return {
    externalId: id,
    number: id,
    status: orderStatus(status),
    createdAt: trayDate(o.date, o.hour) ?? new Date().toISOString(),
    customer: mapCustomer(obj(o.Customer)),
    lines,
    discountCents: discount,
    shippingCents: shipping,
    totalCents: total,
    payment: paymentOf(o),
    // https://developers.tray.com.br/#dados-completo-do-pedido-get ("urls": { "payment": ... }). TODO confirmar com loja real
    paymentUrl: str(obj(o.urls).payment) ?? undefined,
    fulfillment: fulfillmentOf(status, o) ?? undefined,
  };
}

/** Corpo do webhook: x-www-form-urlencoded pela doc (aceita JSON por segurança). */
function webhookBody(raw: string): Json {
  const t = raw.trim();
  if (t.startsWith("{")) {
    try {
      return obj(JSON.parse(t));
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(t));
}

async function statusIdByName(c: StoreConn, name: string): Promise<string> {
  const d = await listOrEmpty(c, "/orders/statuses", { limit: String(LIMIT) });
  const found = arr(d.OrderStatuses).map((x) => obj(obj(x).OrderStatus)).find((s) => noAccents(str(s.status) ?? "") === name);
  const id = found && str(found.id);
  if (!id) throw new StoreApiError(`A loja não tem o status "${name}" na Tray.`);
  return id;
}

export const trayAdapter: StoreAdapter = {
  platform: "TRAY",
  name: "Tray",
  auth: "OAUTH",
  fields: [{ key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" }],

  available() {
    if (!platformEnv("TRAY_CONSUMER_KEY")?.trim() || !platformEnv("TRAY_CONSUMER_SECRET")?.trim())
      return { ok: false, reason: "O Jett ainda não foi registrado como aplicativo na Tray." };
    return { ok: true };
  },

  // https://developers.tray.com.br/#autorizando-seu-aplicativo (https://{dominio_da_loja}/auth.php?response_type=code&consumer_key=...&callback=...)
  authorizeUrl({ state, redirectUri, fields }) {
    const store = cleanStoreUrl(fields.storeUrl ?? "");
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(store)) throw new StoreApiError("Informe o endereço da loja, por exemplo www.sualoja.com.br.");
    // TODO confirmar com loja real: a Tray acrescenta code/api_address/store ao callback mantendo o state que já está nele
    const callback = new URL(redirectUri);
    callback.searchParams.set("state", state);
    const q = new URLSearchParams({ response_type: "code", consumer_key: appKeys().key, callback: callback.toString() });
    return `https://${store}/auth.php?${q}`;
  },

  // https://developers.tray.com.br/#gerar-chaves-de-acesso-post e #consultar-informacoes-da-loja-get
  async exchangeCode({ query }) {
    const code = query.get("code");
    if (!code) throw new StoreApiError("A Tray não devolveu a autorização. Tente conectar de novo.");
    const apiAddress = safeApiAddress(query.get("api_address"));
    const { key, secret } = appKeys();
    const r = await storeFetch<unknown>(PLATFORM, `${apiAddress}/auth`, { method: "POST", form: { consumer_key: key, consumer_secret: secret, code } });
    const d = obj(r.data);
    const creds = tokensFrom(d, apiAddress);
    const rawInfo = obj((await storeFetch<unknown>(PLATFORM, `${apiAddress}/info?${new URLSearchParams({ access_token: creds.accessToken })}`)).data);
    // TODO confirmar com loja real: a Tray embrulha os recursos ({ Product: ... }); aceitamos /info com ou sem { Store: ... }
    const info = rawInfo.Store ? obj(rawInfo.Store) : rawInfo;
    const host = str(info.uri) ?? query.get("store_host") ?? new URL(apiAddress).hostname;
    return {
      credentials: { ...creds },
      externalStoreId: str(d.store_id) ?? query.get("store"),
      storeUrl: cleanStoreUrl(host),
      storeName: str(info.name),
    };
  },

  // registerWebhooks: omitido. A URL de notificação é única por aplicativo e só é cadastrada por chamado no suporte da Tray
  // (https://developers.tray.com.br/#api-de-sistema-de-notificacao-webhook); não há API para isso.

  // https://developers.tray.com.br/#listagem-de-produtos-get
  async listProducts(c, cursor) {
    const page = Math.max(1, Number(cursor) || 1);
    const d = await listOrEmpty(c, "/products", { limit: String(LIMIT), page: String(page) });
    const items: ExtProduct[] = [];
    for (const x of arr(d.Products)) items.push(...(await withVariants(c, obj(obj(x).Product))));
    return { items, next: nextPage(d, page) };
  },

  // https://developers.tray.com.br/#consultar-dados-do-produto-get
  async getProduct(c, externalId) {
    try {
      const d = obj((await api<unknown>(c, `/products/${encodeURIComponent(externalId)}`)).data);
      return withVariants(c, obj(d.Product));
    } catch (e) {
      if (isNotFound(e)) return [];
      throw e;
    }
  },

  // https://developers.tray.com.br/#listagem-de-clientes-get
  async listCustomers(c, cursor) {
    const page = Math.max(1, Number(cursor) || 1);
    const d = await listOrEmpty(c, "/customers", { limit: String(LIMIT), page: String(page) });
    const items = arr(d.Customers).map((x) => mapCustomer(obj(obj(x).Customer))).filter((x): x is ExtCustomer => x !== null);
    return { items, next: nextPage(d, page) };
  },

  // https://developers.tray.com.br/#listagem-de-pedidos-get (filtro modified "[start], [end]" em aaaa-mm-dd)
  async listOrders(c, since, cursor) {
    const page = Math.max(1, Number(cursor) || 1);
    const start = new Date(since.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
    // TODO confirmar com loja real: formato exato do intervalo em "modified" (usamos "inicio,fim")
    const d = await listOrEmpty(c, "/orders", { modified: `${start},${todaySP(1)}`, limit: String(ORDER_LIMIT), page: String(page), sort: "id_asc" });
    const items: ExtOrder[] = [];
    for (const x of arr(d.Orders)) {
      const id = str(obj(obj(x).Order).id);
      const order = id ? await trayAdapter.getOrder(c, id) : null;
      if (order) items.push(order);
    }
    return { items, next: nextPage(d, page) };
  },

  // https://developers.tray.com.br/#dados-completo-do-pedido-get
  async getOrder(c, externalId) {
    try {
      const d = obj((await api<unknown>(c, `/orders/${encodeURIComponent(externalId)}/complete`)).data);
      return mapTrayOrder(obj(d.Order));
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  },

  // listAbandonedCarts: omitido. A listagem de carrinhos (#listagem-dos-carrinhos-get) só devolve session_id, sem itens nem
  // contato, e não diz se o carrinho foi abandonado.

  // https://developers.tray.com.br/#atualizar-dados-da-variacao-put e #atualizar-dados-do-produto-put
  async setStock(c, p) {
    const stock = Math.max(0, Math.trunc(p.quantity));
    // TODO confirmar com loja real: a doc mostra PUT /products/variants/ sem o id no caminho; usamos /products/variants/:id (igual ao GET)
    if (p.externalVariantId) await api(c, `/products/variants/${encodeURIComponent(p.externalVariantId)}`, {}, { method: "PUT", body: { Variant: { stock } } });
    else await api(c, `/products/${encodeURIComponent(p.externalId)}`, {}, { method: "PUT", body: { Product: { stock } } });
  },

  // https://developers.tray.com.br/#atualizar-dados-da-variacao-put e #atualizar-dados-do-produto-put
  async setPrice(c, p) {
    const price = fromCents(p.priceCents);
    if (p.externalVariantId) await api(c, `/products/variants/${encodeURIComponent(p.externalVariantId)}`, {}, { method: "PUT", body: { Variant: { price } } });
    else await api(c, `/products/${encodeURIComponent(p.externalId)}`, {}, { method: "PUT", body: { Product: { price } } });
  },

  // https://developers.tray.com.br/#listagem-de-status-get e #atualizar-dados-do-pedido-put (status_id, sending_date)
  async setFulfillment(c, p) {
    const statusId = await statusIdByName(c, p.status === "ENVIADO" ? "ENVIADO" : "FINALIZADO");
    const order: Json = { status_id: statusId };
    if (p.status === "ENVIADO") order.sending_date = todaySP();
    await api(c, `/orders/${encodeURIComponent(p.externalOrderId)}`, {}, { method: "PUT", body: { Order: order } });
  },

  // https://developers.tray.com.br/#cadastrar-produto-post
  async createProduct(c, p) {
    // available 0 = indisponível (Tabela A): fica fora da venda até a loja revisar
    // TODO confirmar com loja real: se category_id é obrigatório no cadastro
    const body = { Product: { name: p.name, description: p.description, price: fromCents(p.priceCents), stock: Math.max(0, Math.trunc(p.stock ?? 0)), reference: p.sku, available: 0 } };
    const d = obj((await api<unknown>(c, "/products", {}, { method: "POST", body })).data);
    const externalId = str(d.id);
    if (!externalId) throw new StoreApiError("A Tray não confirmou o cadastro do produto.");
    return { externalId, externalVariantId: null };
  },

  // https://developers.tray.com.br/#listagem-de-scripts-externos-get e #cadastrar-script-externo-post
  async installChat(c, scriptUrl) {
    const d = await listOrEmpty(c, "/external_scripts", { limit: String(LIMIT) });
    const exists = arr(d.ExternalScripts).some((x) => str(obj(obj(x).ExternalScript).source) === scriptUrl);
    if (!exists) await api(c, "/external_scripts", {}, { method: "POST", body: { ExternalScript: { source: scriptUrl } } });
  },

  // https://developers.tray.com.br/#api-de-sistema-de-notificacao-webhook — sem assinatura: confere o segredo na URL (?t=)
  // e se o seller_id é a loja desta conexão. Como a URL é única por app, aceita também TRAY_WEBHOOK_TOKEN (segredo do app).
  verifyWebhook(c, req) {
    let t: string | null = null;
    try {
      t = new URL(req.url).searchParams.get("t");
    } catch {
      return false;
    }
    if (!t) return false;
    const appToken = platformEnv("TRAY_WEBHOOK_TOKEN")?.trim();
    const ok = (!!c.webhookSecret && safeEqual(t, c.webhookSecret)) || (!!appToken && safeEqual(t, appToken));
    if (!ok) return false;
    if (!c.externalStoreId) return true;
    return str(webhookBody(req.rawBody).seller_id) === c.externalStoreId;
  },

  // https://developers.tray.com.br/#api-de-sistema-de-notificacao-webhook (scope_name, scope_id, seller_id, act)
  async parseWebhook(c, req) {
    const b = webhookBody(req.rawBody);
    const scope = str(b.scope_name) ?? "";
    const act = str(b.act) ?? "";
    const id = str(b.scope_id);
    if (!id) return [{ kind: "PING" }];
    if (scope === "order") return [{ kind: "ORDER_REF", externalId: id }];
    if (scope.startsWith("product")) return [{ kind: "PRODUCT", externalId: id }];
    if (scope.startsWith("variant")) {
      if (act === "delete") return [{ kind: "PING" }]; // variação apagada: não há como descobrir o produto
      try {
        const v = obj(obj((await api<unknown>(c, `/products/variants/${encodeURIComponent(id)}`)).data).Variant);
        const productId = str(v.product_id);
        return productId ? [{ kind: "PRODUCT", externalId: productId }] : [{ kind: "PING" }];
      } catch (e) {
        if (isNotFound(e)) return [{ kind: "PING" }];
        throw e;
      }
    }
    if (scope === "customer" && act !== "delete") {
      try {
        const customer = mapCustomer(obj(obj((await api<unknown>(c, `/customers/${encodeURIComponent(id)}`)).data).Customer));
        return customer ? [{ kind: "CUSTOMER", customer }] : [{ kind: "PING" }];
      } catch (e) {
        if (isNotFound(e)) return [{ kind: "PING" }];
        throw e;
      }
    }
    return [{ kind: "PING" }];
  },
};
