/**
 * Loja Integrada simulada (API v1, https://api.awsli.com.br/v1, estilo Tastypie):
 * - "Authorization: chave_api <chave da loja> aplicacao <chave do app>".
 * - Listas { meta: { limit, offset, next: "/api/v1/...?limit=20&offset=20" | null, previous, total_count }, objects: [...] }.
 * - Referências entre recursos por URI ("/api/v1/produto/12"). Dinheiro em texto decimal ("299.90"); quantidades "2.000".
 * - Produto: "normal" | "atributo" (pai, não vendável, com filhos) | "atributo_opcao" (filho, com pai).
 * - Preço e estoque em recursos próprios: /v1/produto_preco/{id} { cheio, promocional, custo, sob_consulta } e
 *   /v1/produto_estoque/{id} { gerenciado, quantidade, situacao_em_estoque, situacao_sem_estoque }.
 *   TODO confirmar com loja real: o detalhe do produto (/v1/produto/{id}) NÃO traz preço nem estoque neste fake —
 *   não conseguimos ler a doc nova (api-docs.lojaintegrada.com.br só abre com JavaScript) e a antiga (Apiary) foi descontinuada.
 * - Pedido endereçado pelo número; situação { codigo, aprovado, cancelado, final }.
 * - Webhook: o token cadastrado volta em "Authorization: Bearer <token>". TODO confirmar com loja real: caminho do
 *   cadastro (/webhooks/v1/pedido) e o corpo enviado (seguimos o que o adaptador documenta: o pedido com situacao.situacao_alterada).
 * - Sem API de carrinho abandonado.
 */
import { connectWithKeys } from "@/server/stores/engine";
import { expect } from "vitest";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, nextId, runVirtualStoreSuite, type Handler, type VirtualStore } from "./virtual-store-helpers";

const APP_KEY = "li-app-key-do-jett";
const API_KEY = "li-chave-api-da-loja-0123456789";
const HOST = "api.awsli.com.br";

type Prod = { id: number; nome: string; sku: string; tipo: "normal" | "atributo" | "atributo_opcao"; ativo: boolean; pai: number | null; filhos: number[]; categoria: number | null };
type Price = { cheio: string; promocional: string | null; custo: string | null; sob_consulta: boolean };
type Stock = { gerenciado: boolean; quantidade: number; situacao_em_estoque: number; situacao_sem_estoque: number };
type Order = { numero: number; codigo: string; cliente: Record<string, unknown>; itens: { produto: number; pai: number | null; sku: string; nome: string; qtd: number; preco: string }[]; criado: string; modificado: string; envio: string | null };

const SITUACOES: Record<string, { id: number; nome: string; aprovado: boolean; cancelado: boolean; final: boolean }> = {
  aguardando_pagamento: { id: 2, nome: "Aguardando pagamento", aprovado: false, cancelado: false, final: false },
  pedido_pago: { id: 4, nome: "Pedido pago", aprovado: true, cancelado: false, final: false },
  pedido_enviado: { id: 11, nome: "Pedido enviado", aprovado: true, cancelado: false, final: false },
  pedido_entregue: { id: 14, nome: "Pedido entregue", aprovado: true, cancelado: false, final: true },
  pedido_cancelado: { id: 8, nome: "Pedido cancelado", aprovado: false, cancelado: true, final: true },
};
/** Datas da API sem fuso (horário de Brasília), com microssegundos. */
const liNow = (offsetMs = 0) => `${new Date(Date.now() - 3 * 3600_000 + offsetMs).toISOString().slice(0, 23)}456`;

function make(): VirtualStore {
  const prods: Prod[] = [
    { id: 401, nome: "Tênis Run Pro 42", sku: "RUN-PRO-42", tipo: "normal", ativo: true, pai: null, filhos: [], categoria: 3 },
    { id: 402, nome: "Camiseta Dry", sku: "DRY", tipo: "atributo", ativo: true, pai: null, filhos: [403, 404], categoria: 4 },
    { id: 403, nome: "Camiseta Dry", sku: "DRY-P", tipo: "atributo_opcao", ativo: true, pai: 402, filhos: [], categoria: null },
    { id: 404, nome: "Camiseta Dry", sku: "DRY-M", tipo: "atributo_opcao", ativo: true, pai: 402, filhos: [], categoria: null },
  ];
  const prices = new Map<number, Price>([
    [401, { cheio: "299.90", promocional: null, custo: "160.00", sob_consulta: false }],
    [402, { cheio: "89.90", promocional: null, custo: null, sob_consulta: false }],
    [403, { cheio: "89.90", promocional: null, custo: null, sob_consulta: false }],
    [404, { cheio: "89.90", promocional: "79.90", custo: null, sob_consulta: false }],
  ]);
  const stocks = new Map<number, Stock>([
    [401, { gerenciado: true, quantidade: 14, situacao_em_estoque: 0, situacao_sem_estoque: -1 }],
    [402, { gerenciado: false, quantidade: 0, situacao_em_estoque: 0, situacao_sem_estoque: -1 }],
    [403, { gerenciado: true, quantidade: 6, situacao_em_estoque: 0, situacao_sem_estoque: -1 }],
    [404, { gerenciado: true, quantidade: 4, situacao_em_estoque: 0, situacao_sem_estoque: -1 }],
  ]);
  const cats = [{ id: 3, nome: "Calçados" }, { id: 4, nome: "Roupas" }];
  const clientes = [{ id: 81, nome: "Cliente LI", email: "cliente.li@example.com", telefone_celular: "11999990000", resource_uri: "/api/v1/cliente/81" }];
  const orders = new Map<number, Order>();
  const hooks: { path: string; notifyUrl: string; token: string }[] = [];
  const bySku = (sku: string) => prods.find((p) => p.sku === sku)!;
  const uri = (t: string, id: number | null) => (id ? `/api/v1/${t}/${id}` : null);

  const api = new FakeApi("Loja Integrada");
  const authed =
    (h: Handler): Handler =>
    (r, m) => (r.headers.get("authorization") === `chave_api ${API_KEY} aplicacao ${APP_KEY}` ? h(r, m) : { status: 401, text: "" });
  const list = (r: { query: URLSearchParams; url: URL }, all: unknown[]) => {
    const limit = Number(r.query.get("limit") ?? 20);
    const offset = Number(r.query.get("offset") ?? 0);
    const q = new URLSearchParams(r.query);
    q.set("offset", String(offset + limit));
    return { json: { meta: { limit, offset, total_count: all.length, previous: null, next: offset + limit < all.length ? `/api${r.url.pathname}?${q}` : null }, objects: all.slice(offset, offset + limit) } };
  };
  const route = (method: string, path: string, h: Handler) => api.on(method, HOST, new RegExp(`^${path}$`), authed(h));
  const prodJson = (p: Prod) => ({
    id: p.id, nome: p.nome, sku: p.sku, tipo: p.tipo, ativo: p.ativo, bloqueado: false, removido: false, destaque: false, usado: false,
    pai: uri("produto", p.pai), filhos: p.filhos.map((f) => uri("produto", f)), categorias: p.categoria ? [uri("categoria", p.categoria)] : [],
    descricao_completa: "<p>Descrição</p>", apelido: p.sku.toLowerCase(), resource_uri: uri("produto", p.id), url: `https://www.lojali.com.br/${p.sku.toLowerCase()}`,
  });

  route("GET", "/v1/situacao/", (r) => list(r, Object.entries(SITUACOES).map(([codigo, s]) => ({ codigo, ...s, resource_uri: uri("situacao", s.id) }))));
  route("PUT", "/webhooks/v1/(pedido|produto)", (r, m) => {
    const b = r.json<{ notifyUrl: string; token: string }>();
    const found = hooks.find((h) => h.path === m[1]);
    if (found) Object.assign(found, b);
    else hooks.push({ path: m[1], ...b });
    return { json: { notifyUrl: b.notifyUrl } };
  });
  route("GET", "/v1/produto/", (r) => list(r, prods.map(prodJson)));
  route("GET", "/v1/produto/(\\d+)/", (_r, m) => {
    const p = prods.find((x) => x.id === Number(m[1]));
    return p ? { json: prodJson(p) } : { status: 404, text: "" };
  });
  route("GET", "/v1/categoria/set/([\\d;]+)/", (_r, m) => ({ json: { objects: cats.filter((c) => m[1].split(";").includes(String(c.id))).map((c) => ({ ...c, resource_uri: uri("categoria", c.id) })) } }));
  route("GET", "/v1/produto_preco/(\\d+)/", (_r, m) => {
    const p = prices.get(Number(m[1]));
    return p ? { json: { id: Number(m[1]), produto: uri("produto", Number(m[1])), resource_uri: uri("produto_preco", Number(m[1])), ...p } } : { status: 404, text: "" };
  });
  route("PUT", "/v1/produto_preco/(\\d+)/", (r, m) => {
    const p = prices.get(Number(m[1]));
    if (!p) return { status: 404, text: "" };
    const b = r.json<{ cheio: number; promocional: number | null; custo: number | null; sob_consulta: boolean }>();
    if (typeof b.cheio !== "number" || b.cheio <= 0) return { status: 400, json: { error: "cheio inválido" } };
    Object.assign(p, { cheio: b.cheio.toFixed(2), promocional: b.promocional === null ? null : Number(b.promocional).toFixed(2), custo: b.custo === null || b.custo === undefined ? p.custo : Number(b.custo).toFixed(2), sob_consulta: !!b.sob_consulta });
    return { json: { id: Number(m[1]), ...p } };
  });
  route("GET", "/v1/produto_estoque/(\\d+)/", (_r, m) => {
    const s = stocks.get(Number(m[1]));
    return s ? { json: { id: Number(m[1]), produto: uri("produto", Number(m[1])), resource_uri: uri("produto_estoque", Number(m[1])), reservado: 0, ...s } } : { status: 404, text: "" };
  });
  route("PUT", "/v1/produto_estoque/(\\d+)/", (r, m) => {
    const s = stocks.get(Number(m[1]));
    if (!s) return { status: 404, text: "" };
    const b = r.json<Partial<Stock>>();
    if (typeof b.quantidade !== "number") return { status: 400, json: { error: "quantidade obrigatória" } };
    Object.assign(s, b);
    return { json: { id: Number(m[1]), ...s } };
  });
  route("GET", "/v1/cliente/", (r) => list(r, clientes));
  route("GET", "/v1/pedido/search/", (r) => {
    // since_atualizado no horário de Brasília, sem fuso
    const since = r.query.get("since_atualizado");
    const all = [...orders.values()].filter((o) => !since || o.modificado.slice(0, 19) >= since);
    return list(r, all.map((o) => ({ numero: o.numero, situacao: situacao(o), data_criacao: o.criado, data_modificacao: o.modificado, valor_total: total(o), resource_uri: uri("pedido", o.numero) })));
  });
  route("GET", "/v1/pedido/(\\d+)/", (_r, m) => {
    const o = orders.get(Number(m[1]));
    return o ? { json: full(o) } : { status: 404, text: "" };
  });
  route("PUT", "/v1/situacao/pedido/(\\d+)/", (r, m) => {
    const o = orders.get(Number(m[1]));
    if (!o) return { status: 404, text: "" };
    const codigo = r.json<{ codigo: string }>().codigo;
    if (!SITUACOES[codigo]) return { status: 400, json: { error: "situação inválida" } };
    o.codigo = codigo;
    o.modificado = liNow(1000);
    return { json: { codigo } };
  });

  const situacao = (o: Order) => ({ codigo: o.codigo, ...SITUACOES[o.codigo], resource_uri: uri("situacao", SITUACOES[o.codigo].id) });
  const subtotal = (o: Order) => o.itens.reduce((s, i) => s + Math.round(Number(i.preco) * 100) * i.qtd, 0);
  const total = (o: Order) => ((subtotal(o) + 1500) / 100).toFixed(2);
  const full = (o: Order) => ({
    numero: o.numero, situacao: situacao(o), cliente: o.cliente, data_criacao: o.criado, data_modificacao: o.modificado,
    valor_subtotal: (subtotal(o) / 100).toFixed(2), valor_desconto: "0.00", valor_envio: "15.00", valor_total: total(o), peso_real: "0.500",
    itens: o.itens.map((i) => ({ id: nextId(), produto: uri("produto", i.produto), produto_pai: uri("produto", i.pai), sku: i.sku, nome: i.nome, quantidade: `${i.qtd}.000`, preco_venda: i.preco, preco_cheio: i.preco, tipo: i.pai ? "atributo_opcao" : "normal" })),
    pagamentos: [{ id: nextId(), forma_pagamento: { codigo: "pagali-pix", nome: "Pix" }, pagamento_tipo: "pix", valor: total(o) }],
    envios: [{ id: nextId(), objeto: o.envio, forma_envio: { codigo: "pac", nome: "PAC" } }],
    resource_uri: uri("pedido", o.numero),
  });
  const moveStock = (o: Order, sign: 1 | -1) => {
    for (const i of o.itens) {
      const s = stocks.get(i.produto)!;
      if (s.gerenciado) s.quantidade += sign * i.qtd;
    }
  };
  const webhook = (c: StoreConn, numero: string, token = c.webhookSecret) => {
    const rawBody = JSON.stringify({ ...full(orders.get(Number(numero))!), situacao: { ...situacao(orders.get(Number(numero))!), situacao_alterada: true } });
    return { headers: new Headers({ authorization: `Bearer ${token}`, "content-type": "application/json" }), rawBody, url: c.webhookUrl };
  };

  return {
    platform: "LOJA_INTEGRADA",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.li@example.com",
    apis: [api],
    env: { LOJA_INTEGRADA_APP_KEY: APP_KEY },
    async connect(fx) {
      await connectWithKeys(fx.admin, "LOJA_INTEGRADA", { storeUrl: "https://www.lojali.com.br/", apiKey: API_KEY });
    },
    afterConnectChecks(c) {
      expect(hooks.map((h) => h.path).sort()).toEqual(["pedido", "produto"]);
      expect(hooks.every((h) => h.notifyUrl === c.webhookUrl && h.token === c.webhookSecret)).toBe(true);
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const p = bySku(sku);
      const numero = 9000 + nextId();
      const price = prices.get(p.id)!;
      const o: Order = {
        numero, codigo: paid ? "pedido_pago" : "aguardando_pagamento",
        cliente: { id: nextId(), nome: name, email, telefone_celular: "11988887777", resource_uri: `/api/v1/cliente/${nextId()}` },
        itens: [{ produto: p.id, pai: p.pai, sku: p.sku, nome: p.nome, qtd: qty, preco: price.promocional ?? price.cheio }],
        criado: liNow(), modificado: liNow(), envio: null,
      };
      orders.set(numero, o);
      // TODO confirmar com loja real: a Loja Integrada baixa o estoque na criação do pedido e devolve ao cancelar
      moveStock(o, -1);
      return String(numero);
    },
    async payOrder(id) {
      const o = orders.get(Number(id))!;
      o.codigo = "pedido_pago";
      o.modificado = liNow(1000);
    },
    async cancelOrder(id) {
      const o = orders.get(Number(id))!;
      o.codigo = "pedido_cancelado";
      o.modificado = liNow(1000);
      moveStock(o, 1);
    },
    adjustStoreStock(sku, delta) {
      stocks.get(bySku(sku).id)!.quantidade += delta;
    },
    orderWebhook(c, id) {
      return webhook(c, id);
    },
    forgedWebhook(c, id) {
      return webhook(c, id, "token-errado");
    },
    storeStock(sku) {
      const s = stocks.get(bySku(sku).id)!;
      return s.gerenciado ? s.quantidade : null;
    },
    storePriceCents(sku) {
      const p = prices.get(bySku(sku).id)!;
      return Math.round(Number(p.promocional ?? p.cheio) * 100);
    },
    storeFulfillment(id) {
      const c = orders.get(Number(id))!.codigo;
      return c === "pedido_enviado" ? "ENVIADO" : c === "pedido_entregue" ? "ENTREGUE" : null;
    },
    caps: { paymentUrl: false, orderEmail: true, carts: false, fulfillment: true, price: true },
  };
}

runVirtualStoreSuite("Loja Integrada", make);
