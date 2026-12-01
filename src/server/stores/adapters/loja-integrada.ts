/**
 * Loja Integrada — API v1 (https://api.awsli.com.br/v1) com chave de API da loja + chave de aplicação do Jett:
 *   Authorization: chave_api <chave da loja> aplicacao <chave do Jett>
 * Doc oficial (OpenAPI): https://api-docs.lojaintegrada.com.br/ (a antiga lojaintegrada.docs.apiary.io foi descontinuada).
 *
 * Limites documentados: 100 req/min por loja, 3.000 req/min por aplicação. As credenciais de integrador
 * têm restrição por IP (definida no cadastro de parceiro).
 *
 * Produtos: "normal" (sem variação) vira um ExtProduct; "atributo" é o produto pai (não vendável, ignorado);
 * cada "atributo_opcao" (filho) vira um ExtProduct com externalId = pai e externalVariantId = filho.
 *
 * Não implementado: `listAbandonedCarts` (a API não expõe carrinhos).
 */
import type { ConnectResult, ExtCustomer, ExtFulfillment, ExtLine, ExtOrder, ExtPayment, ExtProduct, Page, StoreAdapter, StoreConn, StoreEvent } from "../types";
import { StoreApiError, cleanStoreUrl, fromCents, safeEqual, storeFetch, str, stripHtml, toCents } from "../http";
import { platformEnv } from "@/server/platform/env";

const P = "Loja Integrada";
const API = "https://api.awsli.com.br";
const PAGE = 20;
const CHAT_LABEL = "Chat do Jett";

/** Situações: https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/situacoes-do-pedido */
const PAID = new Set(["pedido_pago", "em_producao", "faturado", "pedido_em_separacao", "pedido_enviado", "pedido_entregue", "pronto_para_retirada"]);
// TODO confirmar com loja real: devolução/chargeback tratados como cancelamento (a venda deixa de valer).
const CANCELLED = new Set(["pedido_cancelado", "pagamento_devolvido", "pagamento_devolvido_sem_retorno", "pedido_chargeback"]);
// TODO confirmar com loja real: "cancelamento_solicitado" e "pagamento_em_disputa" ficam PENDING até a decisão final.
const UNDECIDED = new Set(["cancelamento_solicitado", "pagamento_em_disputa", "pagamento_em_analise", "aguardando_pagamento", "pedido_efetuado"]);

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** "/api/v1/produto/123" | 123 | { resource_uri } → "123". URIs com ?id_externo=1 trazem o id externo, não o da loja → null. */
function liId(v: unknown): string | null {
  if (typeof v === "number" && v > 0) return String(v);
  const s = typeof v === "string" ? v : str(obj(v).resource_uri) ?? (typeof obj(v).id === "number" ? String(obj(v).id) : null);
  if (!s || /id_externo=/.test(s)) return null;
  const m = /(\d+)\/?(?:\?.*)?$/.exec(s);
  return m ? m[1] : null;
}

/** Datas da API vêm sem fuso ("2022-10-31T12:28:05.704751"): horário de Brasília. TODO confirmar com loja real. */
function liDate(v: unknown): string {
  const s = str(v);
  if (!s) return new Date().toISOString();
  const t = s.replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}-03:00`);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/** Date → "AAAA-MM-DDTHH:MM:SS" no horário de Brasília (formato dos filtros since_*). */
function spLocal(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}:${g("second")}`;
}

/** Cursor = offset do próximo "meta.next" (ou null quando acabou). */
function nextOffset(meta: unknown): string | null {
  const next = str(obj(meta).next);
  if (!next) return null;
  const m = /[?&]offset=(\d+)/.exec(next);
  return m ? m[1] : null;
}

const appKey = () => platformEnv("LOJA_INTEGRADA_APP_KEY")?.trim() || "";

function authHeader(apiKey: string | null | undefined): Record<string, string> {
  const app = appKey();
  if (!app) throw new StoreApiError("O Jett ainda não foi registrado como aplicativo na Loja Integrada.");
  if (!apiKey) throw new StoreApiError("A conexão com a Loja Integrada está sem a chave de API. Conecte a loja de novo.", null, true);
  return { Authorization: `chave_api ${apiKey} aplicacao ${app}` };
}

/** Caminhos da v1 com barra final (padrão da API: "/v1/categoria/"). TODO confirmar com loja real. */
function li<T = unknown>(c: StoreConn | string, path: string, init: { method?: string; body?: unknown } = {}) {
  const key = typeof c === "string" ? c : str(c.credentials.apiKey);
  return storeFetch<T>(P, `${API}${path}`, { ...init, headers: authHeader(key) });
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

// ---------------------------------------------------------------- produtos

/** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/produtos/GET/v1/produto/{produto_id} (traz preço e estoque) */
async function readProduct(c: StoreConn, id: string, cache: Map<string, Json>): Promise<Json | null> {
  const hit = cache.get(id);
  if (hit) return hit;
  try {
    const p = obj((await li(c, `/v1/produto/${encodeURIComponent(id)}/?descricao_completa=1`)).data);
    cache.set(id, p);
    return p;
  } catch (e) {
    if (is404(e)) return null;
    throw e;
  }
}

/** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/categorias/GET/v1/categoria/set/{ids} */
async function categoryNames(c: StoreConn, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(ids)];
  if (!unique.length) return out;
  try {
    const { data } = await li(c, `/v1/categoria/set/${unique.map(encodeURIComponent).join(";")}/`);
    for (const cat of arr(obj(data).objects).map(obj)) {
      const id = str(cat.id);
      const name = str(cat.nome);
      if (id && name) out.set(id, name);
    }
  } catch (e) {
    if (!(e instanceof StoreApiError) || e.authFailed) throw e; // categoria é só um enfeite: falha simples não bloqueia
  }
  return out;
}

const firstCategoryId = (p: Json) => liId(arr(p.categorias)[0]);

function priceCents(p: Json): number {
  const full = toCents(p.preco_cheio);
  const promo = toCents(p.preco_promocional);
  return promo > 0 && (full === 0 || promo < full) ? promo : full;
}

/** Produto vendável (normal ou filho) + pai → ExtProduct. */
function toExt(p: Json, parent: Json | null, cats: Map<string, string>): ExtProduct {
  const id = liId(p.id) ?? "";
  const parentName = parent ? str(parent.nome) : null;
  const ownName = str(p.nome);
  const sku = str(p.sku);
  const parentSku = parent ? str(parent.sku) : null;
  let variant: string | null = null;
  if (parent) {
    if (ownName && ownName !== parentName) variant = ownName;
    // TODO confirmar com loja real: o nome da variação (grade) não vem no produto; usamos o sufixo do SKU do filho.
    else if (sku && parentSku && sku.startsWith(`${parentSku}-`)) variant = sku.slice(parentSku.length + 1);
  }
  const baseName = parent ? (parentName ?? ownName) : null;
  const catId = firstCategoryId(p) ?? (parent ? firstCategoryId(parent) : null);
  return {
    externalId: parent ? (liId(parent.id) ?? id) : id,
    externalVariantId: parent ? id : null,
    sku,
    name: baseName && variant ? `${baseName} – ${variant}` : (ownName ?? parentName ?? sku ?? `Produto ${id}`),
    baseName: variant ? baseName : null,
    variant,
    priceCents: priceCents(p),
    stock: p.estoque_gerenciado === true ? Math.round(num(p.estoque_quantidade)) : null,
    active: p.ativo === true && p.bloqueado !== true && p.removido !== true && (!parent || parent.ativo !== false),
    category: catId ? (cats.get(catId) ?? null) : null,
    description: stripHtml(str(p.descricao_completa) ?? (parent ? str(parent.descricao_completa) : null)),
    // TODO confirmar com loja real: o custo vem em /v1/produto_preco ("custo"); usamos preco_custo quando o detalhe do produto já traz
    costCents: toCents(p.preco_custo) > 0 ? toCents(p.preco_custo) : undefined,
  };
}

/**
 * Preço e estoque moram em /v1/produto_preco/{id} e /v1/produto_estoque/{id} (os mesmos recursos que setPrice/setStock
 * escrevem). Quando o detalhe do produto não traz preco_cheio/estoque_gerenciado, busca nesses recursos.
 * TODO confirmar com loja real: se o detalhe do produto já traz esses campos (aí estas chamadas nem acontecem).
 */
async function fillPriceAndStock(c: StoreConn, p: Json): Promise<void> {
  const id = liId(p.id);
  if (!id) return;
  const get = async (path: string) => {
    try {
      return obj((await li(c, `${path}${encodeURIComponent(id)}/`)).data);
    } catch (e) {
      if (is404(e)) return null;
      throw e;
    }
  };
  if (p.preco_cheio === undefined) {
    const pr = await get("/v1/produto_preco/");
    if (pr) Object.assign(p, { preco_cheio: pr.cheio, preco_promocional: pr.promocional, ...(p.preco_custo === undefined ? { preco_custo: pr.custo } : {}) });
  }
  if (p.estoque_gerenciado === undefined) {
    const st = await get("/v1/produto_estoque/");
    if (st) Object.assign(p, { estoque_gerenciado: st.gerenciado === true, estoque_quantidade: st.quantidade });
  }
}

/** Lê os ids informados (já sem os pais "atributo") e monta os ExtProducts. */
async function buildProducts(c: StoreConn, ids: string[]): Promise<ExtProduct[]> {
  const cache = new Map<string, Json>();
  const details = (await mapLimit(ids, 3, (id) => readProduct(c, id, cache))).filter((p): p is Json => !!p && p.tipo !== "atributo" && p.removido !== true);
  await mapLimit(details, 3, (p) => fillPriceAndStock(c, p));
  const parentIds = [...new Set(details.map((p) => liId(p.pai)).filter((x): x is string => !!x))];
  await mapLimit(parentIds, 3, (id) => readProduct(c, id, cache));
  const withParent = details.map((p) => ({ p, parent: liId(p.pai) ? (cache.get(liId(p.pai) ?? "") ?? null) : null }));
  const cats = await categoryNames(c, withParent.map(({ p, parent }) => firstCategoryId(p) ?? (parent ? firstCategoryId(parent) : null)).filter((x): x is string => !!x));
  return withParent.map(({ p, parent }) => toExt(p, parent, cats));
}

// ---------------------------------------------------------------- pedidos

function paymentOf(o: Json): ExtPayment | null {
  const pay = arr(o.pagamentos).map(obj)[0];
  if (!pay) return null;
  const tipo = (str(pay.pagamento_tipo) ?? "").toLowerCase();
  const forma = obj(pay.forma_pagamento);
  const label = `${str(forma.codigo) ?? ""} ${str(forma.nome) ?? ""}`.toLowerCase();
  // TODO confirmar com loja real: valores possíveis de pagamento_tipo além de "creditCard".
  if (tipo === "pix" || label.includes("pix")) return "PIX";
  if (tipo === "creditcard") return "CARTAO_CREDITO";
  if (tipo === "debitcard") return "CARTAO_DEBITO";
  if (tipo.includes("boleto") || tipo === "bankslip" || label.includes("boleto")) return "BOLETO";
  return "OUTRO";
}

function customerOf(v: unknown): ExtCustomer | null {
  const cl = obj(v);
  const id = liId(cl.id) ?? liId(cl.resource_uri);
  if (!id) return null;
  return {
    externalId: id,
    name: str(cl.nome) ?? str(cl.razao_social) ?? str(cl.email) ?? "Cliente",
    email: str(cl.email)?.toLowerCase() ?? null,
    phone: str(cl.telefone_celular) ?? str(cl.telefone_principal) ?? str(cl.telefone_comercial),
    acceptsMarketing: null,
  };
}

function statusOf(situacao: unknown): ExtOrder["status"] {
  const s = obj(situacao);
  const code = str(s.codigo) ?? "";
  if (CANCELLED.has(code)) return "CANCELLED";
  if (PAID.has(code)) return "PAID";
  if (UNDECIDED.has(code)) return "PENDING";
  // situação personalizada da loja: usa as marcas da própria situação
  if (s.cancelado === true && s.final === true) return "CANCELLED";
  return s.aprovado === true ? "PAID" : "PENDING";
}

/**
 * Situações padrão pedido_enviado / pedido_entregue; rastreio no objeto do envio.
 * https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/situacoes-do-pedido
 * TODO confirmar com loja real: nome do campo do código de rastreio em "envios" (objeto).
 */
export function fulfillmentOf(o: Json): ExtFulfillment | null {
  const code = str(obj(o.situacao).codigo) ?? "";
  const track = arr(o.envios).map(obj).map((e) => str(e.objeto)).find(Boolean) ?? null;
  if (code === "pedido_entregue") return { status: "ENTREGUE", trackingCode: track, carrier: null };
  if (code === "pedido_enviado") return { status: "ENVIADO", trackingCode: track, carrier: null };
  return null;
}

function mapOrder(o: Json): ExtOrder {
  const lines: ExtLine[] = arr(o.itens).map(obj).map((i) => {
    const own = liId(i.produto);
    const parent = liId(i.produto_pai);
    const isChild = i.tipo === "atributo_opcao" || !!parent;
    return {
      externalProductId: isChild ? parent : own,
      externalVariantId: isChild ? own : null,
      sku: str(i.sku),
      name: str(i.nome) ?? "Item",
      quantity: Math.round(num(i.quantidade)),
      unitPriceCents: toCents(i.preco_venda), // preço do item (já com promoção do produto), antes de cupom/desconto do pedido
    };
  });
  const numero = str(o.numero) ?? "";
  return {
    externalId: numero, // a API endereça o pedido pelo número (/v1/pedido/{numero})
    number: numero,
    status: statusOf(o.situacao),
    createdAt: liDate(o.data_criacao),
    customer: customerOf(o.cliente),
    lines,
    discountCents: Math.abs(toCents(o.valor_desconto)),
    shippingCents: toCents(o.valor_envio),
    totalCents: toCents(o.valor_total),
    payment: paymentOf(o),
    fulfillment: fulfillmentOf(o) ?? undefined,
  };
}

/** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/pedido/GET/v1/pedido/{pedido_id} */
async function getOrder(c: StoreConn, numero: string): Promise<ExtOrder | null> {
  if (!numero) return null;
  try {
    const o = obj((await li(c, `/v1/pedido/${encodeURIComponent(numero)}/`)).data);
    return str(o.numero) ? mapOrder(o) : null;
  } catch (e) {
    if (is404(e)) return null;
    throw e;
  }
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const WEBHOOK_PATHS = ["/webhooks/v1/pedido", "/webhooks/v1/produto"];

export const lojaIntegradaAdapter: StoreAdapter = {
  platform: "LOJA_INTEGRADA",
  name: "Loja Integrada",
  auth: "KEY",
  fields: [
    { key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" },
    {
      key: "apiKey",
      label: "Chave de API",
      placeholder: "Cole a chave gerada no painel",
      secret: true,
      hint: "No painel da Loja Integrada: Configurações > Chave para API > Cadastrar nova chave (disponível só em planos pagos).",
    },
  ],
  available: () => (appKey() ? { ok: true } : { ok: false, reason: "O Jett ainda não foi registrado como aplicativo na Loja Integrada." }),

  /** Confere a chave com uma leitura real (situações de pedido). */
  async connectWithKeys(fields): Promise<ConnectResult> {
    const storeUrl = cleanStoreUrl(fields.storeUrl ?? "").split(/[/?#]/)[0];
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(storeUrl)) throw new StoreApiError("Endereço da loja inválido. Exemplo: www.sualoja.com.br");
    const apiKey = (fields.apiKey ?? "").trim();
    if (!apiKey) throw new StoreApiError("Informe a chave de API da Loja Integrada.");
    try {
      // https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/situacoes-do-pedido/GET/v1/situacao
      await li(apiKey, "/v1/situacao/?limit=1");
    } catch (e) {
      if (e instanceof StoreApiError && e.authFailed) throw new StoreApiError("A Loja Integrada recusou a chave de API. Confira se ela foi copiada inteira e se continua ativa no painel.", e.status, true);
      if (e instanceof StoreApiError) throw new StoreApiError(`Não foi possível conectar à Loja Integrada: ${e.message}`, e.status);
      throw new StoreApiError("Não foi possível falar com a Loja Integrada. Tente de novo em instantes.");
    }
    return { credentials: { apiKey }, externalStoreId: null, storeUrl, storeName: null };
  },

  /**
   * Webhooks de pedidos e de produtos; o token cadastrado volta em "Authorization: Bearer <token>".
   * https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/webhook-pedidos
   */
  async registerWebhooks(c) {
    // TODO confirmar com loja real: chamar de novo com a mesma URL não deve duplicar o cadastro.
    for (const path of WEBHOOK_PATHS) await li(c, path, { method: "PUT", body: { notifyUrl: c.webhookUrl, token: c.webhookSecret } });
  },

  async disconnect(c) {
    for (const path of WEBHOOK_PATHS) {
      try {
        await li(c, path, { method: "DELETE", body: { notifyUrl: c.webhookUrl, token: c.webhookSecret } });
      } catch {
        // melhor esforço
      }
    }
  },

  /** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/produtos/GET/v1/produto */
  async listProducts(c, cursor): Promise<Page<ExtProduct>> {
    const offset = Math.max(0, Number(cursor) || 0);
    const { data } = await li(c, `/v1/produto/?limit=${PAGE}&offset=${offset}`);
    const ids = arr(obj(data).objects)
      .map(obj)
      .filter((p) => p.tipo !== "atributo" && p.removido !== true)
      .map((p) => liId(p.id))
      .filter((x): x is string => !!x);
    return { items: await buildProducts(c, ids), next: nextOffset(obj(data).meta) };
  },

  async getProduct(c, externalId) {
    const p = await readProduct(c, externalId, new Map());
    if (!p) return [];
    if (p.tipo !== "atributo") return buildProducts(c, [externalId]);
    const children = arr(p.filhos).map(liId).filter((x): x is string => !!x);
    return buildProducts(c, children);
  },

  /** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/cliente/GET/v1/cliente */
  async listCustomers(c, cursor): Promise<Page<ExtCustomer>> {
    const offset = Math.max(0, Number(cursor) || 0);
    const { data } = await li(c, `/v1/cliente/?limit=${PAGE}&offset=${offset}`);
    const items = arr(obj(data).objects).map(customerOf).filter((x): x is ExtCustomer => !!x);
    return { items, next: nextOffset(obj(data).meta) };
  },

  /** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/pedido/GET/v1/pedido/search (since_atualizado) */
  async listOrders(c, since, cursor): Promise<Page<ExtOrder>> {
    const offset = Math.max(0, Number(cursor) || 0);
    const { data } = await li(c, `/v1/pedido/search/?since_atualizado=${encodeURIComponent(spLocal(since))}&limit=${PAGE}&offset=${offset}`);
    const numbers = arr(obj(data).objects).map((o) => str(obj(o).numero)).filter((x): x is string => !!x);
    const orders = await mapLimit(numbers, 3, (n) => getOrder(c, n));
    return { items: orders.filter((o): o is ExtOrder => !!o), next: nextOffset(obj(data).meta) };
  },

  getOrder,

  /** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/estoque/PUT/v1/produto_estoque/{produto_id} */
  async setStock(c, p) {
    const id = p.externalVariantId ?? p.externalId;
    const cur = obj((await li(c, `/v1/produto_estoque/${encodeURIComponent(id)}/`)).data);
    if (cur.gerenciado !== true) return; // a loja não controla estoque deste produto: não ligar o controle por conta própria
    await li(c, `/v1/produto_estoque/${encodeURIComponent(id)}/`, {
      method: "PUT",
      body: { gerenciado: true, quantidade: Math.max(0, Math.round(p.quantity)), situacao_em_estoque: num(cur.situacao_em_estoque), situacao_sem_estoque: num(cur.situacao_sem_estoque) },
    });
  },

  /**
   * Com promoção ativa, o preço de venda é o "promocional": é ele que muda (o "cheio" fica como preço "de").
   * https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/preco/PUT/v1/produto_preco/{produto_id}
   */
  async setPrice(c, p) {
    const id = p.externalVariantId ?? p.externalId;
    const cur = obj((await li(c, `/v1/produto_preco/${encodeURIComponent(id)}/`)).data);
    const value = Number(fromCents(p.priceCents));
    const full = num(cur.cheio);
    const promo = num(cur.promocional);
    const custo = cur.custo === null || cur.custo === undefined ? null : num(cur.custo);
    const promoActive = promo > 0 && promo < full;
    // TODO confirmar com loja real: promocional null remove a promoção quando o novo preço passa do "cheio".
    const body = promoActive && value < full ? { cheio: full, promocional: value } : { cheio: value, promocional: null };
    await li(c, `/v1/produto_preco/${encodeURIComponent(id)}/`, { method: "PUT", body: { ...body, custo, sob_consulta: cur.sob_consulta === true } });
  },

  /** https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/situacoes-do-pedido/PUT/v1/situacao/pedido/{pedido_id} */
  async setFulfillment(c, p) {
    const codigo = p.status === "ENVIADO" ? "pedido_enviado" : "pedido_entregue";
    // TODO confirmar com loja real: {pedido_id} aqui é o número do pedido (como em /v1/pedido/{numero}).
    await li(c, `/v1/situacao/pedido/${encodeURIComponent(p.externalOrderId)}/`, { method: "PUT", body: { codigo } });
  },

  /** Cria oculto (ativo: false); preço e estoque têm rotas próprias. https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/produtos/POST/v1/produto */
  async createProduct(c, p) {
    // TODO confirmar com loja real: a loja pode exigir peso/dimensões para publicar (o lojista completa no painel).
    const { data } = await li(c, "/v1/produto/", {
      method: "POST",
      body: { sku: p.sku, nome: p.name, descricao_completa: p.description, ativo: false, destaque: false, usado: false, removido: false, tipo: "normal" },
    });
    const id = liId(obj(data).id) ?? liId(obj(data).resource_uri);
    if (!id) throw new StoreApiError("A Loja Integrada não devolveu o produto criado.");
    await li(c, `/v1/produto_preco/${id}/`, { method: "PUT", body: { cheio: Number(fromCents(p.priceCents)), promocional: null, sob_consulta: false } });
    if (p.stock !== null) {
      await li(c, `/v1/produto_estoque/${id}/`, { method: "PUT", body: { gerenciado: true, quantidade: Math.max(0, Math.round(p.stock)), situacao_em_estoque: 0, situacao_sem_estoque: -1 } });
    }
    return { externalId: id, externalVariantId: null };
  },

  /** Código HTML no rodapé de todas as páginas (menos o checkout). https://api-docs.lojaintegrada.com.br/#api-loja-integrada/tag/codigo-html */
  async installChat(c, scriptUrl) {
    let url: URL;
    try {
      url = new URL(scriptUrl);
    } catch {
      throw new StoreApiError("Endereço do chat inválido.");
    }
    if (url.protocol !== "https:") throw new StoreApiError("O chat precisa ser servido por https://.");
    const body = { conteudo: `<script src="${escapeAttr(url.toString())}" async></script>`, tipo: "html", descricao: CHAT_LABEL, pagina_publicacao: "loja/todas_exceto_checkout", local_publicacao: "rodape" };
    const { data } = await li(c, "/v1/codigo_html/?limit=50");
    const existing = arr(obj(data).objects).map(obj).find((x) => str(x.descricao) === CHAT_LABEL);
    const id = existing ? liId(existing.id) ?? liId(existing.resource_uri) : null;
    if (id) await li(c, `/v1/codigo_html/${id}/`, { method: "PUT", body });
    else await li(c, "/v1/codigo_html/", { method: "POST", body });
  },

  verifyWebhook(c, req) {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
    return !!m && !!c.webhookSecret && safeEqual(m[1].trim(), c.webhookSecret);
  },

  /** Pedido: objeto com "numero" (ignora repetidos com situacao_alterada=false, como a doc orienta). Produto: lista. */
  async parseWebhook(_c, req): Promise<StoreEvent[]> {
    let body: unknown;
    try {
      body = JSON.parse(req.rawBody);
    } catch {
      return [{ kind: "PING" }];
    }
    if (Array.isArray(body)) {
      const ids = new Set(body.map(obj).map((p) => (p.tipo === "atributo" ? liId(p.id) : (liId(p.pai) ?? liId(p.id)))).filter((x): x is string => !!x));
      return ids.size ? [...ids].map((externalId) => ({ kind: "PRODUCT" as const, externalId })) : [{ kind: "PING" }];
    }
    const o = obj(body);
    const numero = str(o.numero);
    if (!numero || obj(o.situacao).situacao_alterada === false) return [{ kind: "PING" }];
    return [{ kind: "ORDER_REF", externalId: numero }];
  },
};
