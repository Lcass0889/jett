/**
 * Shopify — app OAuth (authorization code grant) + Admin GraphQL API.
 *
 * Decisões:
 * - Ids externos são os números "legados" (o fim do gid://shopify/Product/123), iguais aos que chegam nos webhooks.
 * - No Shopify todo produto tem ao menos uma variação (a "padrão"): estoque e preço moram nela. Por isso o
 *   `externalVariantId` é sempre o id da variação — assim os itens dos pedidos (que sempre trazem variant_id)
 *   casam com o produto e o setStock não precisa de busca extra. `baseName`/`variant` ficam null quando o
 *   produto só tem a variação padrão.
 * - Token offline com expiração (obrigatório para apps novos): renovado com o refresh token antes de vencer.
 * - Botão do chat: NÃO há `installChat`. ScriptTag só funciona em temas "vintage" e apps da App Store devem usar
 *   theme app extension (app embed), que é configurada no projeto do app no Shopify, não por esta API.
 *   https://shopify.dev/docs/api/admin-graphql/latest/mutations/scriptTagCreate
 */
import { randomUUID } from "node:crypto";
import type { ConnectResult, ExtCart, ExtCustomer, ExtFulfillment, ExtLine, ExtOrder, ExtPayment, ExtProduct, ExtRefund, IncomingRequest, Page, StoreAdapter, StoreConn, StoreEvent } from "../types";
import { StoreApiError, cleanStoreUrl, fromCents, hmacBase64, hmacHex, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";
import { platformEnv } from "@/server/platform/env";

const P = "O Shopify";
const DEFAULT_API_VERSION = "2026-10"; // versão estável mais recente em shopify.dev/docs/api/admin-graphql (nov/2026)
const SHOP_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
/** write_* inclui read_* no Shopify. Fulfillment: pedidos atendidos pela própria loja (merchant managed). */
export const SHOPIFY_SCOPES = ["read_products", "write_products", "read_inventory", "write_inventory", "read_locations", "read_orders", "read_customers", "read_merchant_managed_fulfillment_orders", "write_merchant_managed_fulfillment_orders"];
const TOPICS = ["ORDERS_CREATE", "ORDERS_PAID", "ORDERS_UPDATED", "ORDERS_CANCELLED", "PRODUCTS_CREATE", "PRODUCTS_UPDATE", "PRODUCTS_DELETE", "CUSTOMERS_CREATE", "CUSTOMERS_UPDATE", "APP_UNINSTALLED"];

function env() {
  return { key: platformEnv("SHOPIFY_API_KEY")?.trim() ?? "", secret: platformEnv("SHOPIFY_API_SECRET")?.trim() ?? "", version: process.env.SHOPIFY_API_VERSION?.trim() || DEFAULT_API_VERSION };
}
function requireEnv() {
  const e = env();
  if (!e.key || !e.secret) throw new StoreApiError("O Jett ainda não foi registrado como aplicativo no Shopify.");
  return e;
}

/** "sualoja", "https://sualoja.myshopify.com/admin" → "sualoja.myshopify.com" (ou null se não for um domínio myshopify). */
export function normalizeShop(input: string): string | null {
  let s = cleanStoreUrl(input).split(/[/?#]/)[0] ?? "";
  if (s && !s.includes(".")) s = `${s}.myshopify.com`;
  return SHOP_RE.test(s) ? s : null;
}
function shopOf(c: StoreConn): string {
  const s = (c.externalStoreId ?? c.storeUrl).toLowerCase();
  if (!SHOP_RE.test(s)) throw new StoreApiError("Endereço da loja Shopify inválido. Conecte a loja de novo.");
  return s;
}

const gid = (type: string, id: string) => (id.startsWith("gid://") ? id : `gid://shopify/${type}/${id}`);
const legacy = (id: string) => id.split("?")[0].split("/").pop() ?? id;
type Money = { shopMoney: { amount: string } } | null | undefined;
const cents = (m: Money) => toCents(m?.shopMoney?.amount);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Forma de pagamento pelo nome do gateway/método (melhor esforço; os nomes variam por gateway). */
export function paymentFrom(names: (string | null | undefined)[]): ExtPayment | null {
  const s = names.filter(Boolean).join(" ").toLowerCase();
  if (!s) return null;
  if (s.includes("pix")) return "PIX";
  if (s.includes("boleto")) return "BOLETO";
  if (/gift|presente|manual|dinheiro|cash/.test(s)) return "OUTRO";
  if (/d[ée]bito|debit/.test(s)) return "CARTAO_DEBITO";
  if (/cr[ée]dito|credit|cart[ãa]o|card|shopify_payments|shopify payments/.test(s)) return "CARTAO_CREDITO";
  return "OUTRO";
}

// ------------------------------------------------------------------ OAuth

/** https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/authorization-code-grant (passo 2: verificar o hmac) */
export function verifyOAuthQuery(query: URLSearchParams, secret: string): boolean {
  const hmac = query.get("hmac");
  if (!hmac || !secret) return false;
  const entries = [...query.entries()].filter(([k]) => k !== "hmac").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const decoded = entries.map(([k, v]) => `${k}=${v}`).join("&");
  // TODO confirmar com loja real: a doc usa os valores decodificados; as bibliotecas oficiais re-codificam
  // (URLSearchParams). Aceitamos as duas formas — ambas exigem o segredo do app.
  const encoded = new URLSearchParams(entries).toString();
  const want = hmac.toLowerCase();
  return safeEqual(hmacHex(secret, decoded), want) || safeEqual(hmacHex(secret, encoded), want);
}

type TokenResponse = { access_token?: string; scope?: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number };
function tokenCredentials(t: TokenResponse, prev: Record<string, string> = {}): Record<string, string> {
  if (!t.access_token) throw new StoreApiError(`${P} não devolveu o acesso. Tente conectar de novo.`);
  const next: Record<string, string> = { ...prev, accessToken: t.access_token };
  if (t.scope) next.scope = t.scope;
  if (t.refresh_token) next.refreshToken = t.refresh_token;
  if (t.expires_in && t.expires_in > 0) next.expiresAt = String(Date.now() + t.expires_in * 1000);
  else delete next.expiresAt;
  return next;
}
function missingScopes(granted: string): string[] {
  const g = new Set(granted.split(",").map((s) => s.trim()));
  return SHOPIFY_SCOPES.filter((s) => !g.has(s) && !(s.startsWith("read_") && g.has(`write_${s.slice(5)}`)));
}

/** Uma renovação por conexão por vez (o refresh token muda a cada renovação). */
const refreshing = new Map<string, Promise<string>>();
/** https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/authorization-code-grant (expiring offline tokens / refresh) */
async function accessToken(c: StoreConn): Promise<string> {
  const cr = c.credentials;
  if (!cr.accessToken) throw new StoreApiError("A conexão com o Shopify está sem acesso. Conecte a loja de novo.", null, true);
  const exp = Number(cr.expiresAt ?? 0);
  if (!exp || !cr.refreshToken || exp - Date.now() > 5 * 60_000) return cr.accessToken;
  const running = refreshing.get(c.id);
  if (running) return running;
  const job = (async () => {
    const e = requireEnv();
    const { data } = await storeFetch<TokenResponse>(P, `https://${shopOf(c)}/admin/oauth/access_token`, {
      form: { client_id: e.key, client_secret: e.secret, grant_type: "refresh_token", refresh_token: cr.refreshToken },
    });
    const next = tokenCredentials(data, c.credentials);
    await c.persistCredentials(next);
    return next.accessToken;
  })().finally(() => refreshing.delete(c.id));
  refreshing.set(c.id, job);
  return job;
}

// ------------------------------------------------------------------ GraphQL

type GqlError = { message?: string; extensions?: { code?: string } };
type UserError = { field?: string[] | null; message: string };

/** https://shopify.dev/docs/api/admin-graphql (POST /admin/api/{versão}/graphql.json, cabeçalho X-Shopify-Access-Token) */
async function gqlRaw<T>(shop: string, token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const url = `https://${shop}/admin/api/${env().version}/graphql.json`;
  const { data } = await storeFetch<{ data?: T | null; errors?: GqlError[] }>(P, url, { headers: { "X-Shopify-Access-Token": token }, body: { query, variables } });
  const errs = data?.errors ?? [];
  if (errs.length) {
    const codes = errs.map((e) => e.extensions?.code);
    if (codes.includes("THROTTLED")) throw new StoreApiError(`${P} pediu para esperar (muitas chamadas). Tentaremos de novo.`, 429);
    if (codes.includes("ACCESS_DENIED")) throw new StoreApiError(`${P} negou acesso a parte dos dados. Confira as permissões do app Jett na loja.`, 403);
    throw new StoreApiError(`${P} não aceitou a consulta do Jett.`);
  }
  if (!data?.data) throw new StoreApiError(`${P} devolveu uma resposta inesperada.`);
  return data.data;
}
const gql = async <T>(c: StoreConn, query: string, variables: Record<string, unknown> = {}) => gqlRaw<T>(shopOf(c), await accessToken(c), query, variables);
function assertOk(errors: UserError[] | undefined, what: string) {
  if (errors?.length) throw new StoreApiError(`${P} não aceitou ${what}: ${errors.map((e) => e.message).join("; ").slice(0, 300)}`);
}

// ------------------------------------------------------------------ mapeamento

const PRODUCT_FIELDS = "id title status productType description hasOnlyDefaultVariant category { name }";
const VARIANT_FIELDS = "id title sku price inventoryQuantity inventoryItem { tracked unitCost { amount } }";
const CUSTOMER_FIELDS = "id displayName defaultEmailAddress { emailAddress marketingState } defaultPhoneNumber { phoneNumber }";
const PAGE_INFO = "pageInfo { hasNextPage endCursor }";
const money = (f: string) => `${f} { shopMoney { amount } }`;
const ORDER_FIELDS = `id legacyResourceId name createdAt cancelledAt displayFinancialStatus paymentGatewayNames email phone
  ${money("totalPriceSet")} ${money("totalDiscountsSet")} ${money("totalShippingPriceSet")}
  customer { ${CUSTOMER_FIELDS} }
  lineItems(first: 100) { nodes { name sku quantity product { id } variant { id } ${money("originalUnitPriceSet")} } }
  displayFulfillmentStatus fulfillments(first: 10) { status displayStatus trackingInfo(first: 1) { number company } }
  refunds(first: 20) { id ${money("totalRefundedSet")} refundLineItems(first: 50) { nodes { quantity restockType lineItem { sku product { id } variant { id } } } } }`;

type GProduct = { id: string; title: string; status: string; productType: string | null; description: string | null; hasOnlyDefaultVariant: boolean; category: { name: string } | null };
type GVariant = { id: string; title: string; sku: string | null; price: string; inventoryQuantity: number | null; inventoryItem: { tracked: boolean; unitCost?: { amount: string } | null } | null };
type GCustomer = { id: string; displayName: string | null; defaultEmailAddress: { emailAddress: string; marketingState: string } | null; defaultPhoneNumber: { phoneNumber: string } | null };
type GLine = { name: string; sku: string | null; quantity: number; product: { id: string } | null; variant: { id: string } | null; originalUnitPriceSet: Money };
type GOrder = {
  id: string; legacyResourceId: string; name: string; createdAt: string; cancelledAt: string | null; displayFinancialStatus: string | null;
  paymentGatewayNames: string[]; email: string | null; phone: string | null; totalPriceSet: Money; totalDiscountsSet: Money; totalShippingPriceSet: Money;
  customer: GCustomer | null; lineItems: { nodes: GLine[] };
  displayFulfillmentStatus?: string | null;
  fulfillments?: { status: string; displayStatus: string | null; trackingInfo: { number: string | null; company: string | null }[] }[];
  refunds?: { id: string; totalRefundedSet: Money; refundLineItems: { nodes: { quantity: number; restockType: string | null; lineItem: { sku: string | null; product: { id: string } | null; variant: { id: string } | null } | null }[] } }[];
};
type Conn<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
const nextOf = (c: Conn<unknown>) => (c.pageInfo.hasNextPage ? c.pageInfo.endCursor : null);

export function mapVariant(p: GProduct, v: GVariant): ExtProduct {
  const single = p.hasOnlyDefaultVariant;
  return {
    externalId: legacy(p.id),
    externalVariantId: legacy(v.id),
    sku: str(v.sku),
    name: single ? p.title : `${p.title} – ${v.title}`,
    baseName: single ? null : p.title,
    variant: single ? null : v.title,
    priceCents: toCents(v.price),
    // TODO confirmar com loja real: inventoryQuantity é o total vendável de todos os locais; o Jett grava no local principal.
    stock: v.inventoryItem?.tracked ? (v.inventoryQuantity ?? 0) : null,
    // https://shopify.dev/docs/api/admin-graphql/latest/objects/InventoryItem#field-unitCost (custo por item, quando a loja preenche)
    costCents: v.inventoryItem?.unitCost?.amount ? toCents(v.inventoryItem.unitCost.amount) : undefined,
    active: p.status === "ACTIVE",
    category: str(p.productType) ?? str(p.category?.name),
    description: stripHtml(p.description),
  };
}
function mapCustomer(c: GCustomer | null): ExtCustomer | null {
  if (!c) return null;
  const state = c.defaultEmailAddress?.marketingState;
  return { externalId: legacy(c.id), name: str(c.displayName) ?? str(c.defaultEmailAddress?.emailAddress) ?? "Cliente Shopify", email: str(c.defaultEmailAddress?.emailAddress), phone: str(c.defaultPhoneNumber?.phoneNumber), acceptsMarketing: state ? state === "SUBSCRIBED" : null };
}

/** https://shopify.dev/docs/api/admin-graphql/latest/enums/OrderDisplayFinancialStatus */
export function orderStatus(financial: string | null | undefined, cancelledAt: string | null | undefined): ExtOrder["status"] {
  const f = (financial ?? "").toUpperCase();
  if (cancelledAt || f === "REFUNDED" || f === "VOIDED") return "CANCELLED";
  // TODO confirmar com loja real: EXPIRED (autorização vencida/pagamento falhou) tratado como cancelado.
  if (f === "EXPIRED") return "CANCELLED";
  if (f === "PAID" || f === "PARTIALLY_REFUNDED") return "PAID";
  return "PENDING"; // PENDING, AUTHORIZED (ainda não capturado), PARTIALLY_PAID
}

/**
 * Envio: pedido todo enviado (FULFILLED) = ENVIADO; com a transportadora informando entrega = ENTREGUE.
 * https://shopify.dev/docs/api/admin-graphql/latest/enums/OrderDisplayFulfillmentStatus e /enums/FulfillmentDisplayStatus
 * TODO confirmar com loja real: entrega só aparece quando a transportadora manda eventos de rastreio para o Shopify.
 */
export function fulfillmentFrom(orderStatus: string | null | undefined, fs: { status: string; displayStatus: string | null; tracking: { number: string | null; company: string | null } | null }[]): ExtFulfillment | null {
  const ok = fs.filter((f) => f.status.toUpperCase() === "SUCCESS");
  if ((orderStatus ?? "").toUpperCase() !== "FULFILLED" || !ok.length) return null;
  const t = ok.find((f) => f.tracking?.number)?.tracking ?? null;
  const delivered = ok.every((f) => (f.displayStatus ?? "").toUpperCase() === "DELIVERED");
  return { status: delivered ? "ENTREGUE" : "ENVIADO", trackingCode: t?.number ?? null, carrier: t?.company ?? null };
}

/** Reembolsos com itens: separa as peças que voltaram ao estoque das que não voltaram (restock_type no_restock). */
export function refundsFrom(rs: { id: string; amountCents: number; lines: { quantity: number; restockType: string | null; productId: string | null; variantId: string | null; sku: string | null }[] }[]): ExtRefund[] {
  const out: ExtRefund[] = [];
  for (const r of rs) {
    const lines = r.lines.filter((l) => l.quantity > 0);
    const back = lines.filter((l) => (l.restockType ?? "").toUpperCase() !== "NO_RESTOCK");
    const kept = lines.filter((l) => (l.restockType ?? "").toUpperCase() === "NO_RESTOCK");
    const map = (ls: typeof lines) => ls.map((l) => ({ externalProductId: l.productId, externalVariantId: l.variantId, sku: l.sku, quantity: l.quantity }));
    if (back.length) out.push({ externalId: r.id, amountCents: r.amountCents, restock: true, lines: map(back) });
    if (kept.length) out.push({ externalId: `${r.id}:sem-estoque`, amountCents: back.length ? 0 : r.amountCents, restock: false, lines: map(kept) });
    if (!lines.length) out.push({ externalId: r.id, amountCents: r.amountCents, restock: false, lines: [] });
  }
  return out;
}

// campos sem dado ficam de fora do pedido (undefined), em vez de null/lista vazia
const optional = <T,>(v: T | null) => v ?? undefined;
const nonEmpty = <T,>(v: T[]) => (v.length ? v : undefined);

function mapOrder(o: GOrder): ExtOrder {
  return {
    externalId: String(o.legacyResourceId),
    number: o.name.replace(/^#/, ""),
    status: orderStatus(o.displayFinancialStatus, o.cancelledAt),
    createdAt: new Date(o.createdAt).toISOString(),
    customer: mapCustomer(o.customer),
    lines: o.lineItems.nodes.map((l): ExtLine => ({ externalProductId: l.product ? legacy(l.product.id) : null, externalVariantId: l.variant ? legacy(l.variant.id) : null, sku: str(l.sku), name: l.name, quantity: l.quantity, unitPriceCents: cents(l.originalUnitPriceSet) })),
    discountCents: cents(o.totalDiscountsSet),
    shippingCents: cents(o.totalShippingPriceSet),
    totalCents: cents(o.totalPriceSet),
    payment: paymentFrom(o.paymentGatewayNames),
    fulfillment: optional(fulfillmentFrom(o.displayFulfillmentStatus, (o.fulfillments ?? []).map((f) => ({ status: f.status, displayStatus: f.displayStatus, tracking: f.trackingInfo[0] ?? null })))),
    refunds: nonEmpty(refundsFrom(
      (o.refunds ?? []).map((r) => ({
        id: legacy(r.id),
        amountCents: cents(r.totalRefundedSet),
        lines: r.refundLineItems.nodes.map((n) => ({ quantity: n.quantity, restockType: n.restockType, productId: n.lineItem?.product ? legacy(n.lineItem.product.id) : null, variantId: n.lineItem?.variant ? legacy(n.lineItem.variant.id) : null, sku: str(n.lineItem?.sku) })),
      })),
    )),
  };
}

/** Pedido no formato dos webhooks (JSON estilo REST). https://shopify.dev/docs/api/webhooks?reference=orders/create */
export function mapWebhookOrder(raw: unknown): ExtOrder | null {
  const o = obj(raw);
  const id = str(o.id);
  if (!id) return null;
  const setAmount = (k: string, fallback: string) => toCents(obj(obj(o[k]).shop_money).amount ?? o[fallback]);
  const cu = obj(o.customer);
  const cuId = str(cu.id);
  const consent = str(obj(cu.email_marketing_consent).state);
  const email = str(cu.email) ?? str(o.email) ?? str(o.contact_email);
  const name = [str(cu.first_name), str(cu.last_name)].filter(Boolean).join(" ") || str(obj(o.billing_address).name) || email || "Cliente Shopify";
  return {
    externalId: id,
    number: str(o.order_number) ?? (str(o.name) ?? id).replace(/^#/, ""),
    status: orderStatus(str(o.financial_status), str(o.cancelled_at)),
    createdAt: new Date(str(o.created_at) ?? Date.now()).toISOString(),
    customer: cuId ? { externalId: cuId, name, email, phone: str(cu.phone) ?? str(o.phone), acceptsMarketing: consent ? consent === "subscribed" : null } : null,
    lines: arr(o.line_items).map((x): ExtLine => {
      const l = obj(x);
      return { externalProductId: str(l.product_id), externalVariantId: str(l.variant_id), sku: str(l.sku), name: str(l.name) ?? str(l.title) ?? "Item", quantity: Number(l.quantity) || 0, unitPriceCents: toCents(obj(obj(l.price_set).shop_money).amount ?? l.price) };
    }),
    discountCents: setAmount("total_discounts_set", "total_discounts"),
    shippingCents: o.total_shipping_price_set
      ? toCents(obj(obj(o.total_shipping_price_set).shop_money).amount)
      : arr(o.shipping_lines).reduce<number>((a, x) => a + toCents(obj(x).price), 0),
    totalCents: setAmount("total_price_set", "total_price"),
    payment: paymentFrom(arr(o.payment_gateway_names).map((g) => str(g))),
    // página do pedido para o cliente (pagamento pendente). TODO confirmar com loja real
    paymentUrl: str(o.order_status_url) ?? undefined,
    // https://shopify.dev/docs/api/admin-rest/latest/resources/fulfillment (shipment_status "delivered")
    fulfillment: optional(fulfillmentFrom(
      str(o.fulfillment_status) === "fulfilled" ? "FULFILLED" : str(o.fulfillment_status),
      arr(o.fulfillments).map((x) => {
        const f = obj(x);
        return { status: str(f.status) ?? "", displayStatus: str(f.shipment_status) === "delivered" ? "DELIVERED" : null, tracking: str(f.tracking_number) ? { number: str(f.tracking_number), company: str(f.tracking_company) } : null };
      }),
    )),
    // https://shopify.dev/docs/api/admin-rest/latest/resources/refund
    refunds: nonEmpty(refundsFrom(
      arr(o.refunds).map((x) => {
        const r = obj(x);
        return {
          id: str(r.id) ?? "",
          amountCents: arr(r.transactions).reduce<number>((a, t) => a + (str(obj(t).kind) === "refund" ? toCents(obj(t).amount) : 0), 0),
          lines: arr(r.refund_line_items).map((y) => {
            const l = obj(y);
            const li = obj(l.line_item);
            return { quantity: Number(l.quantity) || 0, restockType: str(l.restock_type), productId: str(li.product_id), variantId: str(li.variant_id), sku: str(li.sku) };
          }),
        };
      }).filter((r) => r.id),
    )),
  };
}

// ------------------------------------------------------------------ auxiliares de escrita

/** Local principal (a query `location` sem id devolve o local principal). https://shopify.dev/docs/api/admin-graphql/latest/objects/Location */
async function locationId(c: StoreConn): Promise<string> {
  if (c.credentials.locationId) return c.credentials.locationId;
  const d = await gql<{ location: { id: string } | null }>(c, "{ location { id } }");
  if (!d.location) throw new StoreApiError(`${P} não informou o local de estoque da loja.`);
  await c.persistCredentials({ ...c.credentials, locationId: d.location.id });
  return d.location.id;
}
async function variantGid(c: StoreConn, productId: string, variantId: string | null): Promise<string> {
  if (variantId) return gid("ProductVariant", variantId);
  const d = await gql<{ product: { variants: { nodes: { id: string }[] } } | null }>(c, "query($id: ID!) { product(id: $id) { variants(first: 1) { nodes { id } } } }", { id: gid("Product", productId) });
  const v = d.product?.variants.nodes[0];
  if (!v) throw new StoreApiError(`${P} não encontrou o produto.`, 404);
  return v.id;
}

type GCartLine = { title: string; variantTitle: string | null; sku: string | null; quantity: number; product: { id: string } | null; variant: { id: string } | null; originalUnitPriceSet: Money };
type GCart = { id: string; abandonedCheckoutUrl: string | null; updatedAt: string; completedAt: string | null; customer: GCustomer | null; totalPriceSet: Money; lineItems: { nodes: GCartLine[] } };

async function fetchCarts(c: StoreConn, since: Date): Promise<ExtCart[]> {
  const out: ExtCart[] = [];
  let after: string | null = null;
  for (let i = 0; i < 10; i++) {
    const d: { abandonedCheckouts: Conn<GCart> } = await gql(c, `query($after: String, $q: String) { abandonedCheckouts(first: 50, after: $after, query: $q) {
      nodes { id abandonedCheckoutUrl updatedAt completedAt customer { ${CUSTOMER_FIELDS} } ${money("totalPriceSet")}
        lineItems(first: 50) { nodes { title variantTitle sku quantity product { id } variant { id } ${money("originalUnitPriceSet")} } } } ${PAGE_INFO} } }`, { after, q: `status:open updated_at:>='${since.toISOString()}'` });
    for (const k of d.abandonedCheckouts.nodes) {
      if (k.completedAt) continue;
      out.push({
        externalId: legacy(k.id),
        customer: mapCustomer(k.customer),
        lines: k.lineItems.nodes.map((l) => ({ externalProductId: l.product ? legacy(l.product.id) : null, externalVariantId: l.variant ? legacy(l.variant.id) : null, sku: str(l.sku), name: l.variantTitle ? `${l.title} – ${l.variantTitle}` : l.title, quantity: l.quantity, unitPriceCents: cents(l.originalUnitPriceSet) })),
        totalCents: cents(k.totalPriceSet),
        recoveryUrl: str(k.abandonedCheckoutUrl),
        updatedAt: new Date(k.updatedAt).toISOString(),
      });
    }
    after = nextOf(d.abandonedCheckouts);
    if (!after) break;
  }
  return out;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ------------------------------------------------------------------ adaptador

export const shopifyAdapter: StoreAdapter = {
  platform: "SHOPIFY",
  name: "Shopify",
  auth: "OAUTH",
  fields: [{ key: "storeUrl", label: "Endereço da loja no Shopify", placeholder: "sualoja.myshopify.com" }],
  available() {
    const e = env();
    return e.key && e.secret ? { ok: true } : { ok: false, reason: "O Jett ainda não foi registrado como aplicativo no Shopify." };
  },

  /** https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/authorization-code-grant (passo 1) */
  authorizeUrl({ state, redirectUri, fields }) {
    const e = requireEnv();
    const shop = normalizeShop(fields.storeUrl ?? "");
    if (!shop) throw new StoreApiError("Digite o endereço que termina em .myshopify.com (aparece no painel do Shopify em Configurações > Domínios).");
    // sem grant_options[]=per-user → token offline (vale mesmo sem a pessoa logada)
    const q = new URLSearchParams({ client_id: e.key, scope: SHOPIFY_SCOPES.join(","), redirect_uri: redirectUri, state });
    return `https://${shop}/admin/oauth/authorize?${q.toString()}`;
  },

  /** https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/authorization-code-grant (passos 2–4) */
  async exchangeCode({ query }): Promise<ConnectResult> {
    const e = requireEnv();
    if (!verifyOAuthQuery(query, e.secret)) throw new StoreApiError("Não conseguimos confirmar que o retorno veio do Shopify. Tente conectar de novo.");
    const shop = (query.get("shop") ?? "").toLowerCase();
    if (!SHOP_RE.test(shop)) throw new StoreApiError("O Shopify devolveu um endereço de loja inválido. Tente conectar de novo.");
    const code = query.get("code");
    if (!code) throw new StoreApiError("O Shopify não enviou a autorização. Tente conectar de novo.");
    const { data } = await storeFetch<TokenResponse>(P, `https://${shop}/admin/oauth/access_token`, { form: { client_id: e.key, client_secret: e.secret, code, expiring: "1" } });
    const credentials = tokenCredentials(data);
    if (data.scope && missingScopes(data.scope).length) throw new StoreApiError("A autorização no Shopify veio sem todas as permissões que o Jett precisa. Tente conectar de novo e aceite todas.");
    const d = await gqlRaw<{ shop: { name: string }; location: { id: string } | null }>(shop, credentials.accessToken, "{ shop { name } location { id } }");
    if (d.location) credentials.locationId = d.location.id;
    return { credentials, externalStoreId: shop, storeUrl: shop, storeName: str(d.shop.name) };
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/mutations/webhookSubscriptionCreate + objects/WebhookSubscription */
  async registerWebhooks(c) {
    const d = await gql<{ webhookSubscriptions: { nodes: { topic: string; uri: string }[] } }>(c, "query($uri: String) { webhookSubscriptions(first: 100, uri: $uri) { nodes { topic uri } } }", { uri: c.webhookUrl });
    const have = new Set(d.webhookSubscriptions.nodes.filter((n) => n.uri === c.webhookUrl).map((n) => n.topic));
    for (const topic of TOPICS) {
      if (have.has(topic)) continue;
      const r = await gql<{ webhookSubscriptionCreate: { userErrors: UserError[] } }>(c, `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { webhookSubscription { id } userErrors { field message } } }`, { topic, sub: { uri: c.webhookUrl } });
      assertOk(r.webhookSubscriptionCreate.userErrors, "o aviso automático (webhook)");
    }
  },

  /** Remove os webhooks desta conexão (melhor esforço). https://shopify.dev/docs/api/admin-graphql/latest/mutations/webhookSubscriptionDelete */
  async disconnect(c) {
    try {
      const d = await gql<{ webhookSubscriptions: { nodes: { id: string; uri: string }[] } }>(c, "query($uri: String) { webhookSubscriptions(first: 100, uri: $uri) { nodes { id uri } } }", { uri: c.webhookUrl });
      for (const n of d.webhookSubscriptions.nodes.filter((x) => x.uri === c.webhookUrl)) {
        await gql(c, "mutation($id: ID!) { webhookSubscriptionDelete(id: $id) { deletedWebhookSubscriptionId userErrors { message } } }", { id: n.id });
      }
    } catch {
      // app já desinstalado / token revogado: nada a fazer
    }
  },

  /** Cada variação é um item. https://shopify.dev/docs/api/admin-graphql/latest/queries/productVariants */
  async listProducts(c, cursor): Promise<Page<ExtProduct>> {
    const d = await gql<{ productVariants: Conn<GVariant & { product: GProduct }> }>(c, `query($after: String) { productVariants(first: 100, after: $after) { nodes { ${VARIANT_FIELDS} product { ${PRODUCT_FIELDS} } } ${PAGE_INFO} } }`, { after: cursor });
    return { items: d.productVariants.nodes.map((v) => mapVariant(v.product, v)), next: nextOf(d.productVariants) };
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/queries/product */
  async getProduct(c, externalId) {
    const out: ExtProduct[] = [];
    let after: string | null = null;
    for (let i = 0; i < 25; i++) {
      const d: { product: (GProduct & { variants: Conn<GVariant> }) | null } = await gql(c, `query($id: ID!, $after: String) { product(id: $id) { ${PRODUCT_FIELDS} variants(first: 100, after: $after) { nodes { ${VARIANT_FIELDS} } ${PAGE_INFO} } } }`, { id: gid("Product", externalId), after });
      if (!d.product) return out;
      const p = d.product;
      out.push(...p.variants.nodes.map((v) => mapVariant(p, v)));
      after = nextOf(p.variants);
      if (!after) break;
    }
    return out;
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/queries/customers (e-mail/telefone exigem acesso a dados protegidos de clientes) */
  async listCustomers(c, cursor) {
    const d = await gql<{ customers: Conn<GCustomer> }>(c, `query($after: String) { customers(first: 100, after: $after) { nodes { ${CUSTOMER_FIELDS} } ${PAGE_INFO} } }`, { after: cursor });
    return { items: d.customers.nodes.map((x) => mapCustomer(x)).filter((x): x is ExtCustomer => x !== null), next: nextOf(d.customers) };
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/queries/orders (sem read_all_orders, só os últimos 60 dias) */
  async listOrders(c, since, cursor) {
    const d = await gql<{ orders: Conn<GOrder> }>(c, `query($after: String, $q: String) { orders(first: 25, after: $after, sortKey: UPDATED_AT, query: $q) { nodes { ${ORDER_FIELDS} } ${PAGE_INFO} } }`, { after: cursor, q: `updated_at:>='${since.toISOString()}'` });
    return { items: d.orders.nodes.map(mapOrder), next: nextOf(d.orders) };
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/queries/order */
  async getOrder(c, externalId) {
    const d = await gql<{ order: GOrder | null }>(c, `query($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`, { id: gid("Order", externalId) });
    return d.order ? mapOrder(d.order) : null;
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/queries/abandonedCheckouts */
  listAbandonedCarts: fetchCarts,

  /**
   * Grava o saldo "available" no local principal.
   * https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventorySetQuantities (2026-04+: changeFromQuantity e @idempotent obrigatórios)
   */
  async setStock(c, p) {
    const variantId = await variantGid(c, p.externalId, p.externalVariantId);
    const loc = await locationId(c);
    const d = await gql<{ productVariant: { inventoryItem: { id: string; tracked: boolean } } | null }>(c, "query($id: ID!) { productVariant(id: $id) { inventoryItem { id tracked } } }", { id: variantId });
    const item = d.productVariant?.inventoryItem;
    if (!item) throw new StoreApiError(`${P} não encontrou a variação do produto.`, 404);
    if (!item.tracked) {
      // https://shopify.dev/docs/api/admin-graphql/latest/mutations/inventoryItemUpdate — o Jett passa a controlar o saldo
      const u = await gql<{ inventoryItemUpdate: { userErrors: UserError[] } }>(c, "mutation($id: ID!, $input: InventoryItemInput!) { inventoryItemUpdate(id: $id, input: $input) { userErrors { field message } } }", { id: item.id, input: { tracked: true } });
      assertOk(u.inventoryItemUpdate.userErrors, "o controle de estoque");
    }
    const quantity = Math.max(0, Math.trunc(p.quantity));
    const r = await gql<{ inventorySetQuantities: { userErrors: UserError[] } }>(c, `mutation($input: InventorySetQuantitiesInput!, $key: String!) {
      inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { code field message } } }`, {
      // changeFromQuantity: null = sem conferência do saldo anterior (o Jett é a fonte do saldo)
      input: { name: "available", reason: "correction", referenceDocumentUri: `jett://estoque/${c.id}`, quantities: [{ inventoryItemId: item.id, locationId: loc, quantity, changeFromQuantity: null }] },
      key: randomUUID(),
    });
    // TODO confirmar com loja real: item não estocado no local principal devolve erro; ativar com inventoryActivate se acontecer.
    assertOk(r.inventorySetQuantities.userErrors, "o novo saldo");
  },

  /** https://shopify.dev/docs/api/admin-graphql/latest/mutations/productVariantsBulkUpdate */
  async setPrice(c, p) {
    const variantId = await variantGid(c, p.externalId, p.externalVariantId);
    const r = await gql<{ productVariantsBulkUpdate: { userErrors: UserError[] } }>(c, "mutation($pid: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $pid, variants: $v) { userErrors { field message } } }", { pid: gid("Product", p.externalId), v: [{ id: variantId, price: fromCents(p.priceCents) }] });
    assertOk(r.productVariantsBulkUpdate.userErrors, "o novo preço");
  },

  /**
   * Marca como enviado tudo que ainda está aberto (sem rastreio). "CONCLUIDO" não tem equivalente no Shopify além de
   * atender o que faltar — então os dois atendem as ordens abertas; só "ENVIADO" avisa o cliente.
   * https://shopify.dev/docs/api/admin-graphql/latest/mutations/fulfillmentCreate + objects/FulfillmentOrder
   */
  async setFulfillment(c, p) {
    type FO = { id: string; status: string; supportedActions: { action: string }[] };
    const d = await gql<{ order: { fulfillmentOrders: { nodes: FO[] } } | null }>(c, "query($id: ID!) { order(id: $id) { fulfillmentOrders(first: 20) { nodes { id status supportedActions { action } } } } }", { id: gid("Order", p.externalOrderId) });
    if (!d.order) throw new StoreApiError(`${P} não encontrou o pedido.`, 404);
    const open = d.order.fulfillmentOrders.nodes.filter((f) => (f.status === "OPEN" || f.status === "IN_PROGRESS") && f.supportedActions.some((a) => a.action === "CREATE_FULFILLMENT"));
    for (const f of open) {
      const r = await gql<{ fulfillmentCreate: { userErrors: UserError[] } }>(c, "mutation($f: FulfillmentInput!, $m: String) { fulfillmentCreate(fulfillment: $f, message: $m) { fulfillment { id } userErrors { field message } } }", {
        f: { lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: f.id }], notifyCustomer: p.status === "ENVIADO" },
        m: p.note ?? null,
      });
      assertOk(r.fulfillmentCreate.userErrors, "o envio do pedido");
    }
  },

  /** Cria como rascunho (DRAFT). https://shopify.dev/docs/api/admin-graphql/latest/mutations/productCreate */
  async createProduct(c, p) {
    const desc = p.description.trim() ? `<p>${escapeHtml(p.description.trim())}</p>` : "";
    const r = await gql<{ productCreate: { product: { id: string; variants: { nodes: { id: string }[] } } | null; userErrors: UserError[] } }>(c, `mutation($p: ProductCreateInput!) {
      productCreate(product: $p) { product { id variants(first: 1) { nodes { id } } } userErrors { field message } } }`, { p: { title: p.name, descriptionHtml: desc, status: "DRAFT" } });
    assertOk(r.productCreate.userErrors, "o novo produto");
    const prod = r.productCreate.product;
    const variant = prod?.variants.nodes[0];
    if (!prod || !variant) throw new StoreApiError(`${P} não devolveu o produto criado.`);
    const u = await gql<{ productVariantsBulkUpdate: { userErrors: UserError[] } }>(c, "mutation($pid: ID!, $v: [ProductVariantsBulkInput!]!) { productVariantsBulkUpdate(productId: $pid, variants: $v) { userErrors { field message } } }", {
      pid: prod.id,
      v: [{ id: variant.id, price: fromCents(p.priceCents), inventoryItem: { sku: p.sku, tracked: p.stock !== null } }],
    });
    assertOk(u.productVariantsBulkUpdate.userErrors, "o preço/SKU do novo produto");
    const ids = { externalId: legacy(prod.id), externalVariantId: legacy(variant.id) };
    if (p.stock !== null) await shopifyAdapter.setStock(c, { ...ids, quantity: p.stock });
    return ids;
  },

  /** https://shopify.dev/docs/apps/build/webhooks/subscribe/https (X-Shopify-Hmac-Sha256 = base64 HMAC-SHA256 do corpo cru com o segredo do app) */
  verifyWebhook(c, req: IncomingRequest) {
    const secret = env().secret;
    const sig = req.headers.get("x-shopify-hmac-sha256");
    if (!secret || !sig) return false;
    const shop = req.headers.get("x-shopify-shop-domain");
    if (shop && c.externalStoreId && shop.toLowerCase() !== c.externalStoreId.toLowerCase()) return false;
    return safeEqual(hmacBase64(secret, req.rawBody), sig.trim());
  },

  /** Tópicos: https://shopify.dev/docs/api/admin-graphql/latest/enums/WebhookSubscriptionTopic (payload em JSON estilo REST) */
  async parseWebhook(_c, req): Promise<StoreEvent[]> {
    const topic = (req.headers.get("x-shopify-topic") ?? "").toLowerCase();
    let body: unknown;
    try {
      body = JSON.parse(req.rawBody);
    } catch {
      return [{ kind: "PING" }];
    }
    const b = obj(body);
    if (topic === "app/uninstalled") return [{ kind: "UNINSTALLED" }];
    if (topic.startsWith("orders/")) {
      const order = mapWebhookOrder(b);
      return order ? [{ kind: "ORDER", order }] : [{ kind: "PING" }];
    }
    if (topic.startsWith("products/")) {
      const id = str(b.id);
      return id ? [{ kind: "PRODUCT", externalId: id }] : [{ kind: "PING" }];
    }
    if (topic === "customers/create" || topic === "customers/update") {
      const id = str(b.id);
      if (!id) return [{ kind: "PING" }];
      const consent = str(obj(b.email_marketing_consent).state);
      const email = str(b.email);
      const name = [str(b.first_name), str(b.last_name)].filter(Boolean).join(" ") || email || "Cliente Shopify";
      return [{ kind: "CUSTOMER", customer: { externalId: id, name, email, phone: str(b.phone), acceptsMarketing: consent ? consent === "subscribed" : null } }];
    }
    // customers/data_request, customers/redact, shop/redact (obrigatórios do Shopify) e demais: só confirmar o recebimento
    return [{ kind: "PING" }];
  },
};
