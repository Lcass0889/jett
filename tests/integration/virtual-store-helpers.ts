/**
 * "Lojas virtuais" para testar a integração de ponta a ponta sem loja real.
 *
 * Cada plataforma ganha um FAKE COM ESTADO da API oficial (catálogo, pedidos, clientes, carrinhos, webhooks em memória),
 * respondendo pelo `fetch` global (vi.stubGlobal). O núcleo de verdade (src/server/stores/engine.ts) roda contra ele.
 * Os fakes seguem a documentação pública de cada plataforma (caminhos, paginação, nomes de campos, formato de dinheiro,
 * status, assinatura dos webhooks), não o que o adaptador espera — onde a doc é incerta, o fake diz isso em comentário.
 *
 * `runVirtualStoreSuite` roda o mesmo roteiro em todas as plataformas:
 * conectar → importar → pedido pago (webhook e varredura) → pedido esperando pagamento → pagamento → cancelamento →
 * carrinho abandonado → ajuste feito na loja → venda no Jett envia o saldo → preço → envio → assinatura do webhook.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db";
import { handleWebhook, loadForOrg, pushPriceSafe, runImport, syncConnection } from "@/server/stores/engine";
import { createAndConfirmOrder } from "@/server/services/sales";
import { updateFulfillment, saveCustomer } from "@/server/services/crm";
import type { IncomingRequest, StoreConn, StorePlatform } from "@/server/stores/types";
import { makeOrg, product, qtyOf, receive, type OrgFx } from "./helpers";

// ------------------------------------------------------------------ servidor falso

export type FakeReq = {
  method: string;
  url: URL;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: string;
  json: <T = Record<string, unknown>>() => T;
  /** Corpo JSON ou x-www-form-urlencoded (plataformas que aceitam os dois). */
  fields: () => Record<string, unknown>;
};
export type FakeRes = { status?: number; json?: unknown; text?: string; headers?: Record<string, string> };
export type Handler = (req: FakeReq, m: RegExpExecArray) => FakeRes | Promise<FakeRes>;

export class FakeApi {
  private routes: { method: string; host: string; re: RegExp; h: Handler }[] = [];
  readonly log: { method: string; url: string; body: string }[] = [];
  /** Chamadas que a API real não teria (caminho/método inexistente). A suíte exige que fique vazio. */
  readonly unmatched: string[] = [];
  constructor(readonly name: string) {}

  on(method: string, host: string, re: RegExp, h: Handler) {
    this.routes.push({ method, host, re, h });
    return this;
  }

  /** null = não é desta API (outro host). */
  async handle(req: FakeReq): Promise<FakeRes | null> {
    const mine = this.routes.filter((r) => r.host === req.url.host);
    if (!mine.length) return null;
    this.log.push({ method: req.method, url: req.url.toString(), body: req.body });
    for (const r of mine) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(req.path);
      if (m) return r.h(req, m);
    }
    this.unmatched.push(`${req.method} ${req.url.pathname}${req.url.search}`);
    return { status: 404, json: { error: "Not Found" } };
  }

  calls(method: string, pathRe: RegExp) {
    return this.log.filter((l) => l.method === method && pathRe.test(new URL(l.url).pathname));
  }
}

const toReq = (method: string, url: URL, headers: Headers, body: string): FakeReq => ({
  method,
  url,
  path: url.pathname,
  query: url.searchParams,
  headers,
  body,
  json: <T,>() => (body ? JSON.parse(body) : {}) as T,
  fields: () => {
    const t = body.trim();
    if (t.startsWith("{") || t.startsWith("[")) return JSON.parse(t);
    return Object.fromEntries(new URLSearchParams(t));
  },
});

/** Troca o fetch global pelos fakes. Endereço de nenhum fake = erro de teste (nada sai para a rede). */
export function installFakes(...apis: FakeApi[]) {
  const stray: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : "";
    const req = toReq(method, url, headers, body);
    for (const api of apis) {
      const r = await api.handle(req);
      if (!r) continue;
      const text = r.text ?? (r.json === undefined ? "" : JSON.stringify(r.json));
      return new Response(text, { status: r.status ?? 200, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
    }
    stray.push(`${method} ${url}`);
    throw new TypeError(`fetch failed (sem fake para ${url.host})`);
  });
  return { stray };
}

// ------------------------------------------------------------------ descrição de cada loja virtual

export type CartInfo = { id: string; recoveryUrl: string | null };

export type VirtualStore = {
  platform: StorePlatform;
  /** SKU que já existe no Jett e na loja (liga pelo SKU, não duplica). Saldo na loja antes da conexão: 14. */
  existingSku: string;
  /** Produto com variações na loja: dois SKUs, nenhum existe no Jett. */
  variantSkus: [string, string];
  /** Preço do SKU existente na loja, em centavos. */
  existingPriceCents: number;
  /** E-mail de um cliente cadastrado na loja (importado). null = a plataforma não lista clientes. */
  importedCustomerEmail: string | null;
  apis: FakeApi[];
  env?: Record<string, string>;
  /** Conecta pela tela (chave ou OAuth com troca do código). */
  connect(fx: OrgFx): Promise<void>;
  /** Depois de conectar: o que precisa estar cadastrado na loja (webhooks, chat...). */
  afterConnectChecks?(conn: StoreConn): void | Promise<void>;

  // ---- o que acontece na loja
  /** Pedido feito na loja (a loja mexe no próprio saldo como a plataforma real faz). */
  placeOrder(o: { sku: string; qty: number; paid: boolean; email: string; name: string }): Promise<string>;
  payOrder(id: string): Promise<void>;
  cancelOrder(id: string): Promise<void>;
  /** Alguém mudou o saldo direto no painel da loja. */
  adjustStoreStock(sku: string, delta: number): void;
  abandonCart?(o: { sku: string; qty: number; email: string; name: string }): Promise<CartInfo>;
  /** Aviso (webhook) assinado como a plataforma assina; null = a plataforma não avisa este evento. */
  orderWebhook(conn: StoreConn, id: string, event: "created" | "paid" | "cancelled"): IncomingRequest | null;
  /** O mesmo aviso com assinatura/segredo errados. */
  forgedWebhook(conn: StoreConn, id: string): IncomingRequest;

  // ---- leitura do estado da loja
  storeStock(sku: string): number | null;
  storePriceCents(sku: string): number;
  /** "ENVIADO" | "ENTREGUE" | null conforme o que a loja mostra. */
  storeFulfillment(id: string): string | null;

  /** Testes próprios da plataforma (rodam depois do roteiro comum, antes da conferência final de chamadas). */
  extra?: (t: { orgId: () => string; sync: () => Promise<unknown>; lastErrors: () => Promise<string[]> }) => void;

  caps: {
    /** A plataforma devolve link para pagar o pedido pendente. */
    paymentUrl: boolean;
    /** O e-mail do comprador vem no pedido (VTEX mascara). */
    orderEmail: boolean;
    carts: boolean;
    fulfillment: boolean;
    /** setPrice existe. */
    price: boolean;
  };
};

/** Libera a próxima conferência de saldos (roda no máximo uma vez por minuto) e a próxima busca de pedidos. */
export async function freshSweep(orgId: string) {
  const row = await prisma.storeConnection.findUniqueOrThrow({ where: { organizationId: orgId } });
  const st = JSON.parse(row.importState || "{}");
  delete st.reconcile;
  await prisma.storeConnection.update({ where: { id: row.id }, data: { importState: JSON.stringify(st) } });
}

async function L(orgId: string) {
  const l = await loadForOrg(orgId);
  if (!l) throw new Error("sem conexão");
  return l;
}

const jettByStoreSku = async (orgId: string, sku: string) => prisma.product.findFirstOrThrow({ where: { organizationId: orgId, sku: sku.toUpperCase() } });

// ------------------------------------------------------------------ roteiro comum

export function runVirtualStoreSuite(name: string, make: () => VirtualStore) {
  describe(`Loja virtual ${name} — de ponta a ponta contra a API simulada`, () => {
    const S: VirtualStore = make();
    let fx: OrgFx;
    let jettProductId: string;
    let stray: string[];
    const orgId = () => fx.org.id;
    const conn = async () => (await L(orgId())).conn;
    const sync = async () => {
      await freshSweep(orgId());
      const r = await syncConnection(await L(orgId()));
      expect(r, JSON.stringify(r)).not.toHaveProperty("error");
      return r;
    };
    const deliver = async (req: IncomingRequest | null) => {
      if (!req) return sync(); // a plataforma não avisa: a varredura acha
      const r = await handleWebhook((await L(orgId())).row.id, req);
      expect(r.processed).toBeGreaterThan(0);
      return r;
    };
    const lastErrors = async () => (await prisma.storeSyncEvent.findMany({ where: { organizationId: orgId(), ok: false, kind: "ERRO" }, select: { detail: true } })).map((e) => e.detail);
    const orderOf = async (externalId: string) => {
      const link = await prisma.storeOrderLink.findFirst({ where: { organizationId: orgId(), externalId } });
      return link ? prisma.order.findUniqueOrThrow({ where: { id: link.orderId }, include: { items: true } }) : null;
    };

    beforeAll(async () => {
      for (const [k, v] of Object.entries(S.env ?? {})) vi.stubEnv(k, v);
      stray = installFakes(...S.apis).stray;
      fx = await makeOrg(`VS${S.platform.slice(0, 6)}`);
      const p = await product(fx, S.existingSku, { price: 29990 });
      jettProductId = p.id;
      await receive(fx, p.id, 10, 16000, 20);
      // cliente que já existe no Jett com o mesmo e-mail de um cliente da loja: deve ser juntado
      if (S.importedCustomerEmail) await saveCustomer(fx.admin, null, { name: "Cliente do balcão", email: S.importedCustomerEmail, marketingAllowed: false });
    });

    afterAll(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    it("conecta (chave ou autorização), guarda credenciais cifradas e cadastra os avisos", async () => {
      await S.connect(fx);
      const row = await prisma.storeConnection.findUniqueOrThrow({ where: { organizationId: orgId() } });
      expect(row.platform).toBe(S.platform);
      expect(row.credentials.startsWith("v1:")).toBe(true);
      await S.afterConnectChecks?.(await conn());
      expect(await lastErrors()).toEqual([]);
    });

    it("importa: liga o SKU existente, cria as variações, junta clientes e manda o saldo do Jett para a loja", async () => {
      let done = false;
      for (let i = 0; i < 20 && !done; i++) done = (await runImport(await L(orgId()), 5_000)).done;
      expect(done).toBe(true);
      expect(await lastErrors()).toEqual([]);
      // SKU existente: ligado, não duplicado
      expect(await prisma.product.count({ where: { organizationId: orgId(), sku: S.existingSku.toUpperCase() } })).toBe(1);
      expect(await prisma.storeProductLink.count({ where: { organizationId: orgId(), productId: jettProductId } })).toBe(1);
      // AMBOS no primeiro encontro: vale o Jett (10); a loja tinha 14
      expect(await qtyOf(jettProductId)).toBe(10);
      expect(S.storeStock(S.existingSku)).toBe(10);
      // variações viram produtos próprios com o saldo e o preço da loja
      for (const sku of S.variantSkus) {
        const v = await jettByStoreSku(orgId(), sku);
        expect(v.baseName, sku).toBeTruthy();
        expect(v.variant, sku).toBeTruthy();
        expect(v.priceCents, sku).toBe(S.storePriceCents(sku));
        expect(v.quantity, sku).toBe(S.storeStock(sku));
      }
      if (S.importedCustomerEmail) {
        const cs = await prisma.customer.findMany({ where: { organizationId: orgId(), email: S.importedCustomerEmail.toLowerCase() } });
        expect(cs).toHaveLength(1);
        expect(await prisma.storeCustomerLink.count({ where: { organizationId: orgId(), customerId: cs[0].id } })).toBe(1);
      }
    });

    let paidId = "";
    it("pedido pago chega pelo aviso: vira venda, baixa o estoque uma vez só e o saldo da loja fica igual", async () => {
      const before = await qtyOf(jettProductId);
      paidId = await S.placeOrder({ sku: S.existingSku, qty: 2, paid: true, email: "ana.compradora@example.com", name: "Ana Compradora" });
      await deliver(S.orderWebhook(await conn(), paidId, "paid"));
      const o = await orderOf(paidId);
      expect(o, "venda criada").toBeTruthy();
      expect(o!.status).toBe("CONFIRMED");
      expect(o!.items[0].quantity).toBe(2);
      expect(o!.items[0].unitPriceCents).toBe(S.existingPriceCents);
      expect(o!.totalCents).toBe(2 * S.existingPriceCents); // frete fora do total do Jett
      expect(await qtyOf(jettProductId)).toBe(before - 2);
      if (S.caps.orderEmail) {
        const c = await prisma.customer.findUniqueOrThrow({ where: { id: o!.customerId! } });
        expect(c.email).toBe("ana.compradora@example.com");
      }
      // repetido (aviso de novo + varredura): nada duplica
      const again = S.orderWebhook(await conn(), paidId, "paid");
      if (again) await handleWebhook((await L(orgId())).row.id, again);
      await sync();
      expect(await prisma.storeOrderLink.count({ where: { organizationId: orgId(), externalId: paidId } })).toBe(1);
      expect(await qtyOf(jettProductId)).toBe(before - 2);
      expect(S.storeStock(S.existingSku)).toBe(before - 2);
      expect(await lastErrors()).toEqual([]);
    });

    it("pedido pago sem aviso (perdido): a varredura encontra e vira venda", async () => {
      const before = await qtyOf(jettProductId);
      const id = await S.placeOrder({ sku: S.existingSku, qty: 1, paid: true, email: "bruno.sem.aviso@example.com", name: "Bruno Sem Aviso" });
      await sync();
      const o = await orderOf(id);
      expect(o?.status).toBe("CONFIRMED");
      expect(await qtyOf(jettProductId)).toBe(before - 1);
      expect(S.storeStock(S.existingSku)).toBe(before - 1);
      expect(await lastErrors()).toEqual([]);
    });

    let pendingId = "";
    it("pedido esperando pagamento: guarda quem comprou, o valor e o link; nenhuma venda ainda", async () => {
      const before = await qtyOf(jettProductId);
      pendingId = await S.placeOrder({ sku: S.existingSku, qty: 1, paid: false, email: "carla.pix@example.com", name: "Carla Pix" });
      await deliver(S.orderWebhook(await conn(), pendingId, "created"));
      expect(await orderOf(pendingId)).toBeNull();
      const pend = await prisma.storePendingOrder.findFirst({ where: { organizationId: orgId(), externalId: pendingId } });
      expect(pend, "StorePendingOrder").toBeTruthy();
      expect(pend!.totalCents).toBeGreaterThanOrEqual(S.existingPriceCents);
      expect(pend!.productIds).toContain(jettProductId);
      if (S.caps.orderEmail) {
        const c = await prisma.customer.findUniqueOrThrow({ where: { id: pend!.customerId! } });
        expect(c.email).toBe("carla.pix@example.com");
      }
      if (S.caps.paymentUrl) expect(pend!.payUrl).toMatch(/^https:\/\//);
      // a reserva da loja não vira ajuste no Jett
      await sync();
      expect(await qtyOf(jettProductId)).toBe(before);
      expect(await lastErrors()).toEqual([]);
    });

    it("pagamento depois: o pendente sai, a venda entra e o estoque baixa uma vez só", async () => {
      const before = await qtyOf(jettProductId);
      await S.payOrder(pendingId);
      await deliver(S.orderWebhook(await conn(), pendingId, "paid"));
      expect(await prisma.storePendingOrder.count({ where: { organizationId: orgId(), externalId: pendingId } })).toBe(0);
      expect((await orderOf(pendingId))?.status).toBe("CONFIRMED");
      expect(await qtyOf(jettProductId)).toBe(before - 1);
      await sync();
      expect(await qtyOf(jettProductId)).toBe(before - 1);
      expect(S.storeStock(S.existingSku)).toBe(before - 1);
      expect(await lastErrors()).toEqual([]);
    });

    it("cancelado na loja: a venda é cancelada e as peças voltam (nos dois lados, sem contar duas vezes)", async () => {
      const before = await qtyOf(jettProductId);
      await S.cancelOrder(paidId);
      await deliver(S.orderWebhook(await conn(), paidId, "cancelled"));
      expect((await orderOf(paidId))?.status).toBe("CANCELLED");
      expect(await qtyOf(jettProductId)).toBe(before + 2);
      await sync();
      expect(await qtyOf(jettProductId)).toBe(before + 2);
      expect(S.storeStock(S.existingSku)).toBe(before + 2);
      expect(await lastErrors()).toEqual([]);
    });

    it("carrinho abandonado vira oportunidade e o lembrete fica programado com o link de recuperação", async (t) => {
      if (!S.caps.carts || !S.abandonCart) return t.skip();
      const cart = await S.abandonCart({ sku: S.variantSkus[0], qty: 1, email: "duda.carrinho@example.com", name: "Duda Carrinho" });
      await sync();
      const c = await prisma.customer.findFirst({ where: { organizationId: orgId(), email: "duda.carrinho@example.com" } });
      expect(c, "cliente do carrinho").toBeTruthy();
      expect(await prisma.opportunity.count({ where: { organizationId: orgId(), customerId: c!.id } })).toBe(1);
      const row = await prisma.storeConnection.findUniqueOrThrow({ where: { organizationId: orgId() } });
      const jobs = await prisma.automationJob.findMany({ where: { organizationId: orgId(), refKey: { startsWith: `cart:${row.id}:${cart.id}` } } });
      const runs = await prisma.automationRun.findMany({ where: { organizationId: orgId(), refKey: { startsWith: `cart:${row.id}:${cart.id}` } } });
      expect(jobs.length + runs.length).toBeGreaterThan(0);
      if (jobs.length) expect(JSON.parse(jobs[0].payload).link).toBe(cart.recoveryUrl);
      // a próxima varredura não repete
      await sync();
      expect(await prisma.opportunity.count({ where: { organizationId: orgId(), customerId: c!.id } })).toBe(1);
    });

    it("ajuste feito direto no painel da loja vem para o Jett (os dois lados valem)", async () => {
      const before = await qtyOf(jettProductId);
      S.adjustStoreStock(S.existingSku, 3);
      await sync();
      expect(await qtyOf(jettProductId)).toBe(before + 3);
      expect(S.storeStock(S.existingSku)).toBe(before + 3);
    });

    it("venda feita no Jett (balcão) atualiza o saldo na loja", async () => {
      const before = await qtyOf(jettProductId);
      await createAndConfirmOrder(fx.oper, { items: [{ productId: jettProductId, quantity: 1, unitPriceCents: 29990 }], channel: "LOJA_FISICA", paymentMethod: "PIX" } as never, { confirm: true, receiveNow: true });
      expect(await qtyOf(jettProductId)).toBe(before - 1);
      expect(S.storeStock(S.existingSku)).toBe(before - 1);
      expect(await lastErrors()).toEqual([]);
    });

    it("preço novo no Jett vai para a loja", async (t) => {
      if (!S.caps.price) return t.skip();
      await prisma.product.update({ where: { id: jettProductId }, data: { priceCents: 27450 } });
      expect(await pushPriceSafe(orgId(), jettProductId)).toBe("ENVIADO");
      expect(S.storePriceCents(S.existingSku)).toBe(27450);
      expect(await lastErrors()).toEqual([]);
    });

    it("pedido marcado como enviado no Jett avisa a loja", async (t) => {
      if (!S.caps.fulfillment) return t.skip();
      const o = await orderOf(pendingId);
      await updateFulfillment(fx.oper, o!.id, "ENVIADO");
      expect(await lastErrors()).toEqual([]);
      expect(S.storeFulfillment(pendingId)).toBe("ENVIADO");
      const link = await prisma.storeOrderLink.findUniqueOrThrow({ where: { orderId: o!.id } });
      expect(link.lastFulfillment).toBe("ENVIADO");
    });

    it("aviso com assinatura errada é recusado; com a certa, aceito", async () => {
      const c = await conn();
      await expect(handleWebhook(c.id, S.forgedWebhook(c, paidId))).rejects.toThrow(/Assinatura/);
      const ok = S.orderWebhook(c, paidId, "cancelled");
      if (ok) await expect(handleWebhook(c.id, ok)).resolves.toMatchObject({ received: 1 });
    });

    S.extra?.({ orgId, sync, lastErrors });

    it("nenhuma chamada fora da API documentada", () => {
      expect(S.apis.flatMap((a) => a.unmatched)).toEqual([]);
      expect(stray).toEqual([]);
    });
  });
}

// ------------------------------------------------------------------ utilidades para os fakes

let seq = 1000;
export const nextId = () => ++seq;
export const brl = (cents: number) => (cents / 100).toFixed(2);
export const nowIso = () => new Date().toISOString();
