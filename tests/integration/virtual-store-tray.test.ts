/**
 * Tray simulada a partir da documentação oficial (https://developers.tray.com.br/):
 * - Autorização: https://{loja}/auth.php?response_type=code&consumer_key=...&callback=... → retorno com code, api_address,
 *   store, adm_user, store_host. POST {api_address}/auth (consumer_key, consumer_secret, code) → access_token,
 *   refresh_token, date_expiration_access_token ("aaaa-mm-dd hh:mm:ss", sem fuso), api_host, store_id.
 * - Chamadas com ?access_token=; listas { paging: { total, page, offset, limit, maxLimit }, Products: [{ Product }] }.
 * - Dinheiro e números em texto ("299.90", "14"); datas sem fuso (horário de Brasília).
 * - Pedido completo (GET /orders/:id/complete): status em texto ("A ENVIAR"), ProductsSold: [{ ProductsSold }],
 *   partial_total, discount, shipment_value, total, payment_method_type, urls.payment (link para pagar).
 * - Webhook: POST x-www-form-urlencoded { seller_id, scope_id, scope_name, act, app_code } SEM assinatura, para a URL
 *   única do aplicativo (cadastrada pelo suporte): a autenticidade vem do ?t= na URL.
 * - Sem API de carrinho abandonado com itens/contato.
 */
import { expect, it } from "vitest";
import { prisma } from "@/server/db";
import { startOAuth, finishOAuth, loadForOrg } from "@/server/stores/engine";
import type { StoreConn } from "@/server/stores/types";
import { FakeApi, brl, nextId, runVirtualStoreSuite, type Handler, type VirtualStore } from "./virtual-store-helpers";

const KEY = "tray-consumer-key";
const SECRET = "tray-consumer-secret";
const APP_TOKEN = "tray-webhook-token-do-app-0123456789";
const HOST = "www.lojatray.com.br";
const API = "/web_api";
const STORE_ID = "391250";
const TOKEN = "APP_ID-4321-STORE_ID-391250-token";
const REFRESH = "refresh-tray";

type Row = Record<string, string>;
type VRow = { id: string; product_id: string; price: string; promotional_price: string; start_promotion: string; end_promotion: string; cost_price: string; stock: string; reference: string; available: string; Sku: { type: string; value: string }[] };
type Order = { id: number; status: string; date: string; hour: string; modified: string; customer: Row; lines: { product_id: string; variant_id: string; reference: string; name: string; price: string; quantity: number }[] };

/** "aaaa-mm-dd hh:mm:ss" no horário de Brasília. */
const brt = (offsetMs = 0) => new Date(Date.now() - 3 * 3600_000 + offsetMs).toISOString().slice(0, 19).replace("T", " ");

function make(): VirtualStore {
  const products: Row[] = [
    { id: "101", name: "Tênis Run Pro 42", price: "299.90", promotional_price: "0.00", start_promotion: "0000-00-00", end_promotion: "0000-00-00", cost_price: "160.00", reference: "RUN-PRO-42", stock: "14", available: "1", has_variation: "0", category_id: "3", category_name: "Calçados", description: "Corrida" },
    { id: "102", name: "Camiseta Dry", price: "89.90", promotional_price: "0.00", start_promotion: "0000-00-00", end_promotion: "0000-00-00", cost_price: "0.00", reference: "DRY", stock: "10", available: "1", has_variation: "1", category_id: "4", category_name: "Roupas", description: "" },
  ];
  const variants: VRow[] = [
    { id: "201", product_id: "102", price: "89.90", promotional_price: "0.00", start_promotion: "0000-00-00", end_promotion: "0000-00-00", cost_price: "30.00", stock: "6", reference: "DRY-P", available: "1", Sku: [{ type: "Tamanho", value: "P" }] },
    { id: "202", product_id: "102", price: "89.90", promotional_price: "79.90", start_promotion: "2020-01-01", end_promotion: "2099-12-31", cost_price: "30.00", stock: "4", reference: "DRY-M", available: "1", Sku: [{ type: "Tamanho", value: "M" }] },
  ];
  const customers: Row[] = [{ id: "61", name: "Cliente Tray", email: "cliente.tray@example.com", cellphone: "11999990000", phone: "", newsletter: "1" }];
  const orders = new Map<number, Order>();
  const statuses = [
    { id: "1", status: "AGUARDANDO PAGAMENTO", type: "open" },
    { id: "2", status: "A ENVIAR", type: "open" },
    { id: "3", status: "ENVIADO", type: "open" },
    { id: "4", status: "FINALIZADO", type: "closed" },
    { id: "5", status: "CANCELADO", type: "canceled" },
  ];
  let codeIssued = "";
  let token = TOKEN;
  let refresh = REFRESH;
  let refreshes = 0;
  const item = (sku: string): Row => (variants.find((v) => v.reference === sku) as unknown as Row | undefined) ?? products.find((p) => p.reference === sku)!;

  const api = new FakeApi("Tray");
  const authed =
    (h: Handler): Handler =>
    (r, m) => (r.query.get("access_token") === token ? h(r, m) : { status: 401, json: { message: "Unauthorized", causes: ["Invalid access token"], code: 401 } });
  /** Lista vazia: a Tray responde 404 "No records found". TODO confirmar com loja real. */
  const paged = (r: { query: URLSearchParams }, key: string, wrap: string, all: unknown[]) => {
    const limit = Math.min(50, Number(r.query.get("limit") ?? 30));
    const page = Number(r.query.get("page") ?? 1);
    const slice = all.slice((page - 1) * limit, page * limit);
    if (!slice.length) return { status: 404, json: { message: "Not Found", causes: ["No records found"], code: 404 } };
    return { json: { paging: { total: all.length, page, offset: (page - 1) * limit, limit, maxLimit: 50 }, sort: [], availableFilters: [], appliedFilters: [], [key]: slice.map((x) => ({ [wrap]: x })) } };
  };
  const route = (method: string, path: string, h: Handler) => api.on(method, HOST, new RegExp(`^${API}${path}$`), authed(h));

  api.on("POST", HOST, new RegExp(`^${API}/auth$`), (r) => {
    const b = r.fields();
    if (b.consumer_key !== KEY || b.consumer_secret !== SECRET || b.code !== codeIssued) return { status: 401, json: { message: "Unauthorized", causes: ["Invalid code"], code: 401 } };
    return { status: 201, json: { message: "Gerado com sucesso", code: 201, access_token: token, refresh_token: refresh, date_expiration_access_token: brt(3 * 3600_000), date_expiration_refresh_token: brt(30 * 86_400_000), date_activated: brt(), api_host: `https://${HOST}${API}`, store_id: STORE_ID } };
  });
  // https://developers.tray.com.br/#atualizar-chave-de-acesso-get — nova chave e novo refresh_token a cada renovação
  api.on("GET", HOST, new RegExp(`^${API}/auth$`), (r) => {
    if (r.query.get("refresh_token") !== refresh) return { status: 401, json: { message: "Unauthorized", causes: ["Invalid refresh token"], code: 401 } };
    refreshes++;
    token = `${TOKEN}-${refreshes + 1}`;
    refresh = `${REFRESH}-${refreshes + 1}`;
    return { json: { message: "Gerado com sucesso", code: 200, access_token: token, refresh_token: refresh, date_expiration_access_token: brt(3 * 3600_000), date_expiration_refresh_token: brt(30 * 86_400_000), date_activated: brt(), api_host: `https://${HOST}${API}`, store_id: STORE_ID } };
  });
  // TODO confirmar com loja real: formato de GET /info (a doc lida não mostra; seguimos o padrão da Tray de embrulhar em { Store: {...} })
  route("GET", "/info", () => ({ json: { Store: { id: STORE_ID, name: "Loja Tray Teste", uri: HOST, email: "contato@lojatray.com.br" } } }));
  route("GET", "/products", (r) => paged(r, "Products", "Product", products.map((p) => ({ ...p, Variant: variants.filter((v) => v.product_id === p.id).map((v) => ({ id: v.id })) }))));
  route("GET", "/products/(\\d+)", (_r, m) => {
    const p = products.find((x) => x.id === m[1]);
    return p ? { json: { Product: { ...p, Variant: variants.filter((v) => v.product_id === p.id).map((v) => ({ id: v.id })) } } } : { status: 404, json: { message: "Not Found", code: 404 } };
  });
  route("GET", "/products/variants/?", (r) => paged(r, "Variants", "Variant", variants.filter((v) => !r.query.get("product_id") || v.product_id === r.query.get("product_id"))));
  route("GET", "/products/variants/(\\d+)", (_r, m) => {
    const v = variants.find((x) => x.id === m[1]);
    return v ? { json: { Variant: v } } : { status: 404, json: { message: "Not Found", code: 404 } };
  });
  // TODO confirmar com loja real: a doc mostra PUT /products/variants/ (o id do caminho é o mesmo do GET)
  route("PUT", "/products/variants/(\\d+)", (r, m) => {
    const v = variants.find((x) => x.id === m[1]);
    if (!v) return { status: 404, json: { message: "Not Found", code: 404 } };
    const b = r.fields() as { Variant?: Row };
    for (const [k, val] of Object.entries(b.Variant ?? {})) (v as unknown as Row)[k] = String(val);
    return { json: { message: "Saved", code: 200, id: v.id } };
  });
  route("PUT", "/products/(\\d+)", (r, m) => {
    const p = products.find((x) => x.id === m[1]);
    if (!p) return { status: 404, json: { message: "Not Found", code: 404 } };
    const b = r.fields() as { Product?: Row };
    for (const [k, val] of Object.entries(b.Product ?? {})) p[k] = String(val);
    return { json: { message: "Saved", code: 200, id: p.id } };
  });
  route("GET", "/customers", (r) => paged(r, "Customers", "Customer", customers));
  route("GET", "/customers/(\\d+)", (_r, m) => {
    const c = customers.find((x) => x.id === m[1]);
    return c ? { json: { Customer: c } } : { status: 404, json: { message: "Not Found", code: 404 } };
  });
  route("GET", "/orders/statuses", (r) => paged(r, "OrderStatuses", "OrderStatus", statuses));
  route("GET", "/orders", (r) => {
    // filtro "modified" em intervalo "[início], [fim]" (aaaa-mm-dd)
    const [start, end] = (r.query.get("modified") ?? "").split(",").map((s) => s.trim());
    const list = [...orders.values()].filter((o) => (!start || o.modified.slice(0, 10) >= start) && (!end || o.modified.slice(0, 10) <= end.slice(0, 10)));
    return paged(r, "Orders", "Order", list.map((o) => ({ id: String(o.id), status: o.status, date: o.date, hour: o.hour, modified: o.modified, total: total(o) })));
  });
  route("GET", "/orders/(\\d+)/complete", (_r, m) => {
    const o = orders.get(Number(m[1]));
    return o ? { json: { Order: complete(o) } } : { status: 404, json: { message: "Not Found", code: 404 } };
  });
  route("PUT", "/orders/(\\d+)", (r, m) => {
    const o = orders.get(Number(m[1]));
    if (!o) return { status: 404, json: { message: "Not Found", code: 404 } };
    const b = r.fields() as { Order?: Row };
    const st = statuses.find((s) => s.id === String(b.Order?.status_id));
    if (!st) return { status: 400, json: { message: "Bad Request", causes: ["status_id inválido"], code: 400 } };
    o.status = st.status;
    o.modified = brt(1000);
    return { json: { message: "Saved", code: 200, id: String(o.id) } };
  });

  const subtotal = (o: Order) => o.lines.reduce((s, l) => s + Math.round(Number(l.price) * 100) * l.quantity, 0);
  const total = (o: Order) => brl(subtotal(o) + 1500);
  const complete = (o: Order) => ({
    id: String(o.id), status: o.status, date: o.date, hour: o.hour, modified: o.modified, partial_total: brl(subtotal(o)), taxes: "0.00", discount: "0.00",
    shipment: "Correios", shipment_value: "15.00", total: total(o), payment_method_type: "pix", payment_form: "Pix", payment_method: "Pix", sending_code: "",
    OrderStatus: { id: statuses.find((s) => s.status === o.status)!.id, status: o.status },
    urls: { payment: `https://${HOST}/loja/pagamento.php?pedido=${o.id}&hash=h${o.id}` },
    Customer: o.customer,
    ProductsSold: o.lines.map((l) => ({ ProductsSold: { id: String(nextId()), product_id: l.product_id, variant_id: l.variant_id, reference: l.reference, name: l.name, original_name: l.name, price: l.price, original_price: l.price, quantity: String(l.quantity), Sku: [] } })),
  });
  const moveStock = (o: Order, sign: 1 | -1) => {
    for (const l of o.lines) {
      const it = l.variant_id !== "0" ? variants.find((v) => v.id === l.variant_id)! : products.find((p) => p.id === l.product_id)!;
      it.stock = String(Number(it.stock) + sign * l.quantity);
    }
  };
  const webhook = (c: StoreConn, scopeId: number | string, act: string, token = APP_TOKEN) => ({
    headers: new Headers({ "content-type": "application/x-www-form-urlencoded" }),
    rawBody: new URLSearchParams({ seller_id: STORE_ID, scope_id: String(scopeId), scope_name: "order", act, app_code: "4321" }).toString(),
    url: `http://localhost:3000/api/lojas?t=${encodeURIComponent(token)}`,
  });

  return {
    platform: "TRAY",
    existingSku: "RUN-PRO-42",
    variantSkus: ["DRY-P", "DRY-M"],
    existingPriceCents: 29990,
    importedCustomerEmail: "cliente.tray@example.com",
    apis: [api],
    env: { TRAY_CONSUMER_KEY: KEY, TRAY_CONSUMER_SECRET: SECRET, TRAY_WEBHOOK_TOKEN: APP_TOKEN },
    async connect(fx) {
      const { url, cookie } = await startOAuth(fx.admin, "TRAY", { storeUrl: HOST });
      const u = new URL(url);
      expect(u.host).toBe(HOST);
      expect(u.pathname).toBe("/auth.php");
      expect(u.searchParams.get("consumer_key")).toBe(KEY);
      // a Tray devolve para o callback acrescentando code, api_address, store, adm_user e store_host
      const back = new URL(u.searchParams.get("callback")!);
      codeIssued = "codigo-tray";
      back.searchParams.set("code", codeIssued);
      back.searchParams.set("api_address", `https://${HOST}${API}`);
      back.searchParams.set("store", STORE_ID);
      back.searchParams.set("adm_user", "admin");
      back.searchParams.set("store_host", `https://${HOST}`);
      await finishOAuth(fx.admin, "TRAY", back.searchParams, cookie);
    },
    async afterConnectChecks(c) {
      expect((await prisma.storeConnection.findUniqueOrThrow({ where: { id: c.id } })).storeName).toBe("Loja Tray Teste");
      expect(c.externalStoreId).toBe(STORE_ID);
      expect(c.storeUrl).toBe(HOST);
      expect(c.credentials.apiAddress).toBe(`https://${HOST}${API}`);
    },
    async placeOrder({ sku, qty, paid, email, name }) {
      const it = item(sku);
      const isVariant = !!it.product_id;
      const parent = isVariant ? products.find((p) => p.id === it.product_id)! : it;
      const id = 7000 + nextId();
      const promo = Number(it.promotional_price) > 0 ? it.promotional_price : it.price;
      const o: Order = {
        id, status: paid ? "A ENVIAR" : "AGUARDANDO PAGAMENTO", date: brt().slice(0, 10), hour: brt().slice(11), modified: brt(),
        customer: { id: String(nextId()), name, email, cellphone: "11988887777", phone: "", newsletter: "0" },
        lines: [{ product_id: parent.id, variant_id: isVariant ? it.id : "0", reference: it.reference, name: parent.name, price: promo, quantity: qty }],
      };
      orders.set(id, o);
      // TODO confirmar com loja real: a Tray baixa o estoque na criação do pedido e devolve ao cancelar
      moveStock(o, -1);
      return String(id);
    },
    async payOrder(id) {
      const o = orders.get(Number(id))!;
      o.status = "A ENVIAR";
      o.modified = brt(1000);
    },
    async cancelOrder(id) {
      const o = orders.get(Number(id))!;
      o.status = "CANCELADO";
      o.modified = brt(1000);
      moveStock(o, 1);
    },
    adjustStoreStock(sku, delta) {
      const it = item(sku);
      it.stock = String(Number(it.stock) + delta);
    },
    orderWebhook(c, id, event) {
      return webhook(c, id, event === "created" ? "insert" : "update");
    },
    forgedWebhook(c, id) {
      return webhook(c, id, "update", "token-errado-token-errado");
    },
    storeStock(sku) {
      return Number(item(sku).stock);
    },
    storePriceCents(sku) {
      const it = item(sku);
      return Math.round(Number(Number(it.promotional_price) > 0 ? it.promotional_price : it.price) * 100);
    },
    storeFulfillment(id) {
      const s = orders.get(Number(id))!.status;
      return s === "ENVIADO" ? "ENVIADO" : s === "FINALIZADO" ? "ENTREGUE" : null;
    },
    caps: { paymentUrl: true, orderEmail: true, carts: false, fulfillment: true, price: true },
    extra({ orgId, sync, lastErrors }) {
      it("chave vencida é renovada antes da chamada (GET /auth?refresh_token) e guardada cifrada", async () => {
        const l = (await loadForOrg(orgId()))!;
        await l.conn.persistCredentials({ ...l.conn.credentials, expiresAt: new Date(Date.now() - 60_000).toISOString() });
        const before = refreshes;
        await sync();
        expect(refreshes).toBe(before + 1);
        expect(await lastErrors()).toEqual([]);
        const again = (await loadForOrg(orgId()))!;
        expect(again.conn.credentials.accessToken).toBe(token);
        expect(again.conn.credentials.refreshToken).toBe(refresh);
        expect(Date.parse(again.conn.credentials.expiresAt)).toBeGreaterThan(Date.now() + 3600_000);
      });

      it("chave recusada (401) antes do vencimento: renova uma vez e repete a chamada", async () => {
        const before = refreshes;
        // a Tray invalidou a chave (ex.: outra renovação); o próximo GET /auth devolve outra
        token = "chave-invalidada";
        refresh = (await loadForOrg(orgId()))!.conn.credentials.refreshToken;
        await sync();
        expect(refreshes).toBe(before + 1);
        expect(await lastErrors()).toEqual([]);
      });
    },
  };
}

runVirtualStoreSuite("Tray", make);
