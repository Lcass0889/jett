import { B } from "./base";
/**
 * Demonstração da conexão com a loja virtual da empresa (Nuvemshop, Shopify, Tray, Loja Integrada,
 * WooCommerce, VTEX ou qualquer outra plataforma/site próprio pela API do Jett).
 *
 * Tudo é simulado e fica só neste navegador: nenhuma plataforma é chamada e nenhuma chave é guardada
 * (só os 4 últimos caracteres, para mostrar qual foi usada). O estado fica em `state.storeLink`,
 * criado na primeira conexão (não exige limpar os dados da demonstração).
 */
import type { MCustomer, MOrder, MProduct, MockState } from "./types";
import { MockError, addLot, assertCan, audit, cancelOrder, confirmOrder, consumeFifo, createOrder, me, notify, nowIso, orderNetTotal, registerReceipt, registerReturn, setFulfillment, today, uid } from "./logic";
import { addDays } from "@/lib/dates";
import { createOpportunity } from "./extra-vendas-crm";
import { cartReminder } from "./extra-automacoes";
import { formatBRL } from "@/lib/money";

const fail = (msg: string): never => {
  throw new MockError(msg);
};

// ------------------------------------------------------------------ plataformas

export type StorePlatform = "NUVEMSHOP" | "SHOPIFY" | "TRAY" | "LOJA_INTEGRADA" | "WOOCOMMERCE" | "VTEX" | "OUTRA";
export type StoreField = { key: string; label: string; placeholder: string; secret?: boolean; hint?: string };
export type PlatformInfo = {
  name: string;
  /** OAUTH: a pessoa autoriza na própria plataforma. KEY: cola uma chave gerada no painel da loja. API: o site envia os dados ao Jett. */
  auth: "OAUTH" | "KEY" | "API";
  short: string;
  how: string;
  fields: StoreField[];
};

export const STORE_PLATFORM_IDS: StorePlatform[] = ["NUVEMSHOP", "SHOPIFY", "TRAY", "LOJA_INTEGRADA", "WOOCOMMERCE", "VTEX", "OUTRA"];

export const STORE_PLATFORMS: Record<StorePlatform, PlatformInfo> = {
  NUVEMSHOP: { name: "Nuvemshop", auth: "OAUTH", short: "Autoriza com um clique", how: "Você entra na sua conta da Nuvemshop e clica em Autorizar. Nenhuma senha passa pelo Jett.", fields: [] },
  SHOPIFY: {
    name: "Shopify",
    auth: "OAUTH",
    short: "Autoriza com um clique",
    how: "Informe o endereço da loja; você entra no Shopify e aprova o acesso do Jett.",
    fields: [{ key: "storeUrl", label: "Endereço da loja no Shopify", placeholder: "sualoja.myshopify.com" }],
  },
  TRAY: {
    name: "Tray",
    auth: "OAUTH",
    short: "Autoriza com um clique",
    how: "Informe o endereço da loja; você entra na Tray e aprova o acesso do Jett.",
    fields: [{ key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" }],
  },
  LOJA_INTEGRADA: {
    name: "Loja Integrada",
    auth: "KEY",
    short: "Cola uma chave da loja",
    how: "No painel da Loja Integrada, gere uma chave de API na área de integrações e cole abaixo.",
    fields: [
      { key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" },
      { key: "apiKey", label: "Chave de API", placeholder: "Cole a chave aqui", secret: true },
    ],
  },
  WOOCOMMERCE: {
    name: "WooCommerce",
    auth: "KEY",
    short: "Cola uma chave da loja",
    how: "No WordPress, vá em WooCommerce → Configurações → Avançado → REST API, crie uma chave com permissão de leitura e escrita e cole abaixo.",
    fields: [
      { key: "storeUrl", label: "Endereço do site", placeholder: "www.sualoja.com.br" },
      { key: "consumerKey", label: "Chave do cliente (começa com ck_)", placeholder: "ck_…", secret: true },
      { key: "consumerSecret", label: "Segredo do cliente (começa com cs_)", placeholder: "cs_…", secret: true },
    ],
  },
  VTEX: {
    name: "VTEX",
    auth: "KEY",
    short: "Cola uma chave da loja",
    how: "No Admin da VTEX, crie uma chave de aplicação (app key e app token) com acesso a catálogo, estoque, pedidos e clientes.",
    fields: [
      { key: "account", label: "Nome da conta VTEX", placeholder: "sualoja" },
      { key: "appKey", label: "App key", placeholder: "vtexappkey-…", secret: true },
      { key: "appToken", label: "App token", placeholder: "Cole o token aqui", secret: true },
    ],
  },
  OUTRA: {
    name: "Outra plataforma ou site próprio",
    auth: "API",
    short: "Pela API do Jett",
    how: "Para qualquer outra loja: quem cuida do site envia os pedidos para o endereço do Jett e consulta estoque e preços pela API. Sem quem programe, use a importação por planilha em Estoque.",
    fields: [{ key: "storeUrl", label: "Endereço da loja", placeholder: "www.sualoja.com.br" }],
  },
};

// ------------------------------------------------------------------ o que é sincronizado

export type StoreOptions = {
  catalog: boolean;
  stock: boolean;
  /** Quem vale quando os saldos diferem. AMBOS: o que muda no Jett vai para a loja e o ajuste feito na loja vem para o Jett. */
  stockSource: "AMBOS" | "JETT" | "LOJA";
  orders: boolean;
  /** Pedidos pagos dos últimos 12 meses entram como histórico (sem mexer no estoque). */
  history: boolean;
  customers: boolean;
  fulfillment: boolean;
  cancellations: boolean;
  carts: boolean;
  chat: boolean;
};
export type StoreOptionKey = Exclude<keyof StoreOptions, "stockSource">;

export const DEFAULT_STORE_OPTIONS: StoreOptions = { catalog: true, stock: true, stockSource: "AMBOS", orders: true, history: true, customers: true, fulfillment: true, cancellations: true, carts: true, chat: true };

export const STORE_OPTION_INFO: { key: StoreOptionKey; label: string; desc: string; where: string }[] = [
  { key: "catalog", label: "Produtos", desc: "Produtos da loja entram no Jett, ligados pelo SKU. Os que só existem na loja são criados aqui com o preço e, quando a plataforma guarda, o custo.", where: "Estoque" },
  { key: "stock", label: "Estoque", desc: "Cada venda da loja baixa o saldo no Jett. Compra recebida, devolução ou ajuste no Jett atualiza a loja na hora, e o ajuste feito direto no painel da loja vem para o Jett.", where: "Estoque" },
  { key: "orders", label: "Pedidos", desc: "Cada pedido pago na loja entra em Vendas sozinho: baixa o estoque, registra o recebimento e prepara o e-mail de confirmação. Se a loja vender algo que no Jett está zerado, a venda entra mesmo assim e o saldo é acertado, com aviso para conferir.", where: "Vendas" },
  { key: "history", label: "Vendas antigas", desc: "Os pedidos pagos dos últimos 12 meses entram em Vendas como histórico, para relatórios, clientes e avisos de estoque já começarem certos. Não mexem no estoque: o saldo da loja já desconta essas vendas.", where: "Vendas e Relatórios" },
  { key: "customers", label: "Clientes", desc: "Quem compra ou se cadastra na loja entra em Clientes. Se o e-mail já existe, junta no mesmo cadastro.", where: "Clientes" },
  { key: "fulfillment", label: "Status de entrega", desc: "Nos dois sentidos: marcou enviado ou concluído no Jett, a loja avisa o cliente; marcou enviado (com rastreio) ou entregue na loja, a venda se atualiza no Jett.", where: "Vendas" },
  { key: "cancellations", label: "Cancelamentos e devoluções", desc: "Pedido cancelado na loja é cancelado no Jett. Devolução ou reembolso de parte do pedido entra como devolução: a peça volta ao estoque e o valor sai do recebido.", where: "Vendas" },
  { key: "carts", label: "Carrinhos abandonados", desc: "Vira oportunidade em Clientes. Se o cliente aceitou receber novidades, o lembrete segue o modo escolhido em Automações: para aprovar ou automático com texto aprovado.", where: "Clientes e Automações" },
  { key: "chat", label: "Chat do site na loja", desc: "O botão de atendimento com a IA aparece nas páginas da loja, sem colar código.", where: "Atendimento" },
];

// ------------------------------------------------------------------ estado

export type StoreLogKind = "CONEXAO" | "CATALOGO" | "ESTOQUE" | "PEDIDO" | "CLIENTE" | "ENTREGA" | "CANCELAMENTO" | "CARRINHO" | "CHAT" | "AVISO";
export type MStoreLog = { id: string; at: string; kind: StoreLogKind; ok: boolean; detail: string; href?: string };

export type MStoreLink = {
  platform: StorePlatform;
  storeName: string;
  storeUrl: string;
  status: "CONECTADA" | "PAUSADA";
  connectedAt: string;
  connectedBy: string;
  /** Só o final da chave, para a equipe saber qual foi usada. A chave inteira nunca aparece de novo. */
  credentialHint: string | null;
  /** "Outra plataforma": endereço que recebe os pedidos e o final do token. */
  api: { endpoint: string; tokenHint: string } | null;
  options: StoreOptions;
  products: { productId: string; externalId: string }[];
  /** historical = pedido antigo trazido na conexão (não mexeu no estoque). */
  orders: { orderId: string; externalRef: string; historical?: boolean }[];
  historyImported?: boolean;
  customerIds: string[];
  lastSyncAt: string;
  nextExternalOrder: number;
  log: MStoreLog[];
};

export const STORE_LOG_LABEL: Record<StoreLogKind, string> = {
  CONEXAO: "Conexão",
  CATALOGO: "Produtos",
  ESTOQUE: "Estoque",
  PEDIDO: "Pedido",
  CLIENTE: "Clientes",
  ENTREGA: "Entrega",
  CANCELAMENTO: "Cancelamento",
  CARRINHO: "Carrinho",
  CHAT: "Chat",
  AVISO: "Aviso",
};

export function readStore(s: MockState): MStoreLink | null {
  return s.storeLink ?? null;
}
const link = (s: MockState) => s.storeLink ?? fail("Conecte a loja virtual primeiro.");
const active = (s: MockState) => {
  const l = link(s);
  if (l.status !== "CONECTADA") fail("A sincronização está pausada. Retome para continuar.");
  return l;
};

function log(l: MStoreLink, kind: StoreLogKind, detail: string, ok = true, href?: string) {
  l.log.unshift({ id: uid("slg"), at: nowIso(), kind, ok, detail, href });
  if (l.log.length > 120) l.log.length = 120;
}

const tail = (v: string) => (v.length > 4 ? `•••• ${v.slice(-4)}` : "••••");
const cleanUrl = (v: string) => v.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
const DOMAIN_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// ------------------------------------------------------------------ dados que "vêm da loja" na demonstração

const STORE_ONLY_PRODUCTS = [
  { sku: "MEIA-CANO-ALTO", name: "Meia Cano Alto (par)", category: "Acessórios", priceCents: 2990, costCents: 1150, quantity: 40, minQuantity: 10 },
  { sku: "TOP-FIT-M", name: "Top Fitness – M", category: "Vestuário", priceCents: 7990, costCents: 3200, quantity: 12, minQuantity: 4 },
  { sku: "SQUEEZE-500", name: "Squeeze 500 ml", category: "Acessórios", priceCents: 3490, costCents: 1290, quantity: 25, minQuantity: 5 },
];
/** Plataformas que guardam o custo do produto (o WooCommerce não tem esse campo sem extensão). */
const SENDS_COST = new Set<StorePlatform>(["NUVEMSHOP", "SHOPIFY", "TRAY", "LOJA_INTEGRADA", "VTEX"]);
/** Pedidos antigos que a loja "devolve" na demonstração (últimos 12 meses). */
const HISTORY_ORDERS = 36;
/** SKUs que existem no Jett mas ainda não estão à venda na loja. */
const ONLY_IN_JETT = new Set(["BONE-ABA", "SERV-01"]);
/** Diferença de saldo encontrada na primeira conferência (loja = saldo do Jett + delta). */
const STOCK_DIFF: Record<string, number> = { "RUN-PRO-42": 2, "DRY-M": -1 };

const STORE_CUSTOMERS = [
  { name: "Mariana F.", email: "mariana@example.com", phone: null, news: true },
  { name: "Juliana P.", email: "juliana@example.com", phone: null, news: false },
  { name: "Beatriz Nogueira", email: "beatriz.n@example.com", phone: "(11) 98888-1020", news: true },
  { name: "Pedro Henrique A.", email: "pedro.ha@example.com", phone: null, news: false },
  { name: "Larissa M.", email: "larissa.m@example.com", phone: "(21) 97777-3040", news: true },
];
const NEW_BUYERS = [
  { name: "Thiago R.", email: "thiago.r@example.com", news: true },
  { name: "Camila S.", email: "camila.s@example.com", news: false },
  { name: "Renato V.", email: "renato.v@example.com", news: true },
  { name: "Fernanda O.", email: "fernanda.o@example.com", news: false },
];

const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

function ensureCustomer(s: MockState, l: MStoreLink, c: { name: string; email: string; phone?: string | null; news: boolean }): { customer: MCustomer; created: boolean } {
  const email = c.email.toLowerCase();
  const found = s.customers.find((x) => x.email?.toLowerCase() === email);
  if (found) {
    if (!l.customerIds.includes(found.id)) l.customerIds.push(found.id);
    if (!found.manualTags.includes("Loja virtual")) found.manualTags.push("Loja virtual");
    return { customer: found, created: false };
  }
  const n: MCustomer = { id: uid("cli"), name: c.name, type: "PF", email, phone: c.phone ?? null, preferredChannel: "EMAIL", marketingAllowed: c.news, manualTags: ["Loja virtual"], createdAt: today(s), notes: `Cadastro vindo da loja virtual (${STORE_PLATFORMS[l.platform].name}).${c.news ? " Aceitou receber novidades na loja." : ""}` };
  s.customers.unshift(n);
  l.customerIds.push(n.id);
  audit(s, "cliente.criar", `Cliente ${n.name}`, "Importado da loja virtual", "SYSTEM");
  return { customer: n, created: true };
}

/** Último custo conhecido do produto (para acertos de saldo não ficarem sem custo). */
function lastCost(s: MockState, productId: string): number | null {
  const lots = s.lots.filter((x) => x.productId === productId && x.unitCostCents !== null);
  return lots.length ? lots.reduce((a, b) => (`${a.receivedAt ?? ""}${a.createdAt}` >= `${b.receivedAt ?? ""}${b.createdAt}` ? a : b)).unitCostCents : null;
}

/** Coloca o saldo do Jett igual ao da loja (quando a loja é quem manda no estoque). */
function setJettBalance(s: MockState, p: MProduct, target: number, reason: string) {
  const delta = target - p.quantity;
  if (!delta) return;
  const wh = s.warehouses[0].id;
  if (delta > 0) {
    addLot(s, { productId: p.id, warehouseId: wh, quantity: delta, unitCostCents: lastCost(s, p.id), receivedAt: today(s), sourceType: "IMPORT", reason, movementType: "ADJUSTMENT_IN" });
  } else {
    const takes = consumeFifo(s, p.id, null, -delta);
    for (const t of takes) s.movements.unshift({ id: uid("mov"), productId: p.id, lotId: t.lotId, warehouseId: t.warehouseId, type: "ADJUSTMENT_OUT", quantityDelta: -t.quantity, reason, actor: "Integração com a loja", at: nowIso() });
  }
}

// ------------------------------------------------------------------ conectar

export type ConnectSummary = { linked: number; created: number; costFilled: number; onlyJett: number; stockFixed: number; customersNew: number; customersLinked: number; history: number; historyCents: number };

export function validateStoreFields(platform: StorePlatform, fields: Record<string, string>) {
  const info = STORE_PLATFORMS[platform] ?? fail("Escolha a plataforma da loja.");
  for (const f of info.fields) if (!(fields[f.key] ?? "").trim()) fail(`Preencha: ${f.label}.`);
  if (fields.storeUrl !== undefined && info.fields.some((f) => f.key === "storeUrl")) {
    const u = cleanUrl(fields.storeUrl);
    if (!DOMAIN_RE.test(u)) fail("Endereço da loja inválido. Exemplo: www.sualoja.com.br");
    if (platform === "SHOPIFY" && !u.endsWith(".myshopify.com")) fail("No Shopify, use o endereço que termina em .myshopify.com (aparece em Configurações → Domínios).");
  }
  if (platform === "WOOCOMMERCE") {
    if (!fields.consumerKey.trim().startsWith("ck_")) fail("A chave do cliente do WooCommerce começa com ck_. Confira se copiou a chave certa.");
    if (!fields.consumerSecret.trim().startsWith("cs_")) fail("O segredo do cliente do WooCommerce começa com cs_. Confira se copiou o segredo certo.");
  }
  if (platform === "VTEX" && !/^[a-z0-9-]{2,40}$/i.test(fields.account.trim())) fail("Nome da conta VTEX inválido: use só letras, números e hífen.");
  for (const f of info.fields) if (f.secret && fields[f.key].trim().length < 8) fail(`${f.label} parece incompleta. Copie de novo do painel da loja.`);
}

export function connectStore(s: MockState, i: { platform: StorePlatform; fields: Record<string, string>; options: StoreOptions }): ConnectSummary {
  assertCan(s, "settings:write", "Somente administradores e gestores conectam a loja virtual.");
  if (s.storeLink) fail("Já existe uma loja conectada. Desconecte antes de trocar de plataforma.");
  validateStoreFields(i.platform, i.fields);
  const info = STORE_PLATFORMS[i.platform];
  const company = s.settings.company.displayName || s.org.name;
  const url = i.fields.storeUrl ? cleanUrl(i.fields.storeUrl) : i.platform === "VTEX" ? `${i.fields.account.trim().toLowerCase()}.vtexcommercestable.com.br` : `${company.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "")}.lojavirtual.example`;
  const secret = info.fields.filter((f) => f.secret).map((f) => i.fields[f.key].trim()).at(-1);
  const l: MStoreLink = {
    platform: i.platform,
    storeName: company,
    storeUrl: url,
    status: "CONECTADA",
    connectedAt: nowIso(),
    connectedBy: me(s).name,
    credentialHint: secret ? tail(secret) : info.auth === "OAUTH" ? "Autorizado na plataforma" : null,
    api: info.auth === "API" ? { endpoint: `https://app.jett.com.br/api/lojas/${uid("lj").slice(3, 11)}/pedidos`, tokenHint: tail(uid("tk")) } : null,
    options: { ...i.options },
    products: [],
    orders: [],
    customerIds: [],
    lastSyncAt: nowIso(),
    nextExternalOrder: 10231,
    log: [],
  };
  s.storeLink = l;
  log(l, "CONEXAO", `Loja ${url} conectada (${info.name}) por ${me(s).name}.`);
  const sum = initialImport(s, l);
  audit(s, "loja.conectar", `Loja virtual ${info.name}`, `${url} — ${sum.linked + sum.created} produtos, ${sum.customersNew + sum.customersLinked} clientes`);
  notify(s, "LOJA", "Loja virtual conectada", `${info.name}: ${sum.linked + sum.created} produtos e ${sum.customersNew + sum.customersLinked} clientes sincronizados.`, `${B}/configuracoes?tab=integracoes`);
  return sum;
}

function initialImport(s: MockState, l: MStoreLink): ConnectSummary {
  const sum: ConnectSummary = { linked: 0, created: 0, costFilled: 0, onlyJett: 0, stockFixed: 0, customersNew: 0, customersLinked: 0, history: 0, historyCents: 0 };
  const o = l.options;
  let ext = 4100;
  if (o.catalog) {
    for (const p of s.products) {
      if (!p.active) continue;
      if (ONLY_IN_JETT.has(p.sku)) {
        sum.onlyJett++;
        continue;
      }
      l.products.push({ productId: p.id, externalId: `${ext++}` });
      sum.linked++;
    }
    for (const sp of STORE_ONLY_PRODUCTS) {
      if (s.products.some((p) => p.sku === sp.sku)) continue;
      const p: MProduct = { id: uid("prd"), sku: sp.sku, name: sp.name, baseName: null, variant: null, category: sp.category, description: `${sp.name} — trazido da loja virtual.`, priceCents: sp.priceCents, tracksStock: true, quantity: 0, minQuantity: sp.minQuantity, active: true };
      s.products.push(p);
      const cost = SENDS_COST.has(l.platform) ? sp.costCents : null;
      if (cost !== null) sum.costFilled++;
      addLot(s, { productId: p.id, warehouseId: s.warehouses[0].id, quantity: sp.quantity, unitCostCents: cost, receivedAt: today(s), sourceType: "IMPORT", reason: cost !== null ? "Saldo e custo trazidos da loja virtual" : "Saldo trazido da loja virtual (custo a informar)", movementType: "IMPORT" });
      l.products.push({ productId: p.id, externalId: `${ext++}` });
      sum.created++;
      audit(s, "produto.criar", `Produto ${p.sku}`, "Importado da loja virtual", "SYSTEM");
    }
    log(l, "CATALOGO", `${sum.linked} produtos ligados pelo SKU e ${sum.created} criados no Jett a partir da loja${sum.costFilled ? `, com preço e custo` : ""}.${sum.onlyJett ? ` ${sum.onlyJett} existem só no Jett e podem ser publicados na loja.` : ""}`, true, `${B}/inventario?tab=produtos`);
    const noCost = sum.created - sum.costFilled;
    if (noCost) log(l, "AVISO", `${noCost} produtos vieram sem custo de compra: ${l.platform === "WOOCOMMERCE" ? "o WooCommerce não guarda o custo" : "a loja não informa o custo"}. Informe em Estoque para o lucro sair certo.`, false, `${B}/inventario?tab=produtos`);
  }
  if (o.stock && o.catalog) {
    const diffs: string[] = [];
    for (const [sku, d] of Object.entries(STOCK_DIFF)) {
      const p = s.products.find((x) => x.sku === sku);
      if (!p || !l.products.some((x) => x.productId === p.id)) continue;
      const storeQty = Math.max(0, p.quantity + d);
      if (o.stockSource !== "LOJA") diffs.push(`${sku}: loja tinha ${storeQty}, agora ${p.quantity}`);
      else {
        diffs.push(`${sku}: Jett tinha ${p.quantity}, agora ${storeQty}`);
        setJettBalance(s, p, storeQty, "Saldo igualado ao da loja virtual na conexão");
      }
      sum.stockFixed++;
    }
    log(l, "ESTOQUE", diffs.length ? `Saldos conferidos. ${diffs.length} diferença(s) corrigida(s) ${o.stockSource !== "LOJA" ? "na loja" : "no Jett"} — ${diffs.join("; ")}.` : "Saldos conferidos: loja e Jett iguais.");
  }
  if (o.customers) {
    for (const c of STORE_CUSTOMERS) {
      const r = ensureCustomer(s, l, c);
      if (r.created) sum.customersNew++;
      else sum.customersLinked++;
    }
    log(l, "CLIENTE", `${sum.customersNew} clientes novos e ${sum.customersLinked} juntados com cadastros que já existiam (mesmo e-mail). Permissão de marketing respeitada como na loja.`, true, `${B}/crm`);
  }
  if (o.orders && o.history) {
    const h = importHistory(s, l);
    sum.history = h.count;
    sum.historyCents = h.cents;
  }
  if (o.orders) log(l, "PEDIDO", "A partir de agora, cada pedido pago na loja entra em Vendas sozinho.");
  if (o.chat) chatLog(s, l);
  return sum;
}

function chatLog(s: MockState, l: MStoreLink) {
  const open = s.real?.chat.enabled ?? false;
  if (open) log(l, "CHAT", "Botão do chat com a IA instalado nas páginas da loja.");
  else log(l, "CHAT", "O chat do site está fechado. Abra em Integrações → Chat do site para o botão aparecer na loja.", false, `${B}/configuracoes?tab=integracoes`);
}

/**
 * Traz os pedidos pagos dos últimos 12 meses como histórico: entram em Vendas já concluídos e recebidos,
 * contam para relatórios, clientes e avisos de estoque, mas NÃO baixam estoque (o saldo da loja já desconta essas vendas).
 */
function importHistory(s: MockState, l: MStoreLink): { count: number; cents: number } {
  if (l.historyImported) return { count: 0, cents: 0 };
  const linked = new Set(l.products.map((x) => x.productId));
  const prods = s.products.filter((p) => p.active && p.tracksStock && p.priceCents > 0 && linked.has(p.id));
  if (!prods.length) return { count: 0, cents: 0 };
  const buyers = l.customerIds.length ? l.customerIds : [];
  const ref = today(s);
  const name = STORE_PLATFORMS[l.platform].name;
  const auditBefore = s.audit.slice();
  // datas espalhadas entre 15 e 365 dias atrás, da mais antiga para a mais recente
  const days = Array.from({ length: HISTORY_ORDERS }, () => 15 + Math.floor(Math.random() * 351)).sort((a, b) => b - a);
  // a numeração da loja na demonstração começa em 10231 na conexão: os antigos vêm logo antes
  let extNumber = 10231 - HISTORY_ORDERS;
  let cents = 0;
  const created: MOrder[] = [];
  for (const back of days) {
    const date = addDays(ref, -back);
    const at = `${date}T${String(12 + Math.floor(Math.random() * 9)).padStart(2, "0")}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}:00.000Z`;
    const first = pick(prods);
    const items = [{ productId: first.id, quantity: Math.random() < 0.25 ? 2 : 1, unitPriceCents: first.priceCents }];
    const others = prods.filter((p) => p.id !== first.id);
    if (others.length && Math.random() < 0.35) {
      const p = pick(others);
      items.push({ productId: p.id, quantity: 1, unitPriceCents: p.priceCents });
    }
    const customerId = buyers.length && Math.random() < 0.8 ? pick(buyers) : null;
    const ext = `#${extNumber++}`;
    const { order } = createOrder(s, { customerId, channel: "LOJA_VIRTUAL", warehouseId: s.warehouses[0].id, paymentMethod: pick(["PIX", "CARTAO_CREDITO", "PIX", "BOLETO"]), receiptTracking: "TRACKED", items, discountPct: 0, createdAtIso: at });
    order.status = "CONFIRMED";
    order.confirmedAt = at;
    order.fulfillment = "CONCLUIDO";
    order.createdBy = `Loja virtual (${name} ${ext})`;
    order.history.push({ at, from: null, to: "CONCLUIDO", by: "Integração com a loja", note: `Pedido ${ext} da loja virtual, trazido como histórico (o estoque não foi mexido)` });
    order.receipts.push({ id: uid("rec"), at: date, amountCents: order.totalCents, note: "Pago na loja virtual" });
    l.orders.push({ orderId: order.id, externalRef: ext, historical: true });
    cents += order.totalCents;
    created.push(order);
  }
  // lista de vendas continua da mais nova para a mais antiga
  s.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // um registro só na auditoria, em vez de um por pedido
  s.audit.length = 0;
  s.audit.push(...auditBefore);
  l.historyImported = true;
  audit(s, "loja.historico", "Loja virtual", `${created.length} pedidos dos últimos 12 meses (${formatBRL(cents)}) trazidos como histórico`, "SYSTEM");
  log(l, "PEDIDO", `${created.length} vendas dos últimos 12 meses trazidas como histórico (${formatBRL(cents)}). Já contam nos relatórios, no histórico de cada cliente e no ritmo de venda dos avisos de estoque. O estoque não foi mexido: o saldo da loja já desconta essas vendas.`, true, `${B}/vendas`);
  return { count: created.length, cents };
}

// ------------------------------------------------------------------ ajustes

const STOCK_SOURCE_LOG: Record<StoreOptions["stockSource"], string> = {
  AMBOS: "Estoque nos dois sentidos: o que muda no Jett vai para a loja, e o ajuste feito direto na loja vem para o Jett.",
  JETT: "O Jett passa a mandar no estoque: o saldo daqui é enviado para a loja.",
  LOJA: "A loja passa a mandar no estoque: o saldo da loja é copiado para o Jett.",
};

export function setStoreOptions(s: MockState, patch: Partial<StoreOptions>) {
  assertCan(s, "settings:write", "Somente administradores e gestores alteram a integração.");
  const l = link(s);
  const before = { ...l.options };
  Object.assign(l.options, patch);
  const changed = STORE_OPTION_INFO.filter((x) => before[x.key] !== l.options[x.key]);
  for (const x of changed) log(l, "CONEXAO", `${x.label}: ${l.options[x.key] ? "ligado" : "desligado"} por ${me(s).name}.`);
  if (before.stockSource !== l.options.stockSource) log(l, "ESTOQUE", STOCK_SOURCE_LOG[l.options.stockSource]);
  if (patch.chat && !before.chat) chatLog(s, l);
  if (l.options.history && l.options.orders && !l.historyImported) importHistory(s, l);
  audit(s, "loja.opcoes", "Loja virtual", changed.map((x) => `${x.label}: ${l.options[x.key] ? "sim" : "não"}`).join(", ") || "estoque");
}

export function setStorePaused(s: MockState, paused: boolean) {
  assertCan(s, "settings:write", "Somente administradores e gestores alteram a integração.");
  const l = link(s);
  l.status = paused ? "PAUSADA" : "CONECTADA";
  log(l, "CONEXAO", paused ? `Sincronização pausada por ${me(s).name}. A loja continua vendendo; nada é trocado até retomar.` : `Sincronização retomada por ${me(s).name}.`, !paused);
  if (!paused) syncStore(s, true);
  audit(s, paused ? "loja.pausar" : "loja.retomar", "Loja virtual", l.storeUrl);
}

export function disconnectStore(s: MockState) {
  assertCan(s, "settings:write", "Somente administradores e gestores desconectam a loja virtual.");
  const l = link(s);
  audit(s, "loja.desconectar", `Loja virtual ${STORE_PLATFORMS[l.platform].name}`, `${l.storeUrl} — produtos, clientes e vendas já trazidos continuam no Jett`);
  s.storeLink = undefined;
}

/** Confere tudo de novo com a loja. Na demonstração loja e Jett já ficam iguais a cada movimento. */
export function syncStore(s: MockState, silent = false) {
  const l = active(s);
  l.lastSyncAt = nowIso();
  const linked = l.products.length;
  const onlyJett = productsOnlyInJett(s).length;
  if (!silent || linked) log(l, "ESTOQUE", `Conferência completa: ${linked} produtos com estoque e preço iguais na loja e no Jett.${onlyJett ? ` ${onlyJett} ainda só no Jett.` : ""}`);
  return { linked, onlyJett };
}

export function productsOnlyInJett(s: MockState) {
  const l = s.storeLink;
  if (!l) return [];
  const linked = new Set(l.products.map((x) => x.productId));
  return s.products.filter((p) => p.active && !linked.has(p.id));
}

export function publishToStore(s: MockState, productIds: string[]) {
  assertCan(s, "inventory:write", "Seu perfil não pode publicar produtos na loja.");
  const l = active(s);
  if (!l.options.catalog) fail("Ligue “Produtos e preços” para publicar produtos na loja.");
  if (!productIds.length) fail("Escolha ao menos um produto.");
  let ext = 4100 + l.products.length + 50;
  const names: string[] = [];
  for (const id of productIds) {
    const p = s.products.find((x) => x.id === id);
    if (!p || l.products.some((x) => x.productId === id)) continue;
    l.products.push({ productId: id, externalId: `${ext++}` });
    names.push(p.sku);
  }
  log(l, "CATALOGO", `Publicados na loja: ${names.join(", ")}. Aparecem como rascunho na loja para revisar fotos e descrição.`);
  audit(s, "loja.publicar", "Loja virtual", names.join(", "));
  return names.length;
}

// ------------------------------------------------------------------ eventos vindos da loja (simulados)

/** Comprador do pedido simulado: às vezes alguém novo (vira cliente), às vezes quem já comprou. */
function pickBuyer(s: MockState, l: MStoreLink): { customerId: string | null; newCustomer: boolean } {
  if (!l.options.customers) return { customerId: null, newCustomer: false };
  const known = l.customerIds.map((id) => s.customers.find((c) => c.id === id)).filter(Boolean) as MCustomer[];
  const fresh = NEW_BUYERS.filter((b) => !s.customers.some((c) => c.email === b.email));
  if (fresh.length && (Math.random() < 0.5 || !known.length)) {
    const r = ensureCustomer(s, l, pick(fresh));
    return { customerId: r.customer.id, newCustomer: r.created };
  }
  return { customerId: known.length ? pick(known).id : null, newCustomer: false };
}

/**
 * Pedido pago na loja → venda confirmada no Jett, sem ninguém digitar nada.
 * Se o Jett tem menos saldo do que a loja vendeu, a venda entra mesmo assim: o saldo é acertado
 * (a peça saiu de verdade) e a equipe recebe um aviso para conferir.
 */
function ingestStoreOrder(s: MockState, l: MStoreLink, i: { warehouseId: string; items: { productId: string; quantity: number }[]; customerId: string | null; newCustomer: boolean }) {
  const fixes: string[] = [];
  for (const it of i.items) {
    const p = s.products.find((x) => x.id === it.productId)!;
    if (!p.tracksStock) continue;
    const have = s.lots.filter((lt) => lt.productId === p.id && lt.warehouseId === i.warehouseId).reduce((a, lt) => a + lt.quantityRemaining, 0);
    if (have >= it.quantity) continue;
    addLot(s, { productId: p.id, warehouseId: i.warehouseId, quantity: it.quantity - have, unitCostCents: lastCost(s, p.id), receivedAt: today(s), sourceType: "ADJUSTMENT", reason: `Acerto automático: a loja vendeu ${it.quantity} e o Jett tinha ${have}`, movementType: "ADJUSTMENT_IN" });
    s.movements[0].actor = "Integração com a loja";
    fixes.push(`${p.sku} (loja vendeu ${it.quantity}, Jett tinha ${have})`);
  }
  const method = pick(["PIX", "CARTAO_CREDITO", "PIX", "BOLETO"]);
  const ref = `#${l.nextExternalOrder++}`;
  const { order } = createOrder(s, { customerId: i.customerId, channel: "LOJA_VIRTUAL", warehouseId: i.warehouseId, paymentMethod: method, receiptTracking: "TRACKED", items: i.items, discountPct: 0 });
  order.createdBy = `Loja virtual (${STORE_PLATFORMS[l.platform].name} ${ref})`;
  confirmOrder(s, order.id);
  order.history[order.history.length - 1].by = "Integração com a loja";
  order.history[order.history.length - 1].note = `Pedido ${ref} pago na loja virtual`;
  registerReceipt(s, order.id, order.totalCents, today(s));
  l.orders.push({ orderId: order.id, externalRef: ref });
  const who = i.customerId ? s.customers.find((c) => c.id === i.customerId)!.name : "comprador sem cadastro";
  log(l, "PEDIDO", `Pedido ${ref} de ${who}${i.newCustomer ? " (cliente novo)" : ""} — ${order.items.map((it) => `${it.quantity}× ${it.sku}`).join(", ")} — ${formatBRL(order.totalCents)} pago. Virou a venda #${order.number}, estoque baixado${l.options.stock ? " e saldo atualizado na loja" : ""}.`, true, `${B}/vendas/${order.id}`);
  notify(s, "LOJA", `Novo pedido da loja virtual ${ref}`, `${who} — ${formatBRL(order.totalCents)}`, `${B}/vendas/${order.id}`);
  if (fixes.length) {
    const first = s.products.find((x) => x.id === i.items[0].productId)!;
    log(l, "AVISO", `Pedido ${ref} vendeu mais do que o Jett tinha em estoque: ${fixes.join("; ")}. A venda entrou mesmo assim e o saldo foi acertado. Vale contar a prateleira desse produto para ver por que estava diferente.`, false, `${B}/inventario/sku/${first.id}`);
    notify(s, "LOJA", `Saldo acertado pelo pedido ${ref}`, `A loja vendeu ${fixes.join("; ")}. Confira a contagem.`, `${B}/inventario/sku/${first.id}`);
  }
  return order;
}

export function simulateStoreOrder(s: MockState) {
  const l = active(s);
  if (!l.options.orders) fail("Ligue “Pedidos” para receber os pedidos da loja.");
  const linked = new Set(l.products.map((x) => x.productId));
  // estoque por depósito (o pedido sai de um depósito só)
  const options = s.warehouses
    .map((w) => ({
      w,
      prods: s.products.filter((p) => p.active && p.tracksStock && linked.has(p.id) && s.lots.some((lt) => lt.productId === p.id && lt.warehouseId === w.id && lt.quantityRemaining >= 2)),
    }))
    .filter((x) => x.prods.length);
  if (!options.length) fail("Nenhum produto da loja tem estoque para vender agora.");
  const { w, prods } = pick(options);
  const first = pick(prods);
  const items = [{ productId: first.id, quantity: Math.random() < 0.3 ? 2 : 1 }];
  const second = prods.filter((p) => p.id !== first.id);
  if (second.length && Math.random() < 0.45) items.push({ productId: pick(second).id, quantity: 1 });
  return ingestStoreOrder(s, l, { warehouseId: w.id, items, ...pickBuyer(s, l) });
}

/** Alguém corrigiu o estoque direto no painel da loja (contagem, peça avariada, mercadoria lançada lá). */
export function simulateStoreStockEdit(s: MockState) {
  const l = active(s);
  if (!l.options.stock) fail("Ligue “Estoque” para trocar saldos com a loja.");
  const linked = new Set(l.products.map((x) => x.productId));
  const prods = s.products.filter((p) => p.active && p.tracksStock && linked.has(p.id));
  if (!prods.length) fail("Nenhum produto da loja controla estoque.");
  const p = pick(prods);
  const delta = p.quantity > 2 && Math.random() < 0.5 ? -1 : 3;
  const storeQty = Math.max(0, p.quantity + delta);
  const why = delta > 0 ? `${delta} peças lançadas na loja` : "1 peça dada como avariada na loja";
  if (l.options.stockSource === "JETT") {
    log(l, "ESTOQUE", `${p.sku}: a loja mostrou ${storeQty} (${why}), mas o Jett manda no estoque e devolveu o saldo para ${p.quantity}. Para aceitar ajustes feitos na loja, escolha “Os dois” em Quem manda no estoque.`, false, `${B}/inventario/sku/${p.id}`);
    return { sku: p.sku, delta: 0, qty: p.quantity };
  }
  setJettBalance(s, p, storeQty, l.options.stockSource === "AMBOS" ? "Ajuste feito na loja virtual" : "Saldo igualado ao da loja virtual");
  log(l, "ESTOQUE", `Ajuste feito direto na loja trazido para o Jett: ${p.sku} ${delta > 0 ? "+" : ""}${delta} (${why}). Saldo agora ${p.quantity}, com o motivo no histórico do produto.`, true, `${B}/inventario/sku/${p.id}`);
  audit(s, "estoque.ajustar", `Produto ${p.sku}`, `${delta > 0 ? "+" : ""}${delta} — ajuste feito na loja virtual`, "SYSTEM");
  return { sku: p.sku, delta, qty: p.quantity };
}

/** A loja vende algo que, no Jett, tem menos saldo do que o vendido (alguém esqueceu de registrar uma entrada). */
export function simulateStoreOrderShort(s: MockState) {
  const l = active(s);
  if (!l.options.orders) fail("Ligue “Pedidos” para receber os pedidos da loja.");
  const linked = new Set(l.products.map((x) => x.productId));
  const w = s.warehouses[0];
  const prods = s.products.filter((p) => p.active && p.tracksStock && linked.has(p.id));
  if (!prods.length) fail("Nenhum produto da loja controla estoque.");
  const have = (p: MProduct) => s.lots.filter((lt) => lt.productId === p.id && lt.warehouseId === w.id).reduce((a, lt) => a + lt.quantityRemaining, 0);
  const p = [...prods].sort((a, b) => have(a) - have(b))[0];
  return ingestStoreOrder(s, l, { warehouseId: w.id, items: [{ productId: p.id, quantity: have(p) + 1 }], ...pickBuyer(s, l) });
}

/** Pedidos da loja que aconteceram depois da conexão (os do histórico não entram nos botões de simulação). */
function liveStoreOrders(s: MockState, l: MStoreLink) {
  return [...l.orders]
    .reverse()
    .filter((x) => !x.historical)
    .map((x) => ({ ext: x.externalRef, o: s.orders.find((y) => y.id === x.orderId) }))
    .filter((x): x is { ext: string; o: MOrder } => !!x.o && x.o.status === "CONFIRMED");
}

/** A loja marcou o pedido como enviado (com rastreio) ou entregue: a venda do Jett acompanha. */
export function simulateStoreShipment(s: MockState) {
  const l = active(s);
  if (!l.options.fulfillment) fail("Ligue “Status de entrega” para receber os envios marcados na loja.");
  const target = liveStoreOrders(s, l).find((x) => ["AGUARDANDO_PREPARACAO", "EM_PREPARACAO", "ENVIADO"].includes(x.o.fulfillment)) ?? fail("Nenhum pedido da loja esperando envio. Use “Cliente comprou na loja” primeiro.");
  const { o, ext } = target;
  if (o.fulfillment === "ENVIADO") {
    setFulfillment(s, o.id, "CONCLUIDO", "Entregue ao cliente (informado pela loja virtual)", { fromStore: true });
    log(l, "ENTREGA", `Pedido ${ext} entregue, segundo a loja. A venda #${o.number} foi concluída no Jett: a tarefa de pós-venda e a pesquisa de satisfação já foram preparadas.`, true, `${B}/vendas/${o.id}`);
    return { o, step: "entregue" as const };
  }
  const code = `${pick(["AA", "QB", "NX", "OY"])}${String(100000000 + Math.floor(Math.random() * 899999999)).slice(0, 9)}BR`;
  setFulfillment(s, o.id, "ENVIADO", `Enviado pela loja virtual. Rastreio Correios ${code}`, { fromStore: true });
  log(l, "ENTREGA", `Pedido ${ext} marcado como enviado na loja, rastreio ${code}. A venda #${o.number} passou para “Enviado” no Jett, sem ninguém digitar nada.`, true, `${B}/vendas/${o.id}`);
  return { o, step: "enviado" as const };
}

/** Devolução ou reembolso de parte do pedido feito na loja: devolve a peça ao estoque e tira o valor do recebido. */
export function simulateStoreReturn(s: MockState) {
  const l = active(s);
  if (!l.options.cancellations) fail("Ligue “Cancelamentos e devoluções” para receber as devoluções da loja.");
  const open = liveStoreOrders(s, l)
    .map((x) => ({ ...x, it: [...x.o.items].filter((i) => i.quantity > i.returnedQuantity).sort((a, b) => b.quantity - b.returnedQuantity - (a.quantity - a.returnedQuantity))[0] }))
    .filter((x) => x.it);
  // prefere pedido com mais de uma peça (devolução parcial, o caso que o cancelamento não cobre)
  const target = open.find((x) => x.o.items.reduce((a, i) => a + i.quantity - i.returnedQuantity, 0) > 1) ?? open[0] ?? fail("Nenhum pedido da loja para devolver. Use “Cliente comprou na loja” primeiro.");
  const { o, ext, it } = target;
  const netBefore = orderNetTotal(o);
  registerReturn(s, { orderId: o.id, itemId: it!.id, quantity: 1, condition: "VENDAVEL", restock: true }, { fromStore: true });
  const refund = netBefore - orderNetTotal(o);
  if (refund > 0) o.receipts.push({ id: uid("rec"), at: today(s), amountCents: -refund, note: `Reembolso feito na loja virtual (pedido ${ext})` });
  const left = o.items.reduce((a, i) => a + i.quantity - i.returnedQuantity, 0);
  log(l, "CANCELAMENTO", `Devolução na loja: 1× ${it!.sku} do pedido ${ext}, reembolso de ${formatBRL(refund)}. Registrada na venda #${o.number}: a peça voltou ao estoque e o valor saiu do recebido.${left ? ` O resto do pedido (${left} peça${left === 1 ? "" : "s"}) continua vendido.` : ""}`, true, `${B}/vendas/${o.id}`);
  notify(s, "LOJA", `Devolução na loja (pedido ${ext})`, `1× ${it!.sku} — ${formatBRL(refund)} reembolsado. Estoque e venda #${o.number} atualizados.`, `${B}/vendas/${o.id}`);
  return { o, refund };
}

export function simulateStoreCancel(s: MockState) {
  const l = active(s);
  if (!l.options.cancellations) fail("Ligue “Cancelamentos” para receber os cancelamentos da loja.");
  const target = [...l.orders].reverse().find((x) => {
    if (x.historical) return false;
    const o = s.orders.find((y) => y.id === x.orderId);
    return o && o.status === "CONFIRMED" && o.fulfillment !== "CONCLUIDO" && !o.items.some((it) => it.returnedQuantity > 0);
  }) ?? fail("Nenhum pedido da loja pode ser cancelado agora. Use “Cliente comprou na loja” primeiro.");
  const o = s.orders.find((y) => y.id === target.orderId)!;
  cancelOrder(s, o.id, `Cancelado na loja virtual (${target.externalRef})`, { system: true });
  log(l, "CANCELAMENTO", `Pedido ${target.externalRef} cancelado na loja. A venda #${o.number} foi cancelada e ${o.items.filter((i) => i.tracksStock).reduce((a, i) => a + i.quantity, 0)} peça(s) voltaram para o estoque.`, true, `${B}/vendas/${o.id}`);
  notify(s, "LOJA", `Pedido ${target.externalRef} cancelado na loja`, `Venda #${o.number} cancelada no Jett; estoque devolvido.`, `${B}/vendas/${o.id}`);
  return o;
}

export function simulateAbandonedCart(s: MockState) {
  const l = active(s);
  if (!l.options.carts) fail("Ligue “Carrinhos abandonados” para receber os carrinhos da loja.");
  const pool = (l.customerIds.length ? l.customerIds : s.customers.map((c) => c.id)).map((id) => s.customers.find((c) => c.id === id)).filter((c): c is MCustomer => !!c?.email);
  if (!pool.length) fail("Nenhum cliente com e-mail para associar ao carrinho.");
  const c = pick(pool);
  const linked = new Set(l.products.map((x) => x.productId));
  const prods = s.products.filter((p) => p.active && p.tracksStock && linked.has(p.id) && p.quantity > 0);
  if (!prods.length) fail("Nenhum produto da loja com estoque.");
  const p = pick(prods);
  const op = createOpportunity(s, { customerId: c.id, title: `Carrinho abandonado na loja: ${p.name}`, estimatedValueCents: p.priceCents });
  // o lembrete segue o modo escolhido em Automações (desligado, rascunho para aprovar ou automático com texto aprovado)
  const mail = cartReminder(s, c, p.name, p.priceCents);
  log(l, "CARRINHO", `${c.name} deixou ${p.name} (${formatBRL(p.priceCents)}) no carrinho. Virou oportunidade em Clientes.${mail}`, true, `${B}/crm?tab=oportunidades`);
  return op;
}

/** Chamado quando a equipe muda o status de entrega de um pedido que veio da loja. */
export function storeFulfillmentPushed(s: MockState, orderId: string, label: string) {
  const l = s.storeLink;
  if (!l || l.status !== "CONECTADA" || !l.options.fulfillment) return;
  const ext = l.orders.find((x) => x.orderId === orderId);
  if (!ext) return;
  log(l, "ENTREGA", `Pedido ${ext.externalRef}: status “${label}” enviado para a loja, que avisa o cliente.`, true, `${B}/vendas/${orderId}`);
}

export function storeOrderRef(s: MockState, orderId: string) {
  return s.storeLink?.orders.find((x) => x.orderId === orderId)?.externalRef ?? null;
}

export function storeStats(s: MockState) {
  const l = s.storeLink;
  if (!l) return null;
  const of = (historical: boolean) => l.orders.filter((x) => !!x.historical === historical).map((x) => s.orders.find((o) => o.id === x.orderId)).filter((o): o is MOrder => !!o && o.status === "CONFIRMED");
  const live = of(false);
  return {
    products: l.products.length,
    onlyJett: productsOnlyInJett(s).length,
    orders: live.length,
    revenueCents: live.reduce((a, o) => a + orderNetTotal(o), 0),
    historyOrders: of(true).length,
    customers: l.customerIds.length,
  };
}
