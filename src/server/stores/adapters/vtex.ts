/**
 * VTEX — APIs REST com app key + app token (cabeçalhos X-VTEX-API-AppKey / X-VTEX-API-AppToken).
 * Autenticação: https://developers.vtex.com/docs/guides/api-authentication-using-api-keys
 * Host da conta: https://{conta}.vtexcommercestable.com.br (Pricing fica em https://api.vtex.com/{conta}).
 *
 * Mapeamento: cada SKU da VTEX é um ExtProduct (externalId = productId, externalVariantId = skuId,
 * sku = RefId ou, sem RefId, o id do SKU). Os valores do OMS (pedidos) já vêm em CENTAVOS inteiros;
 * os do Pricing vêm em reais decimais.
 *
 * Não implementados (de propósito):
 * - `setFulfillment`: na VTEX o pedido só passa a "faturado"/"enviado" com a nota fiscal
 *   (POST /api/oms/pvt/orders/{orderId}/invoice exige invoiceNumber, invoiceValue e issuanceDate de uma NF real;
 *   o rastreio também fica pendurado na nota). Não há chamada segura para "enviado" sem NF.
 *   https://developers.vtex.com/docs/api-reference/orders-api#post-/api/oms/pvt/orders/-orderId-/invoice
 * - `createProduct`: o Catálogo exige categoria e marca já cadastradas; não dá para publicar só com SKU/nome/preço.
 * - `installChat` e `listAbandonedCarts`: não há API REST simples para inserir script no tema nem para carrinhos.
 */
import type { ConnectResult, ExtCustomer, ExtFulfillment, ExtOrder, ExtPayment, ExtProduct, IncomingRequest, Page, StoreAdapter, StoreConn, StoreEvent } from "../types";
import { StoreApiError, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";

const P = "VTEX";
const HOST = "vtexcommercestable.com.br";
const TOKEN_HEADER = "X-Jett-Token";
const PRODUCTS_PER_PAGE = 10; // cada produto vira ~3 chamadas por SKU (contexto, preço, estoque)
const ORDERS_PER_PAGE = 20; // a listagem traz só o resumo; cada pedido é lido inteiro
const OMS_MAX_PAGES = 30; // limite documentado da listagem de pedidos
const MAIN_TRADE_POLICY = "1";

/** Status do fluxo de pedidos. https://help.vtex.com/en/tutorial/order-flow-and-status--tutorials_196 */
const PAID = new Set([
  "payment-approved",
  "window-to-cancel", // TODO confirmar com loja real: janela de cancelamento ocorre depois do pagamento aprovado
  "authorize-fulfillment",
  "waiting-ffmt-authorization",
  "ready-for-handling",
  "start-handling",
  "handling",
  "invoice",
  "invoiced",
  "invoice-after-cancellation-deny",
]);
// TODO confirmar com loja real: "cancel"/"request-cancel"/"cancellation-requested" ainda podem ser negados; ficam PENDING até "canceled".
const CANCELLED = new Set(["canceled"]);
/** Status que disparam o hook (FromWorkflow). */
const HOOK_STATUSES = ["payment-pending", "payment-approved", "ready-for-handling", "handling", "invoiced", "canceled"];

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const int = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
};
/** Datas da VTEX podem ter 6–7 casas decimais ("…39.2550122Z"); corta em milissegundos antes de ler. */
const iso = (v: unknown) => {
  const d = new Date((str(v) ?? "").replace(/(\.\d{3})\d+/, "$1"));
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

type Creds = { account: string; appKey: string; appToken: string; warehouseId: string | null };

function creds(c: StoreConn): Creds {
  const account = str(c.credentials.account) ?? str(c.externalStoreId);
  const appKey = str(c.credentials.appKey);
  const appToken = str(c.credentials.appToken);
  if (!account || !appKey || !appToken) throw new StoreApiError("A conexão com a VTEX está sem as chaves. Conecte a loja de novo.", null, true);
  return { account, appKey, appToken, warehouseId: str(c.credentials.warehouseId) };
}

/** Chamada autenticada. `path` relativo vai para o host da conta; URL absoluta é usada como está. */
function vtex<T = unknown>(cr: Creds, path: string, init: { method?: string; body?: unknown } = {}) {
  const url = path.startsWith("https://") ? path : `https://${cr.account}.${HOST}${path}`;
  return storeFetch<T>(P, url, { ...init, headers: { "X-VTEX-API-AppKey": cr.appKey, "X-VTEX-API-AppToken": cr.appToken } });
}

const is404 = (e: unknown) => e instanceof StoreApiError && e.status === 404;

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------------------------------------------------------------- catálogo, preço e estoque

/** https://developers.vtex.com/docs/api-reference/pricing-api#get-/pricing/prices/-itemId- */
async function readPrice(cr: Creds, skuId: string): Promise<Json | null> {
  try {
    return obj((await vtex(cr, `https://api.vtex.com/${cr.account}/pricing/prices/${encodeURIComponent(skuId)}`)).data);
  } catch (e) {
    if (is404(e)) return null; // SKU ainda sem preço
    throw e;
  }
}

/** Preço fixo permanente da política comercial principal (sobrepõe o basePrice na vitrine). */
const mainFixedPrice = (fp: unknown) => {
  const f = obj(fp);
  return String(f.tradePolicyId) === MAIN_TRADE_POLICY && int(f.minQuantity ?? 1) <= 1 && !f.dateRange;
};

function priceCentsOf(p: Json | null): number {
  if (!p) return 0;
  // TODO confirmar com loja real: lojas com tabela de preço/promoção calculada podem exibir outro valor (rota /computed).
  const fixed = arr(p.fixedPrices).find(mainFixedPrice);
  return toCents(fixed ? obj(fixed).value : p.basePrice);
}

/** https://developers.vtex.com/docs/api-reference/logistics-api#get-/api/logistics/pvt/inventory/skus/-skuId- */
async function readBalance(cr: Creds, skuId: string): Promise<Json | null> {
  let data: unknown;
  try {
    data = (await vtex(cr, `/api/logistics/pvt/inventory/skus/${encodeURIComponent(skuId)}`)).data;
  } catch (e) {
    if (is404(e)) return null;
    throw e;
  }
  const balance = arr(obj(data).balance).map(obj);
  return (cr.warehouseId ? balance.find((b) => String(b.warehouseId) === cr.warehouseId) : balance[0]) ?? null;
}

/**
 * Saldo vendável = totalQuantity − reservedQuantity. Na VTEX o pedido só RESERVA a peça; o total baixa no faturamento.
 * Usar o total fazia o Jett ler a venda (já baixada aqui) como "peça que voltou na loja" até a nota sair.
 * (reservas: help.vtex.com, "Como funciona a reserva").
 * TODO confirmar com loja real: reservas de pedidos ainda sem pagamento também saem do vendável.
 */
function stockOf(b: Json | null): number | null {
  if (!b) return 0;
  if (b.hasUnlimitedQuantity === true) return null; // a loja não controla estoque deste SKU
  return Math.max(0, int(b.totalQuantity) - int(b.reservedQuantity));
}

/** https://developers.vtex.com/docs/api-reference/catalog-api#get-/api/catalog_system/pvt/sku/stockkeepingunitbyid/-skuId- */
async function skuToExt(cr: Creds, skuId: string, siblings: number): Promise<ExtProduct | null> {
  let ctx: Json;
  try {
    ctx = obj((await vtex(cr, `/api/catalog_system/pvt/sku/stockkeepingunitbyid/${encodeURIComponent(skuId)}`)).data);
  } catch (e) {
    if (is404(e)) return null; // SKU removido entre a listagem e a leitura
    throw e;
  }
  const [price, balance] = await Promise.all([readPrice(cr, skuId), readBalance(cr, skuId)]);
  const productName = str(ctx.ProductName);
  const skuName = str(ctx.SkuName);
  const hasVariant = !!skuName && (siblings > 1 || skuName !== productName);
  const catIds = (str(ctx.ProductCategoryIds) ?? "").split("/").filter(Boolean);
  const cats = obj(ctx.ProductCategories);
  return {
    externalId: str(ctx.ProductId) ?? skuId,
    externalVariantId: str(ctx.Id) ?? skuId,
    sku: str(obj(ctx.AlternateIds).RefId) ?? str(ctx.Id) ?? skuId,
    name: hasVariant && productName ? `${productName} – ${skuName}` : (productName ?? str(ctx.NameComplete) ?? skuName ?? `SKU ${skuId}`),
    baseName: hasVariant ? productName : null,
    variant: hasVariant ? skuName : null,
    priceCents: priceCentsOf(price),
    stock: stockOf(balance),
    active: ctx.IsActive === true && ctx.IsProductActive !== false,
    category: str(cats[catIds[catIds.length - 1] ?? ""]) ?? str(Object.values(cats)[0]),
    description: stripHtml(str(ctx.ProductDescription)),
    // https://developers.vtex.com/docs/api-reference/pricing-api#get-/pricing/prices/-itemId- (costPrice em reais)
    costCents: price && toCents(price.costPrice) > 0 ? toCents(price.costPrice) : undefined,
  };
}

/** https://developers.vtex.com/docs/api-reference/catalog-api#get-/api/catalog_system/pvt/sku/stockkeepingunitByProductId/-productId- */
async function skuIdsOfProduct(cr: Creds, productId: string): Promise<string[]> {
  const { data } = await vtex(cr, `/api/catalog_system/pvt/sku/stockkeepingunitByProductId/${encodeURIComponent(productId)}`);
  return arr(data).map((s) => str(obj(s).Id)).filter((s): s is string => !!s);
}

/** https://developers.vtex.com/docs/api-reference/logistics-api#get-/api/logistics/pvt/configuration/warehouses */
async function firstActiveWarehouse(cr: Creds): Promise<string | null> {
  const { data } = await vtex(cr, "/api/logistics/pvt/configuration/warehouses");
  const list = arr(data).map(obj);
  // TODO confirmar com loja real: com vários estoques ativos, o Jett usa o primeiro (pode ser preciso escolher).
  return str((list.find((w) => w.isActive !== false) ?? {}).id);
}

// ---------------------------------------------------------------- pedidos e clientes

function paymentOf(o: Json): ExtPayment | null {
  const pay = arr(obj(o.paymentData).transactions).flatMap((t) => arr(obj(t).payments)).map(obj)[0];
  if (!pay) return null;
  const group = (str(pay.group) ?? "").toLowerCase();
  const name = (str(pay.paymentSystemName) ?? "").toLowerCase();
  if (group === "instantpayment" || group === "pix" || name.includes("pix")) return "PIX"; // TODO confirmar com loja real: nome do grupo do Pix
  if (group === "creditcard") return "CARTAO_CREDITO";
  if (group === "debitcard") return "CARTAO_DEBITO";
  if (group === "bankinvoice" || name.includes("boleto")) return "BOLETO";
  return "OUTRO";
}

function customerOfOrder(o: Json): ExtCustomer | null {
  const p = obj(o.clientProfileData);
  const id = str(p.userProfileId) ?? str(p.id) ?? str(p.email);
  if (!id) return null;
  const email = str(p.email);
  return {
    externalId: id,
    name: [str(p.firstName), str(p.lastName)].filter(Boolean).join(" ") || str(p.corporateName) || "Cliente VTEX",
    // O OMS mascara o e-mail como "<hash>@ct.vtex.com.br" (retransmissor da VTEX); não serve como e-mail do cliente.
    email: email && !email.toLowerCase().endsWith("@ct.vtex.com.br") ? email.toLowerCase() : null,
    phone: str(p.phone),
    acceptsMarketing: null,
  };
}

/**
 * "invoiced" = faturado e despachado; entregue quando todos os pacotes têm courierStatus.finished.
 * https://developers.vtex.com/docs/guides/orders-overview e packageAttachment no GET do pedido.
 * TODO confirmar com loja real: courierStatus só é preenchido quando a transportadora integra o rastreio.
 */
export function fulfillmentOf(o: Json): ExtFulfillment | null {
  if (str(o.status) !== "invoiced") return null;
  const packages = arr(obj(o.packageAttachment).packages).map(obj);
  const tracked = packages.find((p) => str(p.trackingNumber));
  const delivered = packages.length > 0 && packages.every((p) => obj(p.courierStatus).finished === true);
  return { status: delivered ? "ENTREGUE" : "ENVIADO", trackingCode: tracked ? str(tracked.trackingNumber) : null, carrier: tracked ? str(tracked.courier) : null };
}

/** Pedido do OMS → ExtOrder. Valores do OMS já estão em centavos (não converter de novo). */
/** Link do boleto (payments[].url) para o lembrete de pagamento. TODO confirmar com loja real: Pix não traz url aqui. */
function paymentUrlOf(o: Json): string | null {
  const pays = arr(obj(o.paymentData).transactions).flatMap((t) => arr(obj(t).payments)).map(obj);
  return pays.map((p) => str(p.url)).find((u): u is string => !!u && /^https:\/\//.test(u)) ?? null;
}

function mapOrder(o: Json): ExtOrder {
  const totals = arr(o.totals).map(obj);
  const total = (id: string) => int(totals.find((t) => t.id === id)?.value);
  const status = str(o.status) ?? "";
  const id = str(o.orderId) ?? "";
  return {
    externalId: id,
    number: id, // o número que o cliente vê na VTEX é o orderId (ex.: "1172452900788-01")
    status: CANCELLED.has(status) ? "CANCELLED" : PAID.has(status) ? "PAID" : "PENDING",
    createdAt: iso(o.creationDate),
    customer: customerOfOrder(o),
    lines: arr(o.items).map(obj).map((i) => ({
      externalProductId: str(i.productId),
      externalVariantId: str(i.id),
      sku: str(i.refId) ?? str(i.id),
      name: str(i.name) ?? "Item",
      quantity: int(i.quantity),
      unitPriceCents: int(i.price), // antes das promoções (que aparecem em totals "Discounts")
    })),
    discountCents: Math.abs(total("Discounts")),
    shippingCents: total("Shipping"),
    totalCents: int(o.value),
    payment: paymentOf(o),
    paymentUrl: paymentUrlOf(o) ?? undefined,
    fulfillment: fulfillmentOf(o) ?? undefined,
  };
}

type OrdersCursor = { f: string; p: number };

/** https://developers.vtex.com/docs/api-reference/orders-api#get-/api/oms/pvt/orders/-orderId- */
async function getOrder(cr: Creds, externalId: string): Promise<ExtOrder | null> {
  if (!externalId) return null;
  try {
    const o = obj((await vtex(cr, `/api/oms/pvt/orders/${encodeURIComponent(externalId)}`)).data);
    return str(o.orderId) ? mapOrder(o) : null;
  } catch (e) {
    if (is404(e)) return null;
    throw e;
  }
}

// ---------------------------------------------------------------- conexão

const ACCOUNT_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

function normalizeAccount(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.(vtexcommercestable\.com\.br|myvtex\.com|vtexcommerce\.com\.br)$/, "");
}

function friendlyConnectError(e: unknown, what: string): never {
  if (e instanceof StoreApiError) {
    if (e.authFailed) throw new StoreApiError(`A VTEX recusou as chaves para ${what}. Confira a app key, o app token e as permissões do perfil de acesso.`, e.status, true);
    if (e.status === 404) throw new StoreApiError("Conta VTEX não encontrada. Confira o nome da conta.", 404);
    throw new StoreApiError(`Não foi possível conectar à VTEX: ${e.message}`, e.status);
  }
  throw new StoreApiError("Não foi possível falar com a VTEX. Confira o nome da conta e tente de novo.");
}

/** Token do hook: cabeçalho próprio (configurado no hook) ou ?t= na URL. */
function tokenOf(req: IncomingRequest): string {
  const h = req.headers.get(TOKEN_HEADER);
  if (h) return h;
  try {
    return new URL(req.url).searchParams.get("t") ?? "";
  } catch {
    return "";
  }
}

function parseBody(raw: string): Json {
  try {
    return obj(JSON.parse(raw));
  } catch {
    return {};
  }
}

const isPing = (raw: string) => parseBody(raw).hookConfig === "ping";

export const vtexAdapter: StoreAdapter = {
  platform: "VTEX",
  name: "VTEX",
  auth: "KEY",
  fields: [
    { key: "account", label: "Nome da conta VTEX", placeholder: "sualoja", hint: "É o começo do endereço do admin: sualoja.myvtex.com." },
    {
      key: "appKey",
      label: "App key",
      placeholder: "vtexappkey-sualoja-XXXXXX",
      secret: true,
      hint: "Crie uma chave só para o Jett em Configurações da conta > Chaves de aplicação, com um perfil de acesso a Catálogo, Preços, Logística, Pedidos (OMS) e Feed v3/Hook.",
    },
    { key: "appToken", label: "App token", placeholder: "Token mostrado ao criar a chave", secret: true },
  ],
  available: () => ({ ok: true }),

  /** Valida conta e chaves (Logística + OMS) e escolhe o estoque usado nas atualizações. */
  async connectWithKeys(fields): Promise<ConnectResult> {
    const account = normalizeAccount(fields.account ?? "");
    if (!ACCOUNT_RE.test(account)) throw new StoreApiError("Nome da conta VTEX inválido. Use só letras, números e hífen (ex.: sualoja).");
    const appKey = (fields.appKey ?? "").trim();
    const appToken = (fields.appToken ?? "").trim();
    if (!appKey || !appToken) throw new StoreApiError("Informe a app key e o app token da VTEX.");
    const cr: Creds = { account, appKey, appToken, warehouseId: null };
    let warehouseId: string | null;
    try {
      warehouseId = await firstActiveWarehouse(cr);
    } catch (e) {
      friendlyConnectError(e, "ler os estoques (Logística)");
    }
    if (!warehouseId) throw new StoreApiError("Nenhum estoque (warehouse) ativo foi encontrado na VTEX. Cadastre um estoque e tente de novo.");
    try {
      // https://developers.vtex.com/docs/api-reference/orders-api#get-/api/oms/pvt/orders
      await vtex(cr, "/api/oms/pvt/orders?per_page=1&page=1");
    } catch (e) {
      friendlyConnectError(e, "ler os pedidos (OMS)");
    }
    return { credentials: { account, appKey, appToken, warehouseId }, externalStoreId: account, storeUrl: `${account}.${HOST}`, storeName: account };
  },

  /** https://developers.vtex.com/docs/api-reference/orders-api#post-/api/orders/hook/config (um hook por app key) */
  async registerWebhooks(c) {
    // TODO confirmar com loja real: a VTEX apaga o hook após 3 dias sem notificações; chamar de novo periodicamente.
    await vtex(creds(c), "/api/orders/hook/config", {
      method: "POST",
      body: { filter: { type: "FromWorkflow", status: HOOK_STATUSES }, hook: { url: c.webhookUrl, headers: { [TOKEN_HEADER]: c.webhookSecret } } },
    });
  },

  /** https://developers.vtex.com/docs/api-reference/orders-api#delete-/api/orders/hook/config */
  async disconnect(c) {
    try {
      await vtex(creds(c), "/api/orders/hook/config", { method: "DELETE" });
    } catch {
      // melhor esforço
    }
  },

  /** https://developers.vtex.com/docs/api-reference/catalog-api#get-/api/catalog_system/pvt/products/GetProductAndSkuIds */
  async listProducts(c, cursor): Promise<Page<ExtProduct>> {
    const cr = creds(c);
    const from = Math.max(1, Number(cursor) || 1);
    const to = from + PRODUCTS_PER_PAGE - 1;
    const { data } = await vtex(cr, `/api/catalog_system/pvt/products/GetProductAndSkuIds?_from=${from}&_to=${to}`);
    const byProduct = obj(obj(data).data);
    const jobs = Object.values(byProduct).flatMap((ids) => arr(ids).map((id) => ({ id: String(id), siblings: arr(ids).length })));
    const items = (await mapLimit(jobs, 4, (j) => skuToExt(cr, j.id, j.siblings))).filter((p): p is ExtProduct => !!p);
    const total = int(obj(obj(data).range).total);
    return { items, next: to < total ? String(to + 1) : null };
  },

  async getProduct(c, externalId) {
    const cr = creds(c);
    let ids: string[];
    try {
      ids = await skuIdsOfProduct(cr, externalId);
    } catch (e) {
      if (is404(e)) return [];
      throw e;
    }
    return (await mapLimit(ids, 4, (id) => skuToExt(cr, id, ids.length))).filter((p): p is ExtProduct => !!p);
  },

  /** Master Data, entidade CL (scroll). https://developers.vtex.com/docs/api-reference/master-data-api-v2#get-/api/dataentities/-dataEntityName-/scroll */
  async listCustomers(c, cursor): Promise<Page<ExtCustomer>> {
    const cr = creds(c);
    const size = 100;
    const q = cursor
      ? `_token=${encodeURIComponent(cursor)}`
      : `_size=${size}&_fields=${encodeURIComponent("id,email,firstName,lastName,phone,homePhone,isNewsletterOptIn")}`;
    let res: { data: unknown; headers: Headers };
    try {
      res = await vtex(cr, `/api/dataentities/CL/scroll?${q}`);
    } catch (e) {
      // Clientes são opcionais: sem permissão no Master Data, não derruba a conexão (eles chegam pelos pedidos).
      if (e instanceof StoreApiError && e.authFailed) return { items: [], next: null };
      throw e;
    }
    const docs = arr(res.data).map(obj);
    const items: ExtCustomer[] = docs
      .map((d) => ({
        externalId: str(d.id) ?? "",
        name: [str(d.firstName), str(d.lastName)].filter(Boolean).join(" ") || str(d.email) || "Cliente VTEX",
        email: str(d.email)?.toLowerCase() ?? null,
        phone: str(d.phone) ?? str(d.homePhone),
        acceptsMarketing: typeof d.isNewsletterOptIn === "boolean" ? d.isNewsletterOptIn : null,
      }))
      .filter((x) => x.externalId);
    const token = res.headers.get("X-VTEX-MD-TOKEN") ?? cursor;
    return { items, next: docs.length >= size && token ? token : null };
  },

  /**
   * Pedidos CRIADOS desde `since` (a listagem do OMS não filtra por última alteração; mudanças em pedidos antigos chegam pelo hook).
   * https://developers.vtex.com/docs/api-reference/orders-api#get-/api/oms/pvt/orders
   */
  async listOrders(c, since, cursor): Promise<Page<ExtOrder>> {
    const cr = creds(c);
    let cur: OrdersCursor = { f: since.toISOString(), p: 1 };
    if (cursor) {
      try {
        const parsed = obj(JSON.parse(cursor));
        cur = { f: str(parsed.f) ?? cur.f, p: Math.max(1, int(parsed.p)) };
      } catch {
        // cursor inválido: recomeça de `since`
      }
    }
    const range = encodeURIComponent(`creationDate:[${cur.f} TO ${new Date().toISOString()}]`);
    const { data } = await vtex(cr, `/api/oms/pvt/orders?f_creationDate=${range}&orderBy=creationDate,asc&page=${cur.p}&per_page=${ORDERS_PER_PAGE}`);
    const list = arr(obj(data).list).map(obj);
    const orders = await mapLimit(list, 5, (s) => getOrder(cr, str(s.orderId) ?? ""));
    const pages = int(obj(obj(data).paging).pages);
    let next: string | null = null;
    if (cur.p < pages && list.length) {
      // depois de 30 páginas a VTEX não devolve mais nada: recomeça a janela a partir do último pedido lido
      next = JSON.stringify(cur.p >= OMS_MAX_PAGES ? { f: iso(list[list.length - 1].creationDate), p: 1 } : { f: cur.f, p: cur.p + 1 });
    }
    return { items: orders.filter((o): o is ExtOrder => !!o), next };
  },

  getOrder: (c, externalId) => getOrder(creds(c), externalId),

  /** https://developers.vtex.com/docs/api-reference/logistics-api#patch-/api/logistics/pvt/inventory/skus/-skuId-/warehouses/-warehouseId-/quantity */
  async setStock(c, p) {
    const cr = creds(c);
    let skuId = p.externalVariantId;
    if (!skuId) {
      const ids = await skuIdsOfProduct(cr, p.externalId);
      if (ids.length !== 1) throw new StoreApiError("Produto da VTEX com várias variações: informe qual SKU atualizar.");
      skuId = ids[0];
    }
    let warehouseId = cr.warehouseId;
    if (!warehouseId) {
      warehouseId = await firstActiveWarehouse(cr);
      if (!warehouseId) throw new StoreApiError("Nenhum estoque (warehouse) ativo encontrado na VTEX.");
      await c.persistCredentials({ ...c.credentials, warehouseId });
    }
    const current = await readBalance({ ...cr, warehouseId }, skuId);
    if (current?.hasUnlimitedQuantity === true) return; // a loja marcou estoque infinito: não sobrescrever
    // o PATCH grava o total; as reservas de pedidos ainda não faturados continuam por cima (vendável = total − reservado)
    const reserved = Math.max(0, int(current?.reservedQuantity));
    await vtex(cr, `/api/logistics/pvt/inventory/skus/${encodeURIComponent(skuId)}/warehouses/${encodeURIComponent(warehouseId)}/quantity`, {
      method: "PATCH",
      body: { quantity: Math.max(0, Math.round(p.quantity)) + reserved, unlimitedQuantity: false },
    });
  },

  /**
   * PUT sobrescreve TODOS os preços fixos do SKU, então lemos o preço atual e reenviamos os fixos.
   * https://developers.vtex.com/docs/api-reference/pricing-api#put-/pricing/prices/-itemId-
   */
  async setPrice(c, p) {
    const cr = creds(c);
    const skuId = p.externalVariantId ?? p.externalId;
    const value = Math.round(p.priceCents) / 100;
    const cur = await readPrice(cr, skuId);
    const listPrice = typeof cur?.listPrice === "number" && cur.listPrice >= value ? cur.listPrice : value;
    const body: Json = { basePrice: value, listPrice };
    // A doc pede no máximo dois entre basePrice/costPrice/markup; mantemos o custo quando existe.
    // TODO confirmar com loja real: SKU sem custo cadastrado aceita só basePrice.
    if (typeof cur?.costPrice === "number" && cur.costPrice > 0) body.costPrice = cur.costPrice;
    const fixed = arr(cur?.fixedPrices).map(obj);
    if (fixed.length) body.fixedPrices = fixed.map((f) => (mainFixedPrice(f) ? { ...f, value } : f));
    await vtex(cr, `https://api.vtex.com/${cr.account}/pricing/prices/${encodeURIComponent(skuId)}`, { method: "PUT", body });
  },

  /**
   * Hook do OMS: o Jett cadastra o cabeçalho X-Jett-Token com o segredo da conexão.
   * O "ping" de validação ({"hookConfig":"ping"}) é aceito mesmo sem o cabeçalho: não carrega dados
   * e só vira PING; sem isso a VTEX recusaria o cadastro caso não repita os cabeçalhos no ping.
   * https://developers.vtex.com/docs/guides/orders-feed
   */
  verifyWebhook(c, req) {
    const t = tokenOf(req);
    if (t && c.webhookSecret && safeEqual(t, c.webhookSecret)) return true;
    return isPing(req.rawBody);
  },

  async parseWebhook(_c, req): Promise<StoreEvent[]> {
    const b = parseBody(req.rawBody);
    if (b.hookConfig === "ping") return [{ kind: "PING" }];
    const id = str(b.OrderId);
    return id ? [{ kind: "ORDER_REF", externalId: id }] : [{ kind: "PING" }];
  },
};
