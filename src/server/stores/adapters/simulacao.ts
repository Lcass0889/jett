/**
 * Loja de teste (simulação). Não chama nenhuma plataforma: o "estado da loja" (catálogo, saldos, pedidos)
 * fica nas próprias credenciais cifradas da conexão e é salvo com `persistCredentials`.
 * Liberada fora de produção ou com STORE_ALLOW_SIMULATION=1 (ex.: conta de demonstração pública).
 */
import type { ExtCart, ExtCustomer, ExtOrder, ExtProduct, StoreAdapter, StoreConn } from "../types";
import { safeEqual } from "../http";

type SimItem = { id: string; sku: string; name: string; baseName: string | null; variant: string | null; category: string; priceCents: number; stock: number; costCents?: number | null };
type SimState = { catalog: SimItem[]; customers: (ExtCustomer & { externalId: string })[]; orders: ExtOrder[]; nextOrder: number; stockWrites: number; fulfillments: Record<string, string> };

const CATALOG: Omit<SimItem, "id">[] = [
  { sku: "RUN-PRO-42", name: "Tênis Run Pro – 42", baseName: "Tênis Run Pro", variant: "42", category: "Calçados", priceCents: 29990, stock: 14 },
  { sku: "RUN-PRO-41", name: "Tênis Run Pro – 41", baseName: "Tênis Run Pro", variant: "41", category: "Calçados", priceCents: 29990, stock: 6 },
  { sku: "DRY-M", name: "Camiseta Dry Fit – M", baseName: "Camiseta Dry Fit", variant: "M", category: "Vestuário", priceCents: 8990, stock: 3 },
  { sku: "TERM-750", name: "Garrafa Térmica 750 ml", baseName: null, variant: null, category: "Acessórios", priceCents: 6990, stock: 20 },
  { sku: "MOCH-URB-20", name: "Mochila Urban 20 L", baseName: null, variant: null, category: "Acessórios", priceCents: 25990, stock: 4 },
  { sku: "MEIA-CANO-ALTO", name: "Meia Cano Alto (par)", baseName: null, variant: null, category: "Acessórios", priceCents: 2990, stock: 40, costCents: 1150 },
  { sku: "TOP-FIT-M", name: "Top Fitness – M", baseName: "Top Fitness", variant: "M", category: "Vestuário", priceCents: 7990, stock: 12, costCents: 3200 },
  { sku: "SQUEEZE-500", name: "Squeeze 500 ml", baseName: null, variant: null, category: "Acessórios", priceCents: 3490, stock: 25 },
];
const CUSTOMERS: ExtCustomer[] = [
  { externalId: "c1", name: "Beatriz Nogueira", email: "beatriz.n@example.com", phone: "(11) 98888-1020", acceptsMarketing: true },
  { externalId: "c2", name: "Pedro Henrique A.", email: "pedro.ha@example.com", phone: null, acceptsMarketing: false },
  { externalId: "c3", name: "Larissa M.", email: "larissa.m@example.com", phone: "(21) 97777-3040", acceptsMarketing: true },
];
const BUYERS: ExtCustomer[] = [
  { externalId: "c4", name: "Thiago R.", email: "thiago.r@example.com", phone: null, acceptsMarketing: true },
  { externalId: "c5", name: "Camila S.", email: "camila.s@example.com", phone: null, acceptsMarketing: false },
  { externalId: "c6", name: "Renato V.", email: "renato.v@example.com", phone: null, acceptsMarketing: true },
];

export function simulationAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.STORE_ALLOW_SIMULATION === "1";
}

/** Pedidos pagos antes da conexão (sempre os mesmos, para os testes): 1 a cada ~30 dias no último ano. */
function pastOrders(catalog: SimItem[]): ExtOrder[] {
  const out: ExtOrder[] = [];
  for (let i = 0; i < 12; i++) {
    const p = catalog[i % catalog.length];
    const q = i % 4 === 0 ? 2 : 1;
    const c = CUSTOMERS[i % CUSTOMERS.length];
    out.push({
      externalId: `o${10219 + i}`,
      number: String(10219 + i),
      status: "PAID",
      createdAt: new Date(Date.now() - (350 - i * 29) * 86_400_000).toISOString(),
      customer: c,
      lines: [{ externalProductId: p.id, externalVariantId: null, sku: p.sku, name: p.name, quantity: q, unitPriceCents: p.priceCents }],
      discountCents: 0,
      shippingCents: 1990,
      totalCents: p.priceCents * q + 1990,
      payment: "PIX",
      fulfillment: { status: "ENTREGUE", trackingCode: null, carrier: null },
    });
  }
  return out;
}

function state(c: StoreConn): SimState {
  if (c.credentials.state) return JSON.parse(c.credentials.state) as SimState;
  const catalog = CATALOG.map((p, i) => ({ ...p, id: `p${i + 1}` }));
  return { catalog, customers: CUSTOMERS.map((x) => ({ ...x })), orders: pastOrders(catalog), nextOrder: 10231, stockWrites: 0, fulfillments: {} };
}
async function save(c: StoreConn, s: SimState) {
  await c.persistCredentials({ ...c.credentials, state: JSON.stringify(s) });
}
const toExt = (p: SimItem): ExtProduct => ({ externalId: p.id, externalVariantId: null, sku: p.sku, name: p.name, baseName: p.baseName, variant: p.variant, priceCents: p.priceCents, stock: p.stock, active: true, category: p.category, description: "", costCents: p.costCents ?? null });
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export const simulationAdapter: StoreAdapter = {
  platform: "SIMULACAO",
  name: "Loja de teste (simulação)",
  auth: "KEY",
  fields: [],
  available: () => (simulationAllowed() ? { ok: true } : { ok: false, reason: "A loja de teste só existe fora do ambiente de produção." }),

  async connectWithKeys() {
    return { credentials: {}, externalStoreId: null, storeUrl: "loja-de-teste.jett.local", storeName: "Loja de teste" };
  },
  async listProducts(c, cursor) {
    const s = state(c);
    const page = Number(cursor ?? 0);
    const items = s.catalog.slice(page * 5, page * 5 + 5).map(toExt);
    return { items, next: (page + 1) * 5 < s.catalog.length ? String(page + 1) : null };
  },
  async getProduct(c, externalId) {
    return state(c).catalog.filter((p) => p.id === externalId).map(toExt);
  },
  async listCustomers(c) {
    return { items: state(c).customers, next: null };
  },
  async listOrders(c, since) {
    return { items: state(c).orders.filter((o) => new Date(o.createdAt) >= since), next: null };
  },
  async getOrder(c, externalId) {
    return state(c).orders.find((o) => o.externalId === externalId) ?? null;
  },
  async setStock(c, p) {
    const s = state(c);
    const item = s.catalog.find((x) => x.id === p.externalId);
    if (item) item.stock = p.quantity;
    s.stockWrites++;
    await save(c, s);
  },
  async setPrice(c, p) {
    const s = state(c);
    const item = s.catalog.find((x) => x.id === p.externalId);
    if (item) item.priceCents = p.priceCents;
    await save(c, s);
  },
  async setFulfillment(c, p) {
    const s = state(c);
    s.fulfillments[p.externalOrderId] = p.status;
    await save(c, s);
  },
  async createProduct(c, p) {
    const s = state(c);
    const id = `p${s.catalog.length + 1}`;
    s.catalog.push({ id, sku: p.sku, name: p.name, baseName: null, variant: null, category: "Geral", priceCents: p.priceCents, stock: p.stock ?? 0 });
    await save(c, s);
    return { externalId: id, externalVariantId: null };
  },
  verifyWebhook(c, req) {
    return safeEqual(new URL(req.url).searchParams.get("t") ?? "", c.webhookSecret);
  },
  async parseWebhook(_c, req) {
    try {
      const b = JSON.parse(req.rawBody) as { orderId?: string };
      return b.orderId ? [{ kind: "ORDER_REF", externalId: String(b.orderId) }] : [{ kind: "PING" }];
    } catch {
      return [{ kind: "PING" }];
    }
  },
};

// ------------------------------------------------------------------ eventos que "acontecem na loja"

/**
 * Um cliente comprou na loja de teste: gera o pedido pago e baixa o saldo da loja.
 * `only`: vende exatamente este item/quantidade (a loja "tinha" o saldo, mesmo que o Jett não tenha).
 */
export async function simulateStoreOrder(c: StoreConn, only?: { externalId: string; quantity: number }): Promise<ExtOrder> {
  const s = state(c);
  let lines: { p: SimItem; q: number }[];
  if (only) {
    const p = s.catalog.find((x) => x.id === only.externalId);
    if (!p) throw new Error("Produto não está na loja de teste.");
    if (p.stock < only.quantity) p.stock = only.quantity;
    lines = [{ p, q: only.quantity }];
  } else {
    const avail = s.catalog.filter((p) => p.stock >= 1);
    if (!avail.length) throw new Error("A loja de teste está sem estoque.");
    const first = pick(avail);
    lines = [{ p: first, q: first.stock >= 2 && Math.random() < 0.3 ? 2 : 1 }];
    const others = avail.filter((p) => p.id !== first.id);
    if (others.length && Math.random() < 0.45) lines.push({ p: pick(others), q: 1 });
  }
  const fresh = BUYERS.filter((b) => !s.customers.some((x) => x.externalId === b.externalId));
  const customer = fresh.length && Math.random() < 0.5 ? fresh[0] : pick(s.customers);
  if (!s.customers.some((x) => x.externalId === customer.externalId)) s.customers.push(customer);
  for (const l of lines) l.p.stock -= l.q;
  const subtotal = lines.reduce((a, l) => a + l.p.priceCents * l.q, 0);
  const shipping = 1990;
  const order: ExtOrder = {
    externalId: `o${s.nextOrder}`,
    number: String(s.nextOrder++),
    status: "PAID",
    createdAt: new Date().toISOString(),
    customer,
    lines: lines.map((l) => ({ externalProductId: l.p.id, externalVariantId: null, sku: l.p.sku, name: l.p.name, quantity: l.q, unitPriceCents: l.p.priceCents })),
    discountCents: 0,
    shippingCents: shipping,
    totalCents: subtotal + shipping,
    payment: pick(["PIX", "CARTAO_CREDITO", "PIX", "BOLETO"] as const),
  };
  s.orders.push(order);
  await save(c, s);
  return order;
}

/** O pedido mais recente ainda pago é cancelado na loja de teste (devolve o saldo da loja). */
export async function simulateStoreCancel(c: StoreConn, externalId?: string): Promise<ExtOrder | null> {
  const s = state(c);
  const o = externalId ? s.orders.find((x) => x.externalId === externalId) : [...s.orders].reverse().find((x) => x.status === "PAID");
  if (!o) return null;
  o.status = "CANCELLED";
  for (const l of o.lines) {
    const p = s.catalog.find((x) => x.id === l.externalProductId);
    if (p) p.stock += l.quantity;
  }
  await save(c, s);
  return o;
}

/** A loja de teste marca o envio (com rastreio) do pedido; se já estava enviado, marca entregue. */
export async function simulateStoreShipment(c: StoreConn, externalId: string): Promise<ExtOrder | null> {
  const s = state(c);
  const o = s.orders.find((x) => x.externalId === externalId && x.status === "PAID");
  if (!o) return null;
  o.fulfillment = o.fulfillment?.status === "ENVIADO" ? { ...o.fulfillment, status: "ENTREGUE" } : { status: "ENVIADO", trackingCode: `QB${String(Date.now()).slice(-9)}BR`, carrier: "Correios" };
  await save(c, s);
  return o;
}

/** Devolução de 1 peça do pedido na loja de teste (a loja devolve a peça ao próprio estoque e reembolsa o valor). */
export async function simulateStoreRefund(c: StoreConn, externalId: string): Promise<ExtOrder | null> {
  const s = state(c);
  const o = s.orders.find((x) => x.externalId === externalId && x.status === "PAID");
  if (!o) return null;
  const refunded = new Map<string, number>();
  for (const r of o.refunds ?? []) for (const l of r.lines) refunded.set(l.externalProductId ?? "", (refunded.get(l.externalProductId ?? "") ?? 0) + l.quantity);
  const line = [...o.lines].sort((a, b) => b.quantity - a.quantity).find((l) => l.quantity > (refunded.get(l.externalProductId ?? "") ?? 0));
  if (!line) return null;
  const p = s.catalog.find((x) => x.id === line.externalProductId);
  if (p) p.stock += 1;
  o.refunds = [...(o.refunds ?? []), { externalId: `r${(o.refunds?.length ?? 0) + 1}`, amountCents: line.unitPriceCents, restock: true, lines: [{ externalProductId: line.externalProductId, externalVariantId: line.externalVariantId, sku: line.sku, quantity: 1 }] }];
  await save(c, s);
  return o;
}

export async function simulateStoreCart(c: StoreConn): Promise<ExtCart> {
  const s = state(c);
  const p = pick(s.catalog.filter((x) => x.stock > 0));
  const customer = pick(s.customers);
  return { externalId: `cart${Date.now().toString(36)}`, customer, lines: [{ externalProductId: p.id, externalVariantId: null, sku: p.sku, name: p.name, quantity: 1, unitPriceCents: p.priceCents }], totalCents: p.priceCents, recoveryUrl: null, updatedAt: new Date().toISOString() };
}

/**
 * Alguém mexeu no estoque direto no painel da loja de teste (contagem, peça avariada, mercadoria lançada lá).
 * Escolhe um dos produtos ligados ao Jett; `force` fixa o item (SKU) e a diferença (usado nos testes).
 */
export async function simulateStoreStockEdit(c: StoreConn, linkedIds: string[], force?: { sku: string; delta: number }): Promise<{ externalId: string; sku: string; delta: number } | null> {
  const s = state(c);
  const pool = s.catalog.filter((p) => linkedIds.includes(p.id));
  const p = force ? s.catalog.find((x) => x.sku === force.sku) : pool.length ? pick(pool) : null;
  if (!p) return null;
  const delta = force?.delta ?? (p.stock > 2 && Math.random() < 0.5 ? -1 : 3);
  p.stock = Math.max(0, p.stock + delta);
  await save(c, s);
  return { externalId: p.id, sku: p.sku, delta };
}

/** Pedido criado na loja de teste e ainda sem pagamento: a loja já reserva (baixa) o saldo, como a maioria faz. */
export async function simulateStorePendingOrder(c: StoreConn, sku: string, quantity = 1): Promise<ExtOrder> {
  const s = state(c);
  const p = s.catalog.find((x) => x.sku === sku);
  if (!p) throw new Error("Produto não está na loja de teste.");
  p.stock -= quantity;
  const order: ExtOrder = {
    externalId: `o${s.nextOrder}`,
    number: String(s.nextOrder++),
    status: "PENDING",
    createdAt: new Date().toISOString(),
    customer: s.customers[0],
    lines: [{ externalProductId: p.id, externalVariantId: null, sku: p.sku, name: p.name, quantity, unitPriceCents: p.priceCents }],
    discountCents: 0,
    shippingCents: 0,
    totalCents: p.priceCents * quantity,
    payment: "BOLETO",
    paymentUrl: `${c.storeUrl.replace(/\/$/, "")}/pedido/o${s.nextOrder - 1}/pagar`,
  };
  s.orders.push(order);
  await save(c, s);
  return order;
}

/** O boleto do pedido pendente caiu (a loja não mexe de novo no saldo: já tinha reservado). */
export async function simulateStorePayment(c: StoreConn, externalId: string): Promise<ExtOrder | null> {
  const s = state(c);
  const o = s.orders.find((x) => x.externalId === externalId && x.status === "PENDING");
  if (!o) return null;
  o.status = "PAID";
  await save(c, s);
  return o;
}

/** Saldo que a loja de teste mostra para um item (usado nos testes). */
export function simulatedStock(c: StoreConn, sku: string) {
  return state(c).catalog.find((p) => p.sku === sku)?.stock ?? null;
}

/** Preço atual de um produto na loja de teste (para conferir o envio de preço). */
export function simulatedPrice(c: StoreConn, sku: string) {
  return state(c).catalog.find((p) => p.sku === sku)?.priceCents ?? null;
}
