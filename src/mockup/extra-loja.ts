import { B } from "./base";
/**
 * Demonstração da conexão com a loja virtual da empresa (Nuvemshop, Shopify, Tray, Loja Integrada,
 * WooCommerce, VTEX ou qualquer outra plataforma/site próprio pela API do Jett).
 *
 * Tudo é simulado e fica só neste navegador: nenhuma plataforma é chamada e nenhuma chave é guardada
 * (só os 4 últimos caracteres, para mostrar qual foi usada). O estado fica em `state.storeLink`,
 * criado na primeira conexão (não exige limpar os dados da demonstração).
 */
import type { MCustomer, MProduct, MockState } from "./types";
import { MockError, addLot, assertCan, audit, cancelOrder, confirmOrder, consumeFifo, createEmail, createOrder, me, notify, nowIso, registerReceipt, today, uid } from "./logic";
import { createOpportunity } from "./extra-vendas-crm";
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
  stockSource: "JETT" | "LOJA";
  orders: boolean;
  customers: boolean;
  fulfillment: boolean;
  cancellations: boolean;
  carts: boolean;
  chat: boolean;
};
export type StoreOptionKey = Exclude<keyof StoreOptions, "stockSource">;

export const DEFAULT_STORE_OPTIONS: StoreOptions = { catalog: true, stock: true, stockSource: "JETT", orders: true, customers: true, fulfillment: true, cancellations: true, carts: true, chat: true };

export const STORE_OPTION_INFO: { key: StoreOptionKey; label: string; desc: string; where: string }[] = [
  { key: "catalog", label: "Produtos", desc: "Produtos da loja entram no Jett, ligados pelo SKU. Os que só existem na loja são criados aqui com o preço da loja.", where: "Estoque" },
  { key: "stock", label: "Estoque", desc: "Cada venda, compra recebida, devolução ou ajuste atualiza o saldo na loja na hora, para não vender o que acabou.", where: "Estoque" },
  { key: "orders", label: "Pedidos", desc: "Cada pedido pago na loja entra em Vendas: baixa o estoque, registra o recebimento e prepara o e-mail de confirmação.", where: "Vendas" },
  { key: "customers", label: "Clientes", desc: "Quem compra ou se cadastra na loja entra em Clientes. Se o e-mail já existe, junta no mesmo cadastro.", where: "Clientes" },
  { key: "fulfillment", label: "Status de entrega", desc: "Quando a equipe marca o pedido como enviado ou concluído no Jett, a loja avisa o cliente.", where: "Vendas" },
  { key: "cancellations", label: "Cancelamentos", desc: "Pedido cancelado na loja é cancelado no Jett e as peças voltam para o estoque.", where: "Vendas" },
  { key: "carts", label: "Carrinhos abandonados", desc: "Vira oportunidade em Clientes. Se o cliente aceitou receber novidades, a IA prepara um e-mail para a equipe aprovar.", where: "Clientes e E-mails" },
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
  orders: { orderId: string; externalRef: string }[];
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
  { sku: "MEIA-CANO-ALTO", name: "Meia Cano Alto (par)", category: "Acessórios", priceCents: 2990, quantity: 40, minQuantity: 10 },
  { sku: "TOP-FIT-M", name: "Top Fitness – M", category: "Vestuário", priceCents: 7990, quantity: 12, minQuantity: 4 },
  { sku: "SQUEEZE-500", name: "Squeeze 500 ml", category: "Acessórios", priceCents: 3490, quantity: 25, minQuantity: 5 },
];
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

/** Coloca o saldo do Jett igual ao da loja (quando a loja é quem manda no estoque). */
function setJettBalance(s: MockState, p: MProduct, target: number, reason: string) {
  const delta = target - p.quantity;
  if (!delta) return;
  const wh = s.warehouses[0].id;
  if (delta > 0) {
    addLot(s, { productId: p.id, warehouseId: wh, quantity: delta, unitCostCents: null, receivedAt: today(s), sourceType: "IMPORT", reason, movementType: "ADJUSTMENT_IN" });
  } else {
    const takes = consumeFifo(s, p.id, null, -delta);
    for (const t of takes) s.movements.unshift({ id: uid("mov"), productId: p.id, lotId: t.lotId, warehouseId: t.warehouseId, type: "ADJUSTMENT_OUT", quantityDelta: -t.quantity, reason, actor: "Integração com a loja", at: nowIso() });
  }
}

// ------------------------------------------------------------------ conectar

export type ConnectSummary = { linked: number; created: number; onlyJett: number; stockFixed: number; customersNew: number; customersLinked: number };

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
  const sum: ConnectSummary = { linked: 0, created: 0, onlyJett: 0, stockFixed: 0, customersNew: 0, customersLinked: 0 };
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
      addLot(s, { productId: p.id, warehouseId: s.warehouses[0].id, quantity: sp.quantity, unitCostCents: null, receivedAt: today(s), sourceType: "IMPORT", reason: "Saldo trazido da loja virtual (custo a informar)", movementType: "IMPORT" });
      l.products.push({ productId: p.id, externalId: `${ext++}` });
      sum.created++;
      audit(s, "produto.criar", `Produto ${p.sku}`, "Importado da loja virtual", "SYSTEM");
    }
    log(l, "CATALOGO", `${sum.linked} produtos ligados pelo SKU e ${sum.created} criados no Jett a partir da loja.${sum.onlyJett ? ` ${sum.onlyJett} existem só no Jett e podem ser publicados na loja.` : ""}`, true, `${B}/inventario?tab=produtos`);
    if (sum.created) log(l, "AVISO", `${sum.created} produtos vieram sem custo de compra. Informe o custo em Estoque para o lucro sair certo.`, false, `${B}/inventario?tab=produtos`);
  }
  if (o.stock && o.catalog) {
    const diffs: string[] = [];
    for (const [sku, d] of Object.entries(STOCK_DIFF)) {
      const p = s.products.find((x) => x.sku === sku);
      if (!p || !l.products.some((x) => x.productId === p.id)) continue;
      const storeQty = Math.max(0, p.quantity + d);
      if (o.stockSource === "JETT") diffs.push(`${sku}: loja tinha ${storeQty}, agora ${p.quantity}`);
      else {
        diffs.push(`${sku}: Jett tinha ${p.quantity}, agora ${storeQty}`);
        setJettBalance(s, p, storeQty, "Saldo igualado ao da loja virtual na conexão");
      }
      sum.stockFixed++;
    }
    log(l, "ESTOQUE", diffs.length ? `Saldos conferidos. ${diffs.length} diferença(s) corrigida(s) ${o.stockSource === "JETT" ? "na loja" : "no Jett"} — ${diffs.join("; ")}.` : "Saldos conferidos: loja e Jett iguais.");
  }
  if (o.customers) {
    for (const c of STORE_CUSTOMERS) {
      const r = ensureCustomer(s, l, c);
      if (r.created) sum.customersNew++;
      else sum.customersLinked++;
    }
    log(l, "CLIENTE", `${sum.customersNew} clientes novos e ${sum.customersLinked} juntados com cadastros que já existiam (mesmo e-mail). Permissão de marketing respeitada como na loja.`, true, `${B}/crm`);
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

// ------------------------------------------------------------------ ajustes

export function setStoreOptions(s: MockState, patch: Partial<StoreOptions>) {
  assertCan(s, "settings:write", "Somente administradores e gestores alteram a integração.");
  const l = link(s);
  const before = { ...l.options };
  Object.assign(l.options, patch);
  const changed = STORE_OPTION_INFO.filter((x) => before[x.key] !== l.options[x.key]);
  for (const x of changed) log(l, "CONEXAO", `${x.label}: ${l.options[x.key] ? "ligado" : "desligado"} por ${me(s).name}.`);
  if (before.stockSource !== l.options.stockSource) log(l, "ESTOQUE", l.options.stockSource === "JETT" ? "O Jett passa a mandar no estoque: o saldo daqui é enviado para a loja." : "A loja passa a mandar no estoque: o saldo da loja é copiado para o Jett.");
  if (patch.chat && !before.chat) chatLog(s, l);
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

  let customerId: string | null = null;
  let newCustomer = false;
  if (l.options.customers) {
    const known = l.customerIds.map((id) => s.customers.find((c) => c.id === id)).filter(Boolean) as MCustomer[];
    const fresh = NEW_BUYERS.filter((b) => !s.customers.some((c) => c.email === b.email));
    if (fresh.length && (Math.random() < 0.5 || !known.length)) {
      const r = ensureCustomer(s, l, pick(fresh));
      customerId = r.customer.id;
      newCustomer = r.created;
    } else if (known.length) customerId = pick(known).id;
  }

  const method = pick(["PIX", "CARTAO_CREDITO", "PIX", "BOLETO"]);
  const ref = `#${l.nextExternalOrder++}`;
  const { order } = createOrder(s, { customerId, channel: "LOJA_VIRTUAL", warehouseId: w.id, paymentMethod: method, receiptTracking: "TRACKED", items, discountPct: 0 });
  order.createdBy = `Loja virtual (${STORE_PLATFORMS[l.platform].name} ${ref})`;
  confirmOrder(s, order.id);
  order.history[order.history.length - 1].by = "Integração com a loja";
  order.history[order.history.length - 1].note = `Pedido ${ref} pago na loja virtual`;
  registerReceipt(s, order.id, order.totalCents, today(s));
  l.orders.push({ orderId: order.id, externalRef: ref });
  const who = customerId ? s.customers.find((c) => c.id === customerId)!.name : "comprador sem cadastro";
  log(l, "PEDIDO", `Pedido ${ref} de ${who}${newCustomer ? " (cliente novo)" : ""} — ${order.items.map((it) => `${it.quantity}× ${it.sku}`).join(", ")} — ${formatBRL(order.totalCents)} pago. Virou a venda #${order.number}, estoque baixado${l.options.stock ? " e saldo atualizado na loja" : ""}.`, true, `${B}/vendas/${order.id}`);
  notify(s, "LOJA", `Novo pedido da loja virtual ${ref}`, `${who} — ${formatBRL(order.totalCents)}`, `${B}/vendas/${order.id}`);
  return order;
}

export function simulateStoreCancel(s: MockState) {
  const l = active(s);
  if (!l.options.cancellations) fail("Ligue “Cancelamentos” para receber os cancelamentos da loja.");
  const target = [...l.orders].reverse().find((x) => {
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
  let mail = "";
  if (c.marketingAllowed) {
    createEmail(s, {
      customerId: c.id,
      orderId: null,
      type: "ACOMPANHAMENTO",
      subject: `${c.name.split(" ")[0]}, o ${p.name} ainda está no seu carrinho`,
      body: `Olá, ${c.name.split(" ")[0]}!\n\nVimos que você deixou o ${p.name} (${formatBRL(p.priceCents)}) no carrinho da nossa loja. Ainda temos em estoque.\n\nSe ficou alguma dúvida sobre tamanho, prazo ou troca, é só responder este e-mail.\n\n${s.settings.company.displayName || s.org.name}`,
      createdByAi: true,
    });
    mail = " A IA preparou um e-mail de lembrete; ele só sai depois de aprovado em E-mails.";
  } else mail = " Sem e-mail: o cliente não aceitou receber novidades. Ficou só a oportunidade.";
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
  const orders = l.orders.map((x) => s.orders.find((o) => o.id === x.orderId)).filter((o) => o && o.status === "CONFIRMED");
  return {
    products: l.products.length,
    onlyJett: productsOnlyInJett(s).length,
    orders: orders.length,
    revenueCents: orders.reduce((a, o) => a + (o?.totalCents ?? 0), 0),
    customers: l.customerIds.length,
  };
}
