/**
 * WooCommerce — REST API v3 (/wp-json/wc/v3) com chave do cliente (ck_) e segredo (cs_) por HTTPS (Basic auth).
 * Doc geral: https://woocommerce.github.io/woocommerce-rest-api-docs/
 *
 * Não implementados: `installChat` (não há API para inserir script no tema) e `listAbandonedCarts`
 * (o WooCommerce não guarda carrinhos abandonados sem plugin).
 */
import type { ConnectResult, ExtCustomer, ExtLine, ExtOrder, ExtPayment, ExtProduct, ExtRefund, Page, StoreAdapter, StoreConn, StoreEvent } from "../types";
import { StoreApiError, cleanStoreUrl, fromCents, hmacBase64, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";

const P = "A loja WooCommerce";
const TOPICS = ["order.created", "order.updated", "order.deleted", "product.created", "product.updated", "product.deleted", "customer.created", "customer.updated"];
const PER_PAGE = 100; // máximo do WP REST

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const idOf = (v: unknown) => (num(v) > 0 ? String(num(v)) : null);
/** Datas *_gmt do WooCommerce vêm sem fuso ("2026-11-20T13:05:00"). */
const gmt = (v: unknown) => {
  const s = str(v);
  if (!s) return new Date().toISOString();
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

/** Bloqueia endereços internos (o servidor do Jett é quem chama a URL digitada). */
function isPrivateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || (!h.includes(".") && !h.includes(":"))) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  return h.includes(":"); // IPv6 literal: recusado
}

/** Endereço digitado → "loja.com.br" ou "loja.com.br/subpasta" (sem protocolo). Lança erro amigável. */
export function normalizeSite(input: string): string {
  const raw = input.trim();
  if (!raw) throw new StoreApiError("Informe o endereço do site da loja.");
  if (/^http:\/\//i.test(raw)) throw new StoreApiError("O endereço precisa usar https:// (o WooCommerce só aceita as chaves com conexão segura).");
  const site = cleanStoreUrl(raw).split(/[?#]/)[0].replace(/\/wp-json.*$/, "").replace(/\/+$/, "");
  let host: string;
  try {
    host = new URL(`https://${site}`).hostname;
  } catch {
    throw new StoreApiError("Endereço do site inválido. Exemplo: www.sualoja.com.br");
  }
  if (isPrivateHost(host)) throw new StoreApiError("Use o endereço público do site da loja (ex.: www.sualoja.com.br).");
  return site;
}

function auth(c: { consumerKey?: string; consumerSecret?: string }) {
  if (!c.consumerKey || !c.consumerSecret) throw new StoreApiError("A conexão com o WooCommerce está sem as chaves. Conecte a loja de novo.", null, true);
  return { Authorization: `Basic ${Buffer.from(`${c.consumerKey}:${c.consumerSecret}`).toString("base64")}` };
}

/** https://woocommerce.github.io/woocommerce-rest-api-docs/#authentication-over-https */
// TODO confirmar com loja real: alguns servidores (Apache/CGI) descartam o cabeçalho Authorization; a doc oferece
// consumer_key/consumer_secret na URL como alternativa, mas não usamos (o segredo iria parar em logs de acesso).
async function wc<T>(site: string, creds: Record<string, string>, path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number> } = {}) {
  const q = init.query ? `?${new URLSearchParams(Object.entries(init.query).map(([k, v]) => [k, String(v)])).toString()}` : "";
  return storeFetch<T>(P, `https://${site}/wp-json/wc/v3${path}${q}`, { method: init.method, body: init.body, headers: auth(creds) });
}
const call = <T>(c: StoreConn, path: string, init?: Parameters<typeof wc>[3]) => wc<T>(normalizeSite(c.storeUrl), c.credentials, path, init);
/** Próxima página pelo cabeçalho X-WP-TotalPages. */
const nextPage = (h: Headers, page: number) => (page < (Number(h.get("x-wp-totalpages")) || 0) ? String(page + 1) : null);

/** Forma de pagamento pelo id/título do método (melhor esforço). */
export function paymentFrom(method: string | null, title: string | null): ExtPayment | null {
  const s = `${method ?? ""} ${title ?? ""}`.toLowerCase().trim();
  if (!s) return null;
  if (s.includes("pix")) return "PIX";
  if (s.includes("boleto") || s.includes("ticket")) return "BOLETO";
  if (/d[ée]bito|debit/.test(s)) return "CARTAO_DEBITO";
  if (/cr[ée]dito|credit|cart[ãa]o|card|stripe/.test(s)) return "CARTAO_CREDITO";
  return "OUTRO";
}

/** https://woocommerce.github.io/woocommerce-rest-api-docs/#order-properties (status) */
export function orderStatus(status: unknown): ExtOrder["status"] {
  const s = String(status ?? "");
  if (s === "processing" || s === "completed") return "PAID";
  if (s === "cancelled" || s === "refunded" || s === "failed" || s === "trash") return "CANCELLED";
  return "PENDING"; // pending, on-hold (ex.: aguardando boleto/transferência), checkout-draft
}

function mapCustomer(raw: unknown): ExtCustomer | null {
  const c = obj(raw);
  const id = idOf(c.id);
  if (!id) return null;
  const billing = obj(c.billing);
  const email = str(c.email) ?? str(billing.email);
  const name = [str(c.first_name) ?? str(billing.first_name), str(c.last_name) ?? str(billing.last_name)].filter(Boolean).join(" ") || str(c.username) || email || "Cliente WooCommerce";
  // o WooCommerce não guarda consentimento de marketing
  return { externalId: id, name, email, phone: str(billing.phone), acceptsMarketing: null };
}

/** https://woocommerce.github.io/woocommerce-rest-api-docs/#order-properties */
export function mapOrder(raw: unknown): ExtOrder | null {
  const o = obj(raw);
  const id = idOf(o.id);
  if (!id) return null;
  const b = obj(o.billing);
  const email = str(b.email);
  const name = [str(b.first_name), str(b.last_name)].filter(Boolean).join(" ") || email || "Cliente WooCommerce";
  const customerId = idOf(o.customer_id);
  // compra como visitante (customer_id 0): identifica pelo e-mail
  const extCustomerId = customerId ?? (email ? `guest:${email.toLowerCase()}` : null);
  return {
    externalId: id,
    number: str(o.number) ?? id,
    status: orderStatus(o.status),
    createdAt: gmt(o.date_created_gmt ?? o.date_created),
    customer: extCustomerId ? { externalId: extCustomerId, name, email, phone: str(b.phone), acceptsMarketing: null } : null,
    lines: arr(o.line_items).map((x): ExtLine => {
      const l = obj(x);
      const qty = num(l.quantity);
      // subtotal = total da linha antes dos cupons (sem imposto); somamos o imposto para fechar com `total`
      const lineCents = toCents(l.subtotal) + toCents(l.subtotal_tax);
      return { externalProductId: idOf(l.product_id), externalVariantId: idOf(l.variation_id), sku: str(l.sku), name: str(l.name) ?? "Item", quantity: qty, unitPriceCents: qty > 0 ? Math.round(lineCents / qty) : lineCents };
    }),
    discountCents: toCents(o.discount_total) + toCents(o.discount_tax),
    shippingCents: toCents(o.shipping_total) + toCents(o.shipping_tax),
    totalCents: toCents(o.total),
    payment: paymentFrom(str(o.payment_method), str(o.payment_method_title)),
    // link "pagar pedido" do WooCommerce (pedido pendente). TODO confirmar com loja real
    paymentUrl: str(o.payment_url) ?? undefined,
    // "Concluído" no WooCommerce = pedido entregue/finalizado (o inverso do que o Jett manda ao concluir)
    fulfillment: o.status === "completed" ? { status: "ENTREGUE", trackingCode: trackingOf(o), carrier: null } : undefined,
  };
}

/**
 * Código de rastreio guardado por extensões comuns (o WooCommerce puro não tem campo de rastreio).
 * TODO confirmar com loja real: chaves do plugin "Claudio Sanches – Correios" e similares.
 */
function trackingOf(o: Json): string | null {
  for (const x of arr(o.meta_data)) {
    const m = obj(x);
    if (["_correios_tracking_code", "_tracking_number", "_tracking_code"].includes(String(m.key)) && str(m.value)) return str(m.value)!.split(",")[0].trim();
  }
  return null;
}

/**
 * Reembolsos com itens. A API não diz se as peças voltaram ao estoque (isso é marcado só na hora do reembolso),
 * então o Jett não devolve ao estoque sozinho e avisa a equipe para conferir.
 * https://woocommerce.github.io/woocommerce-rest-api-docs/#list-all-refunds
 */
export function mapRefunds(raw: unknown): ExtRefund[] {
  return arr(raw).map((x) => {
    const r = obj(x);
    return {
      externalId: idOf(r.id) ?? "",
      amountCents: Math.abs(toCents(r.amount)),
      restock: false,
      restockUnknown: true,
      lines: arr(r.line_items)
        .map((y) => {
          const l = obj(y);
          return { externalProductId: idOf(l.product_id), externalVariantId: idOf(l.variation_id), sku: str(l.sku), quantity: Math.abs(num(l.quantity)) };
        })
        .filter((l) => l.quantity > 0),
    };
  }).filter((r) => r.externalId);
}

/** Busca os itens dos reembolsos só dos pedidos que têm reembolso (o pedido traz apenas o resumo). */
async function withRefunds(c: StoreConn, raw: unknown, order: ExtOrder | null): Promise<ExtOrder | null> {
  if (!order || !arr(obj(raw).refunds).length) return order;
  const { data } = await call<unknown[]>(c, `/orders/${encodeURIComponent(order.externalId)}/refunds`, { query: { per_page: 50 } });
  return { ...order, refunds: mapRefunds(data) };
}

const stockOf = (x: Json): number | null => (x.manage_stock === true ? num(x.stock_quantity) : null);
const category = (p: Json) => str(obj(arr(p.categories)[0]).name);
const isActive = (s: unknown) => s === "publish";

/** Produto simples (ou variável sem variações) → 1 item; variável → 1 item por variação. */
export function mapProduct(p: Json, variations: Json[]): ExtProduct[] {
  const base = {
    externalId: String(num(p.id)),
    category: category(p),
    description: stripHtml(str(p.description) ?? str(p.short_description)),
  };
  const title = str(p.name) ?? "Produto";
  if (p.type !== "variable" || !variations.length) {
    return [{ ...base, externalVariantId: null, sku: str(p.sku), name: title, baseName: null, variant: null, priceCents: toCents(p.price ?? p.regular_price), stock: stockOf(p), active: isActive(p.status) }];
  }
  return variations.map((v) => {
    const label = arr(v.attributes).map((a) => str(obj(a).option)).filter(Boolean).join(" / ") || `#${num(v.id)}`;
    // manage_stock "parent": o saldo é o do produto pai
    const stock = v.manage_stock === "parent" ? stockOf(p) : stockOf(v);
    return { ...base, externalVariantId: String(num(v.id)), sku: str(v.sku) ?? str(p.sku), name: `${title} – ${label}`, baseName: title, variant: label, priceCents: toCents(v.price ?? v.regular_price), stock, active: isActive(p.status) && v.status !== "private" && v.status !== "draft" };
  });
}

/** https://woocommerce.github.io/woocommerce-rest-api-docs/#list-all-product-variations */
async function variationsOf(c: StoreConn, productId: string): Promise<Json[]> {
  const out: Json[] = [];
  for (let page = 1; page <= 20; page++) {
    const { data, headers } = await call<unknown[]>(c, `/products/${productId}/variations`, { query: { per_page: PER_PAGE, page } });
    out.push(...arr(data).map(obj));
    if (!nextPage(headers, page)) break;
  }
  return out;
}
async function expand(c: StoreConn, p: Json) {
  return mapProduct(p, p.type === "variable" ? await variationsOf(c, String(num(p.id))) : []);
}

/** 404 → null (pedido/produto apagado). */
async function orNull<T>(f: () => Promise<T>): Promise<T | null> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof StoreApiError && e.status === 404) return null;
    throw e;
  }
}
/** Caminho do item: produto simples ou variação. */
const itemPath = (p: { externalId: string; externalVariantId: string | null }) => (p.externalVariantId ? `/products/${encodeURIComponent(p.externalId)}/variations/${encodeURIComponent(p.externalVariantId)}` : `/products/${encodeURIComponent(p.externalId)}`);

export const woocommerceAdapter: StoreAdapter = {
  platform: "WOOCOMMERCE",
  name: "WooCommerce",
  auth: "KEY",
  fields: [
    { key: "storeUrl", label: "Endereço do site", placeholder: "www.sualoja.com.br", hint: "Precisa abrir com https://" },
    { key: "consumerKey", label: "Chave do cliente (começa com ck_)", placeholder: "ck_...", secret: true, hint: "WooCommerce > Configurações > Avançado > REST API > Adicionar chave (permissão Leitura/Gravação)" },
    { key: "consumerSecret", label: "Segredo do cliente (começa com cs_)", placeholder: "cs_...", secret: true },
  ],
  available: () => ({ ok: true }),

  /** Confere as chaves com GET /system_status. https://woocommerce.github.io/woocommerce-rest-api-docs/#system-status */
  async connectWithKeys(fields): Promise<ConnectResult> {
    const site = normalizeSite(fields.storeUrl ?? "");
    const consumerKey = (fields.consumerKey ?? "").trim();
    const consumerSecret = (fields.consumerSecret ?? "").trim();
    if (!/^ck_[A-Za-z0-9]{20,64}$/.test(consumerKey)) throw new StoreApiError("A chave do cliente deve começar com ck_ (copie de WooCommerce > Configurações > Avançado > REST API).");
    if (!/^cs_[A-Za-z0-9]{20,64}$/.test(consumerSecret)) throw new StoreApiError("O segredo do cliente deve começar com cs_ (aparece só uma vez, ao criar a chave).");
    const credentials = { consumerKey, consumerSecret };
    const notFound = "Não encontramos a API do WooCommerce nesse endereço. Confira o endereço do site e se os links permanentes do WordPress estão ativos (Configurações > Links permanentes).";
    let ok = false;
    try {
      const { data } = await wc<unknown>(site, credentials, "/system_status");
      ok = Boolean(obj(data).environment);
    } catch (e) {
      if (!(e instanceof StoreApiError)) throw e;
      if (e.status === 401 || e.status === 403) throw new StoreApiError("O WooCommerce recusou as chaves. Confira se copiou a chave e o segredo certos e se a chave é de um administrador com permissão de Leitura/Gravação.", e.status);
      // 404, ou 200 com HTML (site sem a API REST): mesmo aviso
      if (e.status === 404 || e.status === 200) throw new StoreApiError(notFound, e.status);
      throw new StoreApiError(e.status ? `O site respondeu com erro ${e.status} ao conferir as chaves. Tente de novo em instantes.` : "Não conseguimos falar com o site. Confira o endereço e se ele abre com https://.", e.status);
    }
    if (!ok) throw new StoreApiError(notFound);
    // nome do site (índice público do WordPress, melhor esforço)
    let storeName: string | null = null;
    try {
      const { data } = await storeFetch<unknown>(P, `https://${site}/wp-json/`);
      storeName = str(obj(data).name);
    } catch {
      // sem nome: a tela mostra o endereço
    }
    return { credentials, externalStoreId: null, storeUrl: site, storeName };
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#webhooks (secret = segredo desta conexão) */
  async registerWebhooks(c) {
    const { data } = await call<unknown[]>(c, "/webhooks", { query: { per_page: PER_PAGE, status: "all" } });
    const mine = arr(data).map(obj).filter((w) => w.delivery_url === c.webhookUrl);
    for (const topic of TOPICS) {
      const found = mine.find((w) => w.topic === topic);
      if (found?.status === "active") continue;
      // o WooCommerce desativa o webhook depois de várias falhas: reativa com o mesmo segredo
      if (found) await call(c, `/webhooks/${num(found.id)}`, { method: "PUT", body: { status: "active", secret: c.webhookSecret } });
      else await call(c, "/webhooks", { method: "POST", body: { name: `Jett – ${topic}`, topic, delivery_url: c.webhookUrl, secret: c.webhookSecret, status: "active" } });
    }
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#delete-a-webhook */
  async disconnect(c) {
    try {
      const { data } = await call<unknown[]>(c, "/webhooks", { query: { per_page: PER_PAGE, status: "all" } });
      for (const w of arr(data).map(obj).filter((x) => x.delivery_url === c.webhookUrl)) {
        await call(c, `/webhooks/${num(w.id)}`, { method: "DELETE", query: { force: "true" } });
      }
    } catch {
      // melhor esforço (chave revogada etc.)
    }
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#list-all-products */
  async listProducts(c, cursor): Promise<Page<ExtProduct>> {
    const page = Math.max(1, Number(cursor) || 1);
    const { data, headers } = await call<unknown[]>(c, "/products", { query: { per_page: 50, page, orderby: "id", order: "asc", status: "any" } });
    const items: ExtProduct[] = [];
    for (const p of arr(data).map(obj)) items.push(...(await expand(c, p)));
    return { items, next: nextPage(headers, page) };
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#retrieve-a-product */
  async getProduct(c, externalId) {
    const r = await orNull(() => call<unknown>(c, `/products/${encodeURIComponent(externalId)}`));
    return r ? expand(c, obj(r.data)) : [];
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#list-all-customers */
  async listCustomers(c, cursor) {
    const page = Math.max(1, Number(cursor) || 1);
    const { data, headers } = await call<unknown[]>(c, "/customers", { query: { per_page: PER_PAGE, page, orderby: "id", order: "asc" } });
    return { items: arr(data).map(mapCustomer).filter((x): x is ExtCustomer => x !== null), next: nextPage(headers, page) };
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#list-all-orders (modified_after + dates_are_gmt) */
  async listOrders(c, since, cursor) {
    const page = Math.max(1, Number(cursor) || 1);
    const { data, headers } = await call<unknown[]>(c, "/orders", { query: { per_page: PER_PAGE, page, modified_after: since.toISOString().replace(/\.\d{3}Z$/, ""), dates_are_gmt: "true", orderby: "id", order: "asc" } });
    const items: ExtOrder[] = [];
    for (const raw of arr(data)) {
      const o = await withRefunds(c, raw, mapOrder(raw));
      if (o) items.push(o);
    }
    return { items, next: nextPage(headers, page) };
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#retrieve-an-order */
  async getOrder(c, externalId) {
    const r = await orNull(() => call<unknown>(c, `/orders/${encodeURIComponent(externalId)}`));
    return r ? withRefunds(c, r.data, mapOrder(r.data)) : null;
  },

  /** https://woocommerce.github.io/woocommerce-rest-api-docs/#update-a-product / #update-a-product-variation */
  async setStock(c, p) {
    await call(c, itemPath(p), { method: "PUT", body: { manage_stock: true, stock_quantity: Math.max(0, Math.trunc(p.quantity)) } });
  },

  async setPrice(c, p) {
    // TODO confirmar com loja real: se houver preço promocional (sale_price), ele continua valendo na loja.
    await call(c, itemPath(p), { method: "PUT", body: { regular_price: fromCents(p.priceCents) } });
  },

  /** "CONCLUIDO" → status completed; "ENVIADO" → nota visível ao cliente. https://woocommerce.github.io/woocommerce-rest-api-docs/#create-an-order-note */
  async setFulfillment(c, p) {
    const id = encodeURIComponent(p.externalOrderId);
    if (p.status === "CONCLUIDO") await call(c, `/orders/${id}`, { method: "PUT", body: { status: "completed" } });
    else await call(c, `/orders/${id}/notes`, { method: "POST", body: { note: p.note?.trim() || "Seu pedido foi enviado.", customer_note: true } });
  },

  /** Cria como rascunho. https://woocommerce.github.io/woocommerce-rest-api-docs/#create-a-product */
  async createProduct(c, p) {
    const body: Json = { name: p.name, type: "simple", status: "draft", sku: p.sku, regular_price: fromCents(p.priceCents), description: p.description };
    if (p.stock !== null) Object.assign(body, { manage_stock: true, stock_quantity: Math.max(0, Math.trunc(p.stock)) });
    const { data } = await call<unknown>(c, "/products", { method: "POST", body });
    const id = idOf(obj(data).id);
    if (!id) throw new StoreApiError(`${P} não devolveu o produto criado.`);
    return { externalId: id, externalVariantId: null };
  },

  /**
   * X-WC-Webhook-Signature = base64(HMAC-SHA256(corpo cru, secret)). https://woocommerce.github.io/woocommerce-rest-api-docs/#webhooks
   * O "ping" enviado ao criar o webhook (corpo `webhook_id=123`) vem sem assinatura: aceito, vira PING (não faz nada).
   */
  verifyWebhook(c, req) {
    const sig = req.headers.get("x-wc-webhook-signature");
    // TODO confirmar com loja real: formato exato do ping (não descrito na doc da API; vem do código do WooCommerce).
    if (!sig) return /^webhook_id=\d+$/.test(req.rawBody.trim());
    if (!c.webhookSecret) return false;
    return safeEqual(hmacBase64(c.webhookSecret, req.rawBody), sig.trim());
  },

  async parseWebhook(_c, req): Promise<StoreEvent[]> {
    if (/^webhook_id=\d+$/.test(req.rawBody.trim())) return [{ kind: "PING" }];
    const topic = (req.headers.get("x-wc-webhook-topic") ?? "").toLowerCase();
    let body: Json;
    try {
      body = obj(JSON.parse(req.rawBody));
    } catch {
      return [{ kind: "PING" }];
    }
    if (topic === "order.deleted") {
      // payload só com o id: o núcleo busca o pedido (na lixeira → cancelado; apagado de vez → null)
      const id = idOf(body.id);
      return id ? [{ kind: "ORDER_REF", externalId: id }] : [{ kind: "PING" }];
    }
    if (topic.startsWith("order.")) {
      const order = mapOrder(body);
      // com reembolso, o aviso não traz os itens devolvidos: o núcleo busca o pedido completo
      if (order && arr(obj(body).refunds).length) return [{ kind: "ORDER_REF", externalId: order.externalId }];
      return order ? [{ kind: "ORDER", order }] : [{ kind: "PING" }];
    }
    if (topic.startsWith("product.")) {
      // variação alterada → produto pai
      const id = idOf(body.parent_id) ?? idOf(body.id);
      return id ? [{ kind: "PRODUCT", externalId: id }] : [{ kind: "PING" }];
    }
    if (topic === "customer.created" || topic === "customer.updated") {
      const customer = mapCustomer(body);
      return customer ? [{ kind: "CUSTOMER", customer }] : [{ kind: "PING" }];
    }
    return [{ kind: "PING" }];
  },
};
