/**
 * Nuvemshop (Tiendanube) — API estável 2025-03.
 * Visão geral, paginação, limites: https://tiendanube.github.io/api-documentation/intro
 *
 * Credenciais guardadas: { accessToken, userId } (o token não expira; userId = id da loja).
 * App registrado no painel de parceiros: NUVEMSHOP_APP_ID + NUVEMSHOP_CLIENT_SECRET.
 * Chat (opcional): NUVEMSHOP_CHAT_SCRIPT_ID = id do script "não autoinstalável" cadastrado no painel de parceiros.
 */
import type { ExtCart, ExtCustomer, ExtFulfillment, ExtLine, ExtOrder, ExtOrderStatus, ExtPayment, ExtProduct, StoreAdapter, StoreConn } from "../types";
import { StoreApiError, cleanStoreUrl, fromCents, hmacHex, localized, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";
import { platformEnv } from "@/server/platform/env";

const PLATFORM = "A Nuvemshop";
const API_BASE = "https://api.nuvemshop.com.br/2025-03";
const AUTH_BASE = "https://www.nuvemshop.com.br/apps";
const PER_PAGE = 50;

type Json = Record<string, unknown>;
type Access = { token: string; storeId: string };

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(str(v) ?? NaN);
  return Number.isFinite(n) ? n : 0;
};
/** "2022-11-15T19:36:59+0000" → ISO (o Date do JS nem sempre entende "+0000"). */
function isoDate(v: unknown): string {
  const s = str(v)?.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const d = s ? new Date(s) : new Date(NaN);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
/** Ids numéricos vão como número no corpo (como nos exemplos da documentação). */
const idValue = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id);

function appKeys() {
  const appId = platformEnv("NUVEMSHOP_APP_ID")?.trim();
  const secret = platformEnv("NUVEMSHOP_CLIENT_SECRET")?.trim();
  if (!appId || !secret) throw new StoreApiError("O Jett ainda não foi registrado como aplicativo na Nuvemshop.");
  return { appId, secret };
}

function access(c: StoreConn): Access {
  const token = c.credentials.accessToken;
  const storeId = c.credentials.userId ?? c.externalStoreId;
  if (!token || !storeId) throw new StoreApiError("A conexão com a Nuvemshop está incompleta. Conecte a loja de novo.", null, true);
  return { token, storeId };
}

// https://tiendanube.github.io/api-documentation/intro (Authorization: Bearer + User-Agent com contato são obrigatórios)
async function api<T = unknown>(a: Access, path: string, init: { method?: string; body?: unknown } = {}) {
  const contact = platformEnv("APP_URL")?.trim() || "integracao de loja";
  return storeFetch<T>(PLATFORM, `${API_BASE}/${a.storeId}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${a.token}`, "User-Agent": `Jett (${contact})` },
  });
}

const isNotFound = (e: unknown) => e instanceof StoreApiError && e.status === 404;

/** Lista paginada (page/per_page, cabeçalho Link rel="next"). Página além do fim responde 404 → lista vazia. */
async function listPage(a: Access, path: string, params: Record<string, string>, cursor: string | null) {
  const page = Math.max(1, Number(cursor) || 1);
  const q = new URLSearchParams({ ...params, page: String(page), per_page: String(PER_PAGE) });
  try {
    const r = await api<unknown>(a, `${path}?${q}`);
    const items = arr(r.data).map(obj);
    const link = r.headers.get("link");
    const more = link ? /rel="next"/.test(link) : items.length === PER_PAGE;
    return { items, next: more && items.length > 0 ? String(page + 1) : null };
  } catch (e) {
    if (isNotFound(e)) return { items: [] as Json[], next: null };
    throw e;
  }
}

// -------- mapeamentos

// https://tiendanube.github.io/api-documentation/resources/product + /resources/product-variant
export function mapNuvemshopProduct(p: Json): ExtProduct[] {
  const id = str(p.id);
  if (!id) return [];
  const name = localized(p.name) ?? "Produto sem nome";
  const variants = arr(p.variants).map(obj);
  const hasVariations = arr(p.attributes).length > 0 || variants.length > 1;
  const category = localized(obj(arr(p.categories)[0]).name);
  const description = stripHtml(localized(p.description));
  // "unlisted" continua vendável pelo link direto; só "hidden" sai da venda
  const active = typeof p.visibility === "string" ? p.visibility !== "hidden" : p.published !== false;
  return variants.map((v) => {
    const label = arr(v.values).map(localized).filter(Boolean).join(" / ") || null;
    const price = toCents(v.price);
    const promo = toCents(v.promotional_price);
    const untracked = v.stock_management === false || v.stock === null || v.stock === undefined || v.stock === "";
    return {
      externalId: id,
      // a Nuvemshop sempre tem ao menos uma variação; guardamos o id dela porque estoque/preço e itens de pedido usam esse id
      externalVariantId: str(v.id),
      sku: str(v.sku),
      name: hasVariations && label ? `${name} – ${label}` : name,
      baseName: hasVariations ? name : null,
      variant: hasVariations ? label : null,
      priceCents: promo > 0 && promo < price ? promo : price,
      stock: untracked ? null : Math.trunc(num(v.stock)),
      active,
      category,
      description,
      // TODO confirmar com loja real: campo "cost" da variação (preenchido só quando a loja informa o custo)
      costCents: v.cost !== undefined && v.cost !== null && v.cost !== "" ? toCents(v.cost) || undefined : undefined,
    };
  });
}

// https://tiendanube.github.io/api-documentation/resources/customer
function mapCustomer(x: Json, fallbackName?: string | null): ExtCustomer | null {
  const id = str(x.id);
  if (!id) return null;
  return {
    externalId: id,
    name: str(x.name) ?? fallbackName ?? str(x.email) ?? "Cliente",
    email: str(x.email),
    phone: str(x.phone),
    acceptsMarketing: typeof x.accepts_marketing === "boolean" ? x.accepts_marketing : null,
  };
}

function mapLines(products: unknown): ExtLine[] {
  return arr(products).map((raw) => {
    const l = obj(raw);
    return {
      externalProductId: str(l.product_id),
      externalVariantId: str(l.variant_id),
      sku: str(l.sku),
      name: str(l.name) ?? "Item",
      quantity: Math.trunc(num(l.quantity)),
      unitPriceCents: toCents(l.price),
    };
  });
}

// https://tiendanube.github.io/api-documentation/resources/order (status / payment_status)
function orderStatus(o: Json): ExtOrderStatus {
  const status = str(o.status);
  const pay = str(o.payment_status);
  if (status === "cancelled" || pay === "voided" || pay === "refunded") return "CANCELLED";
  if (pay === "paid" || pay === "partially_refunded") return "PAID";
  return "PENDING"; // pending, authorized (ainda não capturado), partially_paid, abandoned
}

// tipos de meio de pagamento: https://tiendanube.github.io/api-documentation/resources/transaction
const PAYMENT: Record<string, ExtPayment> = { pix: "PIX", credit_card: "CARTAO_CREDITO", debit_card: "CARTAO_DEBITO", boleto: "BOLETO" };
function paymentOf(o: Json): ExtPayment | null {
  // TODO confirmar com loja real: valores de payment_details.method (a doc só mostra "custom"; assumimos os tipos da Transaction)
  const method = str(obj(o.payment_details).method)?.toLowerCase();
  if (method) return PAYMENT[method] ?? "OUTRO";
  return str(o.gateway) ? "OUTRO" : null;
}

/** Frete pago pelo cliente: soma de consumer_cost das fulfillment orders; sem elas, total − (subtotal − desconto). */
function shippingOf(o: Json, subtotal: number, discount: number, total: number): number {
  const fos = arr(o.fulfillment_orders ?? o.fulfillments).map(obj);
  const costs = fos.map((f) => obj(obj(f.shipping).consumer_cost).value).filter((v) => v !== undefined && v !== null);
  if (costs.length) return costs.reduce<number>((s, v) => s + toCents(v), 0);
  if (o.shipping_cost_customer !== undefined) return toCents(o.shipping_cost_customer);
  return Math.max(0, total - subtotal + discount);
}

/**
 * Envio marcado na Nuvemshop. Fulfillment orders: DISPATCHED = enviado, DELIVERED = entregue
 * (https://tiendanube.github.io/api-documentation/resources/fulfillment-order). Sem elas, o campo antigo shipping_status.
 * TODO confirmar com loja real: se o pedido do webhook/listagem já traz fulfillment_orders com status e tracking_info.
 */
export function fulfillmentOf(o: Json): ExtFulfillment | null {
  const fos = arr(o.fulfillment_orders ?? o.fulfillments).map(obj).filter((f) => str(f.status));
  const code = fos.map((f) => str(obj(f.tracking_info).code)).find(Boolean) ?? str(o.shipping_tracking_number);
  if (fos.length) {
    const st = fos.map((f) => (str(f.status) ?? "").toUpperCase());
    if (st.every((x) => x === "DELIVERED")) return { status: "ENTREGUE", trackingCode: code, carrier: null };
    if (st.every((x) => ["DISPATCHED", "DELIVERED"].includes(x))) return { status: "ENVIADO", trackingCode: code, carrier: null };
    return null;
  }
  const legacy = str(o.shipping_status);
  // valores documentados: unpacked, shipped, unshipped, delivered, partially_packed, partially_fulfilled
  if (legacy === "delivered") return { status: "ENTREGUE", trackingCode: code, carrier: null };
  if (legacy === "shipped" || legacy === "fulfilled") return { status: "ENVIADO", trackingCode: code, carrier: null };
  return null;
}

export function mapNuvemshopOrder(o: Json): ExtOrder {
  const subtotal = toCents(o.subtotal);
  // TODO confirmar com loja real: se "discount" já inclui promotional_discount.total_discount_amount (a doc não diz)
  const discount = toCents(o.discount);
  const total = toCents(o.total);
  const id = str(o.id) ?? "";
  return {
    externalId: id,
    number: str(o.number) ?? id,
    status: orderStatus(o),
    createdAt: isoDate(o.created_at),
    customer: mapCustomer(obj(o.customer), str(o.contact_name)),
    lines: mapLines(o.products),
    discountCents: discount,
    shippingCents: shippingOf(o, subtotal, discount, total),
    totalCents: total,
    payment: paymentOf(o),
    fulfillment: fulfillmentOf(o) ?? undefined,
  };
}

// https://tiendanube.github.io/api-documentation/resources/abandoned-checkout
function mapCart(x: Json): ExtCart {
  // o checkout abandonado documentado traz só contact_email/contact_name/contact_phone (sem objeto customer):
  // sem cadastro, o cliente é identificado pelo e-mail. TODO confirmar com loja real se "customer" vem para quem tem conta.
  const email = str(x.contact_email);
  const contact: ExtCustomer | null = email ? { externalId: `email:${email.toLowerCase()}`, name: str(x.contact_name) ?? email, email, phone: str(x.contact_phone), acceptsMarketing: null } : null;
  return {
    externalId: str(x.id) ?? "",
    customer: mapCustomer(obj(x.customer), str(x.contact_name)) ?? contact,
    lines: mapLines(x.products),
    totalCents: toCents(x.total),
    recoveryUrl: str(x.abandoned_checkout_url),
    updatedAt: isoDate(x.updated_at ?? x.created_at),
  };
}

// -------- webhooks
// https://tiendanube.github.io/api-documentation/resources/webhook
const EVENTS = [
  "order/created",
  "order/paid",
  "order/updated",
  "order/cancelled",
  "product/created",
  "product/updated",
  "product/deleted",
  "customer/created",
  "customer/updated",
  "app/uninstalled",
];

async function ourWebhooks(a: Access, url: string): Promise<Json[]> {
  const r = await api<unknown>(a, `/webhooks?${new URLSearchParams({ url, per_page: "200" })}`);
  return arr(r.data).map(obj).filter((w) => str(w.url) === url);
}

export const nuvemshopAdapter: StoreAdapter = {
  platform: "NUVEMSHOP",
  name: "Nuvemshop",
  auth: "OAUTH",
  fields: [],

  available() {
    if (!platformEnv("NUVEMSHOP_APP_ID")?.trim() || !platformEnv("NUVEMSHOP_CLIENT_SECRET")?.trim())
      return { ok: false, reason: "O Jett ainda não foi registrado como aplicativo na Nuvemshop." };
    return { ok: true };
  },

  // https://tiendanube.github.io/api-documentation/authentication (Authorization flow)
  authorizeUrl({ state }) {
    // TODO confirmar com loja real: a URL de retorno é a cadastrada no painel de parceiros (não vai na URL); só o state é repassado
    return `${AUTH_BASE}/${encodeURIComponent(appKeys().appId)}/authorize?${new URLSearchParams({ state })}`;
  },

  // https://tiendanube.github.io/api-documentation/authentication + /resources/store
  async exchangeCode({ query }) {
    const code = query.get("code");
    if (!code) throw new StoreApiError("A Nuvemshop não devolveu a autorização. Tente conectar de novo.");
    const { appId, secret } = appKeys();
    const r = await storeFetch<unknown>(PLATFORM, `${AUTH_BASE}/authorize/token`, {
      method: "POST",
      body: { client_id: appId, client_secret: secret, grant_type: "authorization_code", code },
    });
    const d = obj(r.data);
    const token = str(d.access_token);
    const userId = str(d.user_id);
    if (!token || !userId) throw new StoreApiError("A Nuvemshop não liberou o acesso (código vencido ou já usado). Tente conectar de novo.");
    const store = obj((await api<unknown>({ token, storeId: userId }, "/store")).data);
    const domain = str(arr(store.domains)[0]) ?? str(store.original_domain) ?? "";
    return { credentials: { accessToken: token, userId }, externalStoreId: userId, storeUrl: cleanStoreUrl(domain), storeName: localized(store.name) };
  },

  // https://tiendanube.github.io/api-documentation/resources/webhook (GET/POST /webhooks)
  async registerWebhooks(c) {
    const a = access(c);
    const have = new Set((await ourWebhooks(a, c.webhookUrl)).map((w) => str(w.event)));
    for (const event of EVENTS) {
      if (have.has(event)) continue;
      await api(a, "/webhooks", { method: "POST", body: { event, url: c.webhookUrl } });
    }
  },

  // https://tiendanube.github.io/api-documentation/resources/webhook (DELETE /webhooks/{id})
  async disconnect(c) {
    const a = access(c);
    for (const w of await ourWebhooks(a, c.webhookUrl).catch(() => [])) {
      const id = str(w.id);
      if (id) await api(a, `/webhooks/${id}`, { method: "DELETE" }).catch(() => undefined);
    }
  },

  // https://tiendanube.github.io/api-documentation/resources/product (GET /products)
  async listProducts(c, cursor) {
    const { items, next } = await listPage(access(c), "/products", {}, cursor);
    return { items: items.flatMap(mapNuvemshopProduct), next };
  },

  // https://tiendanube.github.io/api-documentation/resources/product (GET /products/{id})
  async getProduct(c, externalId) {
    try {
      return mapNuvemshopProduct(obj((await api<unknown>(access(c), `/products/${encodeURIComponent(externalId)}`)).data));
    } catch (e) {
      if (isNotFound(e)) return []; // produto apagado na loja
      throw e;
    }
  },

  // https://tiendanube.github.io/api-documentation/resources/customer (GET /customers)
  async listCustomers(c, cursor) {
    const { items, next } = await listPage(access(c), "/customers", {}, cursor);
    return { items: items.map((x) => mapCustomer(x)).filter((x): x is ExtCustomer => x !== null), next };
  },

  // https://tiendanube.github.io/api-documentation/resources/order (GET /orders, updated_at_min, aggregates)
  async listOrders(c, since, cursor) {
    const params = { updated_at_min: since.toISOString(), aggregates: "fulfillment_orders" };
    const { items, next } = await listPage(access(c), "/orders", params, cursor);
    return { items: items.map(mapNuvemshopOrder), next };
  },

  // https://tiendanube.github.io/api-documentation/resources/order (GET /orders/{id})
  async getOrder(c, externalId) {
    try {
      const r = await api<unknown>(access(c), `/orders/${encodeURIComponent(externalId)}?aggregates=fulfillment_orders`);
      return mapNuvemshopOrder(obj(r.data));
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  },

  // https://tiendanube.github.io/api-documentation/resources/abandoned-checkout (GET /checkouts; só últimos 30 dias, sem filtro "desde")
  async listAbandonedCarts(c, since) {
    const a = access(c);
    const out: ExtCart[] = [];
    let cursor: string | null = "1";
    for (let i = 0; cursor && i < 20; i++) {
      const page: { items: Json[]; next: string | null } = await listPage(a, "/checkouts", {}, cursor);
      for (const x of page.items) {
        const cart = mapCart(x);
        if (cart.externalId && Date.parse(cart.updatedAt) >= since.getTime()) out.push(cart);
      }
      cursor = page.next;
    }
    return out;
  },

  // https://tiendanube.github.io/api-documentation/resources/product-variant (POST /products/{id}/variants/stock)
  async setStock(c, p) {
    // TODO confirmar com loja real: lojas com vários centros de distribuição (Multi CD) podem exigir inventory_levels com location_id
    const body: Json = { action: "replace", value: Math.max(0, Math.trunc(p.quantity)) };
    if (p.externalVariantId) body.id = idValue(p.externalVariantId);
    await api(access(c), `/products/${encodeURIComponent(p.externalId)}/variants/stock`, { method: "POST", body });
  },

  // https://tiendanube.github.io/api-documentation/resources/product-variant (PUT /products/{product_id}/variants/{id})
  async setPrice(c, p) {
    const a = access(c);
    let variantId = p.externalVariantId;
    if (!variantId) {
      const variants = await nuvemshopAdapter.getProduct(c, p.externalId);
      if (variants.length !== 1) throw new StoreApiError("Não foi possível identificar a variação deste produto na Nuvemshop.");
      variantId = variants[0].externalVariantId;
    }
    if (!variantId) throw new StoreApiError("Não foi possível identificar a variação deste produto na Nuvemshop.");
    // TODO confirmar com loja real: muda só "price"; um promotional_price ativo continua valendo na vitrine
    await api(a, `/products/${encodeURIComponent(p.externalId)}/variants/${encodeURIComponent(variantId)}`, { method: "PUT", body: { price: fromCents(p.priceCents) } });
  },

  // https://tiendanube.github.io/api-documentation/resources/fulfillment-order (GET + PATCH status) e /resources/order (POST /orders/{id}/close)
  async setFulfillment(c, p) {
    const a = access(c);
    const orderPath = `/orders/${encodeURIComponent(p.externalOrderId)}`;
    const fos = arr((await api<unknown>(a, `${orderPath}/fulfillment-orders`)).data).map(obj);
    for (const fo of fos) {
      const id = str(fo.id);
      if (!id) continue;
      const current = str(fo.status) ?? "";
      const shipping = obj(fo.shipping);
      let target: string | null = null;
      if (p.status === "CONCLUIDO") {
        target = current === "DELIVERED" ? null : "DELIVERED";
      } else if (!["DISPATCHED", "READY_FOR_PICKUP", "DELIVERED"].includes(current)) {
        target = shipping.type === "pickup" && obj(shipping.extras).shippable !== true ? "READY_FOR_PICKUP" : "DISPATCHED";
      }
      if (target) await api(a, `${orderPath}/fulfillment-orders/${encodeURIComponent(id)}`, { method: "PATCH", body: { status: target } });
    }
    // pedido concluído é arquivado ("closed") na Nuvemshop
    if (p.status === "CONCLUIDO") await api(a, `${orderPath}/close`, { method: "POST" });
  },

  // https://tiendanube.github.io/api-documentation/resources/product (POST /products, visibility)
  async createProduct(c, p) {
    const body = {
      name: { pt: p.name },
      description: { pt: p.description },
      visibility: "hidden", // fica oculto até a loja publicar
      variants: [{ price: fromCents(p.priceCents), sku: p.sku, stock: p.stock === null ? "" : Math.max(0, Math.trunc(p.stock)) }],
    };
    const prod = obj((await api<unknown>(access(c), "/products", { method: "POST", body })).data);
    const externalId = str(prod.id);
    if (!externalId) throw new StoreApiError("A Nuvemshop não confirmou o cadastro do produto.");
    return { externalId, externalVariantId: str(obj(arr(prod.variants)[0]).id) };
  },

  // https://tiendanube.github.io/api-documentation/resources/script (POST/PUT /scripts: associação de script não autoinstalável)
  async installChat(c, scriptUrl) {
    const scriptId = platformEnv("NUVEMSHOP_CHAT_SCRIPT_ID")?.trim();
    if (!scriptId) throw new StoreApiError("O chat do Jett ainda não foi cadastrado como script do aplicativo na Nuvemshop.");
    const a = access(c);
    // o script carregador (publicado no painel de parceiros) lê o parâmetro "src" e injeta o chat do Jett
    const body = { script_id: idValue(scriptId), query_params: JSON.stringify({ src: scriptUrl }) };
    const list = arr(obj((await api<unknown>(a, "/scripts?per_page=50")).data).result).map(obj);
    const found = list.find((s) => str(s.id) === scriptId);
    // TODO confirmar com loja real: GET /scripts traz "params" preenchido só quando já existe a associação com esta loja
    const params = obj(found?.params);
    if (params.src === scriptUrl) return;
    if (found && Object.keys(params).length) await api(a, `/scripts/${encodeURIComponent(scriptId)}`, { method: "PUT", body });
    else await api(a, "/scripts", { method: "POST", body });
  },

  // https://tiendanube.github.io/api-documentation/resources/webhook (Verifying a webhook: HMAC-SHA256 hex do corpo com o client secret)
  verifyWebhook(_c, req) {
    const secret = platformEnv("NUVEMSHOP_CLIENT_SECRET")?.trim();
    const sig = req.headers.get("x-linkedstore-hmac-sha256") ?? req.headers.get("http_x_linkedstore_hmac_sha256");
    if (!secret || !sig) return false;
    return safeEqual(sig.trim().toLowerCase(), hmacHex(secret, req.rawBody));
  },

  // https://tiendanube.github.io/api-documentation/resources/webhook (Parameters: { store_id, event, id })
  async parseWebhook(c, req) {
    let body: Json;
    try {
      body = obj(JSON.parse(req.rawBody));
    } catch {
      return [{ kind: "PING" }];
    }
    const storeId = str(body.store_id);
    if (c.externalStoreId && storeId && storeId !== c.externalStoreId) return [{ kind: "PING" }];
    const event = str(body.event) ?? "";
    // store/redact (LGPD) chega depois da desinstalação: mesmo tratamento
    if (event === "app/uninstalled" || event === "store/redact") return [{ kind: "UNINSTALLED" }];
    const id = str(body.id);
    if (!id) return [{ kind: "PING" }];
    if (event.startsWith("order/")) return [{ kind: "ORDER_REF", externalId: id }];
    if (event.startsWith("product/")) return [{ kind: "PRODUCT", externalId: id }];
    if (event === "customer/created" || event === "customer/updated") {
      try {
        const customer = mapCustomer(obj((await api<unknown>(access(c), `/customers/${encodeURIComponent(id)}`)).data));
        return customer ? [{ kind: "CUSTOMER", customer }] : [{ kind: "PING" }];
      } catch (e) {
        if (isNotFound(e)) return [{ kind: "PING" }];
        throw e;
      }
    }
    return [{ kind: "PING" }];
  },
};
