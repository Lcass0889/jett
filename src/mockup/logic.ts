import { B } from "./base";
/**
 * Regras de negócio do mockup (funções que alteram um rascunho do estado).
 * O store executa cada ação sobre uma cópia: se a função lançar erro, nada é aplicado (atomicidade).
 */
import { allocateProportional, formatBRL } from "@/lib/money";
import { addDays, daysBetween, todayKey, type DateKey } from "@/lib/dates";
import { MARKETING_EMAIL_TYPES, EMAIL_TYPE_LABEL, FULFILLMENT_LABEL } from "@/lib/constants";
import { storeFulfillmentPushed } from "./extra-loja";
import { applyPromo } from "./extra-estoque-inteligente";
import type { MCampaign, MCustomer, MEmail, MOrder, MProduct, MRole, MockState, MApproval } from "./types";

export class MockError extends Error {}
const fail = (msg: string): never => {
  throw new MockError(msg);
};

let seq = 0;
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const nowIso = () => new Date().toISOString();
export const today = (s: MockState): DateKey => s.settings.referenceDate ?? todayKey(s.org.timezone);

export function me(s: MockState) {
  return s.users.find((u) => u.id === s.currentUserId)!;
}
export function role(s: MockState): MRole {
  return me(s).role;
}
const PERMS: Record<string, MRole[]> = {
  "rules:write": ["ADMIN"],
  "users:manage": ["ADMIN"],
  "settings:write": ["ADMIN", "GESTOR"],
  "knowledge:write": ["ADMIN", "GESTOR"],
  "approvals:review": ["ADMIN", "GESTOR"],
  "inventory:costs": ["ADMIN", "GESTOR"],
  "inventory:write": ["ADMIN", "GESTOR"],
  "orders:cancel": ["ADMIN", "GESTOR"],
  "returns:approve": ["ADMIN", "GESTOR"],
  "mail:approve": ["ADMIN", "GESTOR"],
  "pilot:write": ["ADMIN", "GESTOR"],
};
export function can(s: MockState, perm: string) {
  const allowed = PERMS[perm];
  return !allowed || allowed.includes(role(s));
}
export function assertCan(s: MockState, perm: string, msg = "Seu perfil não tem permissão para esta ação.") {
  if (!can(s, perm)) fail(msg);
}

export function audit(s: MockState, action: string, entity: string, detail: string, actorType: "USER" | "AI" | "SYSTEM" | "CUSTOMER" = "USER") {
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType, actor: actorType === "USER" ? me(s).name : actorType === "AI" ? "IA Jett (simulada)" : actorType === "CUSTOMER" ? "Cliente" : "Sistema", action, entity, detail });
  if (s.audit.length > 400) s.audit.length = 400;
}
export function notify(s: MockState, type: string, title: string, body?: string, href?: string) {
  s.notifications.unshift({ id: uid("ntf"), type, title, body, href, at: nowIso(), read: false });
  if (s.notifications.length > 80) s.notifications.length = 80;
}
function next(s: MockState, key: string) {
  s.counters[key] = (s.counters[key] ?? 0) + 1;
  return s.counters[key];
}
const product = (s: MockState, id: string) => s.products.find((p) => p.id === id) ?? fail("Produto não encontrado.");
export const customerName = (s: MockState, id: string | null) => (id ? s.customers.find((c) => c.id === id)?.name ?? "—" : "Venda anônima");

// ------------------------------------------------------------------ estoque (FIFO)

export function consumeFifo(s: MockState, productId: string, warehouseId: string | null, qty: number) {
  const p = product(s, productId);
  const lots = s.lots
    .filter((l) => l.productId === productId && l.quantityRemaining > 0 && (!warehouseId || l.warehouseId === warehouseId))
    .sort((a, b) => `${a.receivedAt ? "1" + a.receivedAt : "0"}|${a.createdAt}|${a.id}`.localeCompare(`${b.receivedAt ? "1" + b.receivedAt : "0"}|${b.createdAt}|${b.id}`));
  const available = lots.reduce((a, l) => a + l.quantityRemaining, 0);
  if (available < qty) fail(`Estoque insuficiente para ${p.sku}: disponível ${available}, solicitado ${qty}.`);
  let need = qty;
  const takes: { lotId: string; quantity: number; unitCostCents: number | null; warehouseId: string }[] = [];
  for (const l of lots) {
    if (need <= 0) break;
    const take = Math.min(need, l.quantityRemaining);
    l.quantityRemaining -= take;
    takes.push({ lotId: l.id, quantity: take, unitCostCents: l.unitCostCents, warehouseId: l.warehouseId });
    need -= take;
  }
  p.quantity -= qty;
  return takes;
}

function lowStockCheck(s: MockState, p: MProduct) {
  if (p.tracksStock && p.active && p.quantity <= p.minQuantity) notify(s, "ESTOQUE_BAIXO", `${p.quantity <= 0 ? "Sem estoque" : "Estoque baixo"}: ${p.sku}`, `${p.name} — saldo ${p.quantity}, mínimo ${p.minQuantity}.`, `/mockup/inventario/sku/${p.id}`);
}

export function addLot(
  s: MockState,
  i: { productId: string; warehouseId: string; quantity: number; unitCostCents: number | null; receivedAt: DateKey | null; sourceType: MockState["lots"][number]["sourceType"]; purchaseId?: string | null; purchaseItemId?: string | null; reason: string; movementType: string; atIso?: string },
) {
  if (!Number.isInteger(i.quantity) || i.quantity <= 0) fail("Quantidade deve ser positiva.");
  const lot = {
    id: uid("lot"),
    productId: i.productId,
    warehouseId: i.warehouseId,
    purchaseId: i.purchaseId ?? null,
    purchaseItemId: i.purchaseItemId ?? null,
    receivedAt: i.receivedAt,
    createdAt: i.receivedAt ?? today(s),
    quantityReceived: i.quantity,
    quantityRemaining: i.quantity,
    quantityTransferredOut: 0,
    unitCostCents: i.unitCostCents,
    sourceType: i.sourceType,
  };
  s.lots.push(lot);
  product(s, i.productId).quantity += i.quantity;
  s.movements.unshift({ id: uid("mov"), productId: i.productId, lotId: lot.id, warehouseId: i.warehouseId, type: i.movementType, quantityDelta: i.quantity, reason: i.reason, actor: me(s).name, at: i.atIso ?? (i.receivedAt ? `${i.receivedAt}T15:00:00.000Z` : nowIso()) });
  return lot;
}

export function createProduct(s: MockState, input: Omit<MProduct, "id" | "quantity"> & { initialQuantity: number; initialUnitCostCents: number | null; warehouseId: string }) {
  assertCan(s, "inventory:write");
  const sku = input.sku.trim().toUpperCase();
  if (!sku) fail("Informe o SKU.");
  if (!/^[A-Z0-9._\-/]+$/.test(sku)) fail("SKU deve conter apenas letras, números, ponto, hífen ou barra.");
  if (s.products.some((p) => p.sku === sku)) fail(`O SKU ${sku} já existe nesta organização.`);
  if (input.name.trim().length < 2) fail("Informe o nome do produto.");
  if (input.priceCents < 0) fail("Preço não pode ser negativo.");
  const p: MProduct = { ...input, sku, id: uid("prd"), quantity: 0, minQuantity: input.tracksStock ? input.minQuantity : 0 };
  s.products.push(p);
  if (input.tracksStock && input.initialQuantity > 0)
    addLot(s, { productId: p.id, warehouseId: input.warehouseId, quantity: input.initialQuantity, unitCostCents: input.initialUnitCostCents, receivedAt: today(s), sourceType: "ADJUSTMENT", reason: "Estoque inicial informado no cadastro", movementType: "ADJUSTMENT_IN" });
  audit(s, "produto.criar", `Produto ${sku}`, p.name);
  return p;
}

export function updateProduct(s: MockState, id: string, patch: Partial<Pick<MProduct, "name" | "category" | "description" | "priceCents" | "minQuantity" | "active" | "baseName" | "variant">>) {
  assertCan(s, "inventory:write");
  const p = product(s, id);
  Object.assign(p, patch);
  audit(s, "produto.editar", `Produto ${p.sku}`, Object.keys(patch).join(", "));
}

export function adjustStock(s: MockState, i: { productId: string; warehouseId: string; delta: number; reason: string; unitCostCents?: number | null }) {
  assertCan(s, "inventory:write", "Ajustes de estoque exigem perfil de gestor ou administrador.");
  const p = product(s, i.productId);
  if (!p.tracksStock) fail("Este item não possui controle de estoque.");
  if (!Number.isInteger(i.delta) || i.delta === 0) fail("Informe uma quantidade inteira diferente de zero.");
  if (i.reason.trim().length < 5) fail("Informe o motivo do ajuste (mín. 5 caracteres).");
  if (i.delta > 0) addLot(s, { productId: p.id, warehouseId: i.warehouseId, quantity: i.delta, unitCostCents: i.unitCostCents ?? null, receivedAt: today(s), sourceType: "ADJUSTMENT", reason: i.reason, movementType: "ADJUSTMENT_IN" });
  else {
    let takes;
    try {
      takes = consumeFifo(s, p.id, i.warehouseId, -i.delta);
    } catch {
      fail("O ajuste deixaria o estoque negativo. Operação bloqueada.");
    }
    for (const t of takes!) s.movements.unshift({ id: uid("mov"), productId: p.id, lotId: t.lotId, warehouseId: t.warehouseId, type: "ADJUSTMENT_OUT", quantityDelta: -t.quantity, reason: i.reason, actor: me(s).name, at: nowIso() });
    lowStockCheck(s, p);
  }
  audit(s, "estoque.ajustar", `Produto ${p.sku}`, `${i.delta > 0 ? "+" : ""}${i.delta} — ${i.reason}`);
}

export function transferStock(s: MockState, i: { productId: string; from: string; to: string; quantity: number; reason: string }) {
  assertCan(s, "inventory:write");
  if (i.from === i.to) fail("Origem e destino devem ser diferentes.");
  const p = product(s, i.productId);
  const takes = consumeFifo(s, p.id, i.from, i.quantity);
  p.quantity += i.quantity;
  for (const t of takes) {
    const src = s.lots.find((l) => l.id === t.lotId)!;
    src.quantityTransferredOut += t.quantity;
    s.movements.unshift({ id: uid("mov"), productId: p.id, lotId: src.id, warehouseId: i.from, type: "TRANSFER_OUT", quantityDelta: -t.quantity, reason: i.reason, actor: me(s).name, at: nowIso() });
    const dest = { ...src, id: uid("lot"), warehouseId: i.to, quantityReceived: t.quantity, quantityRemaining: t.quantity, quantityTransferredOut: 0, sourceType: "TRANSFER" as const };
    s.lots.push(dest);
    s.movements.unshift({ id: uid("mov"), productId: p.id, lotId: dest.id, warehouseId: i.to, type: "TRANSFER_IN", quantityDelta: t.quantity, reason: i.reason, actor: me(s).name, at: nowIso() });
  }
  audit(s, "estoque.transferir", `Produto ${p.sku}`, `${i.quantity} un. — ${i.reason}`);
}

export function createPurchase(
  s: MockState,
  i: {
    supplierId: string;
    warehouseId: string;
    reference: string;
    orderedAt: DateKey;
    receivedAt: DateKey | null;
    items: { productId: string; quantity: number; unitCostCents: number }[];
    installments: { dueDate: DateKey; amountCents: number }[];
    payments: { installmentIndex: number; paidAt: DateKey; amountCents: number }[];
  },
) {
  assertCan(s, "inventory:write");
  if (!i.items.length) fail("Inclua ao menos um item.");
  if (i.reference && s.purchases.some((p) => p.reference === i.reference)) fail(`Já existe compra com a referência ${i.reference}.`);
  for (const it of i.items) {
    if (!Number.isInteger(it.quantity) || it.quantity <= 0) fail("Quantidade dos itens deve ser positiva.");
    if (it.unitCostCents < 0) fail("Custo não pode ser negativo.");
    if (!product(s, it.productId).tracksStock) fail("Serviços não podem ser comprados como mercadoria.");
  }
  if (i.receivedAt && i.receivedAt < i.orderedAt) fail("Recebimento não pode ser anterior ao pedido.");
  const purchase = {
    id: uid("cmp"),
    reference: i.reference || `CMP-${next(s, "purchase")}`,
    supplierId: i.supplierId,
    warehouseId: i.warehouseId,
    orderedAt: i.orderedAt,
    receivedAt: i.receivedAt,
    items: i.items.map((it) => ({ ...it, id: uid("pit") })),
    installments: [...i.installments]
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((x, n) => ({ id: uid("par"), number: n + 1, dueDate: x.dueDate, amountCents: x.amountCents, purchaseItemId: null, payments: [] as { id: string; paidAt: DateKey; amountCents: number; note?: string }[] })),
  };
  s.purchases.unshift(purchase);
  if (i.receivedAt)
    for (const it of purchase.items)
      addLot(s, { productId: it.productId, warehouseId: i.warehouseId, quantity: it.quantity, unitCostCents: it.unitCostCents, receivedAt: i.receivedAt, sourceType: "PURCHASE", purchaseId: purchase.id, purchaseItemId: it.id, reason: `Recebimento da compra ${purchase.reference}`, movementType: "PURCHASE_RECEIPT" });
  const sorted = [...i.installments].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  for (const pay of i.payments) {
    const orig = i.installments[pay.installmentIndex];
    const idx = sorted.indexOf(orig);
    if (idx >= 0) payInstallment(s, purchase.id, purchase.installments[idx].id, pay.amountCents, pay.paidAt, "Pagamento informado no cadastro");
  }
  const total = purchase.items.reduce((a, x) => a + x.quantity * x.unitCostCents, 0);
  const instTotal = purchase.installments.reduce((a, x) => a + x.amountCents, 0);
  audit(s, "compra.criar", `Compra ${purchase.reference}`, `${formatBRL(total)}${purchase.installments.length && instTotal !== total ? " — parcelas divergentes do custo (conciliar)" : ""}`);
  return purchase;
}

export function receivePurchase(s: MockState, purchaseId: string, at: DateKey) {
  assertCan(s, "inventory:write");
  const p = s.purchases.find((x) => x.id === purchaseId) ?? fail("Compra não encontrada.");
  if (p.receivedAt) return;
  p.receivedAt = at;
  for (const it of p.items)
    addLot(s, { productId: it.productId, warehouseId: p.warehouseId, quantity: it.quantity, unitCostCents: it.unitCostCents, receivedAt: at, sourceType: "PURCHASE", purchaseId: p.id, purchaseItemId: it.id, reason: `Recebimento da compra ${p.reference}`, movementType: "PURCHASE_RECEIPT" });
  audit(s, "compra.receber", `Compra ${p.reference}`, at);
}

export function payInstallment(s: MockState, purchaseId: string, installmentId: string, amountCents: number, paidAt: DateKey, note?: string) {
  assertCan(s, "inventory:write");
  const p = s.purchases.find((x) => x.id === purchaseId) ?? fail("Compra não encontrada.");
  const inst = p.installments.find((x) => x.id === installmentId) ?? fail("Parcela não encontrada.");
  if (!Number.isInteger(amountCents) || amountCents === 0) fail("Informe um valor diferente de zero.");
  const paid = inst.payments.reduce((a, x) => a + x.amountCents, 0);
  if (amountCents > inst.amountCents - paid) fail(`Pagamento acima do saldo da parcela (em aberto: ${formatBRL(inst.amountCents - paid)}).`);
  if (amountCents < 0 && -amountCents > paid) fail("Correção maior que o total pago na parcela.");
  inst.payments.push({ id: uid("pag"), paidAt, amountCents, note: note ?? (amountCents < 0 ? "Correção de lançamento" : undefined) });
  audit(s, amountCents > 0 ? "fornecedor.pagamento" : "fornecedor.correcao", `Compra ${p.reference} — parcela ${inst.number}`, formatBRL(amountCents));
}

// ------------------------------------------------------------------ vendas

export function maxDiscountPct(s: MockState, r: MRole = role(s)) {
  return Number(s.rules[`sales.maxDiscountPct.${r}`] ?? 0);
}

export type NewOrderInput = {
  customerId: string | null;
  channel: string;
  warehouseId: string;
  paymentMethod: string;
  receiptTracking: "TRACKED" | "UNKNOWN";
  items: { productId: string; quantity: number; unitPriceCents?: number }[];
  discountPct: number;
  receivables?: { dueDate: DateKey; amountCents: number }[];
  campaignId?: string | null;
  createdAtIso?: string;
};

export function createOrder(s: MockState, i: NewOrderInput): { order: MOrder; approvalId: string | null } {
  if (!i.items.length) fail("Inclua ao menos um item.");
  const items = i.items.map((it) => {
    const p = product(s, it.productId);
    if (!p.active) fail(`${p.sku} está inativo.`);
    if (!Number.isInteger(it.quantity) || it.quantity <= 0) fail("Quantidade deve ser um inteiro maior que zero.");
    const unit = it.unitPriceCents ?? p.priceCents;
    if (unit !== p.priceCents && role(s) === "OPERADOR") fail("Operadores não podem alterar o preço unitário. Use desconto dentro do limite ou solicite aprovação.");
    if (unit < 0) fail("Preço inválido.");
    return { p, quantity: it.quantity, unit };
  });
  const subtotal = items.reduce((a, x) => a + x.quantity * x.unit, 0);
  const pct = Math.max(0, i.discountPct || 0);
  const limit = maxDiscountPct(s);
  let approvalId: string | null = null;
  const appliedPct = pct > limit ? 0 : pct;
  const discount = Math.round((subtotal * appliedPct) / 100);
  const lineTotals = items.map((x) => x.quantity * x.unit);
  const lineDiscounts = allocateProportional(discount, lineTotals);
  const order: MOrder = {
    id: uid("ped"),
    number: next(s, "order"),
    customerId: i.customerId,
    channel: i.channel,
    status: "DRAFT",
    fulfillment: "AGUARDANDO_PREPARACAO",
    paymentMethod: i.paymentMethod,
    receiptTracking: i.receiptTracking,
    warehouseId: i.warehouseId,
    items: items.map((x, idx) => ({
      id: uid("itm"),
      productId: x.p.id,
      sku: x.p.sku,
      name: x.p.name,
      quantity: x.quantity,
      unitPriceCents: x.unit,
      discountCents: lineDiscounts[idx],
      totalCents: lineTotals[idx] - lineDiscounts[idx],
      tracksStock: x.p.tracksStock,
      returnedQuantity: 0,
      allocations: [],
    })),
    subtotalCents: subtotal,
    discountCents: discount,
    totalCents: subtotal - discount,
    receipts: [],
    receivables: i.receivables ?? [],
    history: [],
    campaignId: i.campaignId ?? null,
    createdAt: i.createdAtIso ?? nowIso(),
    confirmedAt: null,
    cancelledAt: null,
    createdBy: me(s).name,
  };
  s.orders.unshift(order);
  if (pct > limit) {
    approvalId = requestApproval(s, {
      actionType: "DESCONTO_EXCECIONAL",
      summary: `Desconto de ${pct}% no pedido #${order.number} (${customerName(s, order.customerId)}) — limite do perfil: ${limit}%`,
      payload: { orderId: order.id, pct },
      reason: `Desconto acima do limite de ${limit}% para ${me(s).role.toLowerCase()}.`,
      requestedByType: "USER",
    });
  }
  audit(s, "pedido.criar", `Pedido #${order.number}`, `${formatBRL(order.totalCents)} — rascunho`);
  return { order, approvalId };
}

export function recalcOrder(o: MOrder, pct: number) {
  const lineTotals = o.items.map((x) => x.quantity * x.unitPriceCents);
  o.subtotalCents = lineTotals.reduce((a, b) => a + b, 0);
  o.discountCents = Math.round((o.subtotalCents * pct) / 100);
  const parts = allocateProportional(o.discountCents, lineTotals);
  o.items.forEach((it, idx) => {
    it.discountCents = parts[idx];
    it.totalCents = lineTotals[idx] - parts[idx];
  });
  o.totalCents = o.subtotalCents - o.discountCents;
}

export function confirmOrder(s: MockState, orderId: string, atIso?: string) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Pedido não encontrado.");
  if (o.status === "CONFIRMED") return { already: true }; // idempotente: não baixa estoque de novo
  if (o.status === "CANCELLED") fail("Pedido cancelado não pode ser confirmado.");
  const at = atIso ?? nowIso();
  const soldAt = at.slice(0, 10);
  for (const it of o.items) {
    if (!it.tracksStock) continue; // serviço: sem movimentação de estoque
    const takes = consumeFifo(s, it.productId, o.warehouseId, it.quantity);
    const revenue = allocateProportional(it.totalCents, takes.map((t) => t.quantity));
    takes.forEach((t, idx) => {
      it.allocations.push({ id: uid("alc"), lotId: t.lotId, quantity: t.quantity, unitCostCents: t.unitCostCents, netRevenueCents: revenue[idx], returnedQuantity: 0, returnedRevenueCents: 0, reversed: false });
      s.movements.unshift({ id: uid("mov"), productId: it.productId, lotId: t.lotId, warehouseId: t.warehouseId, type: "SALE", quantityDelta: -t.quantity, reason: `Venda #${o.number}`, actor: o.createdBy, at, orderId: o.id });
    });
    void soldAt;
  }
  o.status = "CONFIRMED";
  o.confirmedAt = at;
  o.history.push({ at, from: null, to: "AGUARDANDO_PREPARACAO", by: me(s).name, note: "Pedido confirmado" });
  // efeitos integrados (idempotentes por chave de evento)
  const c = o.customerId ? s.customers.find((x) => x.id === o.customerId) : null;
  if (c?.email && !s.emails.some((e) => e.eventKey === `order-confirmed:${o.id}`)) {
    s.emails.unshift(buildEmail(s, { customerId: c.id, orderId: o.id, type: "CONFIRMACAO_COMPRA", eventKey: `order-confirmed:${o.id}`, at }));
  }
  for (const op of s.opportunities) if (op.relatedOrderId === o.id) op.stage = "GANHO";
  if (o.campaignId) {
    const camp = s.campaigns.find((x) => x.id === o.campaignId);
    const rec = camp?.recipients.find((r) => r.customerId === o.customerId);
    if (rec) rec.attributedOrderId = o.id;
  }
  for (const it of o.items) if (it.tracksStock) lowStockCheck(s, product(s, it.productId));
  audit(s, "pedido.confirmar", `Pedido #${o.number}`, `${formatBRL(o.totalCents)} — ${o.items.map((i) => `${i.quantity}× ${i.sku}`).join(", ")}`);
  return { already: false };
}

export function cancelOrder(s: MockState, orderId: string, reason: string, opts?: { system?: boolean }) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Pedido não encontrado.");
  if (o.status === "CANCELLED") return { already: true };
  const actor = opts?.system ? "Integração com a loja" : me(s).name;
  if (o.status === "CONFIRMED" && !opts?.system) assertCan(s, "orders:cancel", "Cancelar venda confirmada exige perfil de gestor ou administrador.");
  if (o.items.some((i) => i.returnedQuantity > 0)) fail("Pedido com devolução registrada não pode ser cancelado; trate pela devolução.");
  const at = nowIso();
  if (o.status === "CONFIRMED") {
    for (const it of o.items)
      for (const a of it.allocations) {
        if (a.reversed) continue;
        a.reversed = true;
        const lot = s.lots.find((l) => l.id === a.lotId)!;
        lot.quantityRemaining += a.quantity;
        product(s, it.productId).quantity += a.quantity;
        s.movements.unshift({ id: uid("mov"), productId: it.productId, lotId: a.lotId, warehouseId: lot.warehouseId, type: "SALE_REVERSAL", quantityDelta: a.quantity, reason: `Cancelamento #${o.number}: ${reason}`, actor, at, orderId: o.id });
      }
    const received = o.receipts.reduce((a, r) => a + r.amountCents, 0);
    if (received > 0) o.receipts.push({ id: uid("rec"), at: at.slice(0, 10), amountCents: -received, note: "Reversão registrada por cancelamento (sem estorno real)" });
  }
  o.status = "CANCELLED";
  o.cancelledAt = at;
  audit(s, "pedido.cancelar", `Pedido #${o.number}`, reason || "sem motivo", opts?.system ? "SYSTEM" : "USER");
  return { already: false };
}

export function registerReceipt(s: MockState, orderId: string, amountCents: number, at: DateKey) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Pedido não encontrado.");
  if (o.status !== "CONFIRMED") fail("Recebimentos só podem ser registrados em vendas confirmadas.");
  if (!Number.isInteger(amountCents) || amountCents <= 0) fail("Informe um valor positivo.");
  const received = o.receipts.reduce((a, r) => a + r.amountCents, 0);
  const net = orderNetTotal(o);
  if (received + amountCents > net) fail(`Valor acima do saldo a receber (${formatBRL(net - received)}).`);
  o.receipts.push({ id: uid("rec"), at, amountCents });
  o.receiptTracking = "TRACKED";
  audit(s, "pedido.recebimento", `Pedido #${o.number}`, formatBRL(amountCents));
}

export function orderNetTotal(o: MOrder) {
  const returned = o.items.reduce((a, it) => a + it.allocations.reduce((b, x) => b + x.returnedRevenueCents, 0) + (it.tracksStock ? 0 : 0), 0);
  return o.totalCents - returned;
}

const FULFILLMENT_NEXT: Record<string, string[]> = {
  AGUARDANDO_PREPARACAO: ["EM_PREPARACAO", "ENVIADO", "CONCLUIDO", "NAO_APLICAVEL"],
  EM_PREPARACAO: ["ENVIADO", "CONCLUIDO"],
  ENVIADO: ["CONCLUIDO"],
  CONCLUIDO: [],
  NAO_APLICAVEL: ["CONCLUIDO"],
};
export const allowedFulfillment = (from: string) => FULFILLMENT_NEXT[from] ?? [];

export function setFulfillment(s: MockState, orderId: string, to: string, note?: string, opts?: { fromStore?: boolean }) {
  const o = s.orders.find((x) => x.id === orderId) ?? fail("Pedido não encontrado.");
  if (o.status !== "CONFIRMED") fail("Somente pedidos confirmados têm acompanhamento de entrega.");
  if (o.fulfillment === to) return { already: true }; // repetição não duplica histórico nem tarefa
  if (!allowedFulfillment(o.fulfillment).includes(to)) fail("Transição de status não permitida.");
  const at = nowIso();
  o.history.push({ at, from: o.fulfillment, to, by: opts?.fromStore ? "Integração com a loja" : me(s).name, note });
  o.fulfillment = to;
  if (to === "CONCLUIDO" && o.customerId) {
    const key = `order-completed:${o.id}`;
    if (!s.tasks.some((t) => t.eventKey === key))
      s.tasks.unshift({ id: uid("tsk"), customerId: o.customerId, orderId: o.id, title: `Acompanhamento pós-entrega do pedido #${o.number}`, dueAt: addDays(today(s), 3), status: "ABERTA", assignedTo: me(s).name, eventKey: key, createdAt: at });
    const c = s.customers.find((x) => x.id === o.customerId);
    if (c?.email && !s.emails.some((e) => e.eventKey === `satisfaction:${o.id}`)) s.emails.unshift(buildEmail(s, { customerId: c.id, orderId: o.id, type: "PESQUISA_SATISFACAO", eventKey: `satisfaction:${o.id}`, at }));
  }
  // veio da própria loja: não manda de volta
  if (!opts?.fromStore && (to === "ENVIADO" || to === "CONCLUIDO")) storeFulfillmentPushed(s, o.id, FULFILLMENT_LABEL[to] ?? to);
  audit(s, "pedido.status", `Pedido #${o.number}`, `${o.history.at(-1)!.from} → ${to}`, opts?.fromStore ? "SYSTEM" : "USER");
  return { already: false };
}

export function createQuote(s: MockState, i: { customerId: string; items: { productId: string; quantity: number }[]; validDays: number }) {
  if (!i.items.length) fail("Inclua itens no orçamento.");
  const items = i.items.map((x) => {
    const p = product(s, x.productId);
    if (x.quantity <= 0) fail("Quantidade inválida.");
    return { productId: p.id, sku: p.sku, name: p.name, quantity: x.quantity, unitPriceCents: p.priceCents };
  });
  const q = { id: uid("orc"), number: next(s, "quote"), customerId: i.customerId, state: "ENVIADO", items, totalCents: items.reduce((a, x) => a + x.quantity * x.unitPriceCents, 0), expirationDate: addDays(today(s), i.validDays), convertedOrderId: null, createdAt: nowIso() };
  s.quotes.unshift(q);
  s.opportunities.unshift({ id: uid("opo"), customerId: i.customerId, title: `Orçamento #${q.number}`, stage: "NEGOCIACAO", estimatedValueCents: q.totalCents, relatedOrderId: null, createdAt: nowIso() });
  audit(s, "orcamento.criar", `Orçamento #${q.number}`, formatBRL(q.totalCents));
  return q;
}

/** Converte orçamento em pedido rascunho (sem baixar estoque até a confirmação). Idempotente. */
export function convertQuote(s: MockState, quoteId: string) {
  const q = s.quotes.find((x) => x.id === quoteId) ?? fail("Orçamento não encontrado.");
  if (q.convertedOrderId) return s.orders.find((o) => o.id === q.convertedOrderId)!;
  if (q.expirationDate < today(s)) fail("Orçamento expirado.");
  const { order } = createOrder(s, {
    customerId: q.customerId,
    channel: "B2B",
    warehouseId: s.warehouses[0].id,
    paymentMethod: "BOLETO",
    receiptTracking: "TRACKED",
    items: q.items.map((x) => ({ productId: x.productId, quantity: x.quantity, unitPriceCents: x.unitPriceCents })),
    discountPct: 0,
  });
  q.state = "CONVERTIDO";
  q.convertedOrderId = order.id;
  const op = s.opportunities.find((x) => x.title === `Orçamento #${q.number}`);
  if (op) op.relatedOrderId = order.id;
  audit(s, "orcamento.converter", `Orçamento #${q.number}`, `Pedido #${order.number} (rascunho, sem baixa de estoque)`);
  return order;
}

// ------------------------------------------------------------------ CRM

export function customerStats(s: MockState, c: MCustomer) {
  const orders = s.orders.filter((o) => o.customerId === c.id && o.status === "CONFIRMED");
  const total = orders.reduce((a, o) => a + orderNetTotal(o), 0);
  const last = orders.map((o) => o.confirmedAt!).sort().at(-1) ?? null;
  const ref = today(s);
  const tags: string[] = [];
  const cfg = s.settings.crm;
  if (c.manualTags.includes("VIP") || total >= cfg.vipMinTotalCents) tags.push("VIP");
  if (orders.length >= cfg.recurringMinOrders) tags.push("Recorrente");
  if (orders.length <= 1 && daysBetween(c.createdAt, ref) <= cfg.newCustomerDays) tags.push("Novo");
  const lastKey = last ? last.slice(0, 10) : null;
  if ((lastKey && daysBetween(lastKey, ref) > cfg.inactiveDays) || (!lastKey && daysBetween(c.createdAt, ref) > cfg.inactiveDays)) tags.push("Inativo");
  return { orders: orders.length, totalCents: total, lastPurchase: last, tags };
}

export function upsertCustomer(s: MockState, c: Partial<MCustomer> & { name: string }) {
  if (c.name.trim().length < 2) fail("Informe o nome.");
  if (c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) fail("E-mail inválido.");
  if (c.id) {
    const cur = s.customers.find((x) => x.id === c.id) ?? fail("Cliente não encontrado.");
    if (cur.marketingAllowed !== c.marketingAllowed && c.marketingAllowed !== undefined) audit(s, "cliente.consentimento", `Cliente ${cur.name}`, c.marketingAllowed ? "Permitiu marketing" : "Revogou marketing");
    Object.assign(cur, c);
    audit(s, "cliente.editar", `Cliente ${cur.name}`, "dados atualizados");
    return cur;
  }
  const n: MCustomer = { id: uid("cli"), type: "PF", email: null, phone: null, preferredChannel: "EMAIL", marketingAllowed: false, manualTags: [], createdAt: today(s), ...c };
  s.customers.unshift(n);
  audit(s, "cliente.criar", `Cliente ${n.name}`, n.type);
  return n;
}

export function createTicket(s: MockState, i: { customerId: string; orderId: string | null; type: string; description: string }) {
  if (i.description.trim().length < 5) fail("Descreva a solicitação.");
  const t = { id: uid("tkt"), number: next(s, "ticket"), customerId: i.customerId, orderId: i.orderId, type: i.type, status: "ABERTA", description: i.description, createdAt: nowIso(), history: [{ at: nowIso(), text: "Solicitação aberta", by: me(s).name }] };
  s.tickets.unshift(t);
  audit(s, "suporte.abrir", `Solicitação #${t.number}`, i.type);
  return t;
}

const TICKET_NEXT: Record<string, string[]> = { ABERTA: ["EM_ANALISE", "ENCERRADA"], EM_ANALISE: ["ENCERRADA"], ENCERRADA: [] };
export function setTicketStatus(s: MockState, id: string, to: string, resolution?: string) {
  const t = s.tickets.find((x) => x.id === id) ?? fail("Solicitação não encontrada.");
  if (t.status === to) return;
  if (!TICKET_NEXT[t.status]?.includes(to)) fail("Transição não permitida.");
  t.status = to;
  if (resolution) t.resolution = resolution;
  t.history.push({ at: nowIso(), text: `Status: ${to}${resolution ? ` — ${resolution}` : ""}`, by: me(s).name });
  audit(s, "suporte.status", `Solicitação #${t.number}`, to);
}

/** Devolução aprovada: registra quantidade, condição, reversão de receita e retorno ao estoque só se vendável e autorizado. */
export function registerReturn(s: MockState, i: { orderId: string; itemId: string; quantity: number; condition: "VENDAVEL" | "AVARIADO"; restock: boolean; ticketId?: string | null }, opts?: { fromStore?: boolean }) {
  // devolução feita na loja virtual já foi aprovada lá
  if (!opts?.fromStore) assertCan(s, "returns:approve", "Devoluções precisam ser aprovadas por gestor ou administrador.");
  const actor = opts?.fromStore ? "Integração com a loja" : me(s).name;
  const o = s.orders.find((x) => x.id === i.orderId) ?? fail("Pedido não encontrado.");
  if (o.status !== "CONFIRMED") fail("Devolução só se aplica a vendas confirmadas.");
  const it = o.items.find((x) => x.id === i.itemId) ?? fail("Item não encontrado.");
  const available = it.quantity - it.returnedQuantity;
  if (!Number.isInteger(i.quantity) || i.quantity <= 0 || i.quantity > available) fail(`Quantidade inválida (máx. ${available}).`);
  const restock = i.restock && i.condition === "VENDAVEL" && it.tracksStock;
  const revenueBefore = Math.floor((it.totalCents * it.returnedQuantity) / it.quantity);
  const revenueAfter = Math.floor((it.totalCents * (it.returnedQuantity + i.quantity)) / it.quantity);
  let revenue = revenueAfter - revenueBefore;
  let left = i.quantity;
  // devolve primeiro as alocações mais recentes (ordem inversa do FIFO)
  for (const a of [...it.allocations].reverse()) {
    if (left <= 0 || a.reversed) continue;
    const q = Math.min(left, a.quantity - a.returnedQuantity);
    if (q <= 0) continue;
    const r = left === q ? revenue : Math.round((revenue * q) / left);
    a.returnedQuantity += q;
    a.returnedRevenueCents += r;
    revenue -= r;
    left -= q;
    if (restock) {
      const lot = s.lots.find((l) => l.id === a.lotId)!;
      lot.quantityRemaining += q;
      product(s, it.productId).quantity += q;
      s.movements.unshift({ id: uid("mov"), productId: it.productId, lotId: lot.id, warehouseId: lot.warehouseId, type: "RETURN", quantityDelta: q, reason: `Devolução do pedido #${o.number} (vendável)`, actor, at: nowIso(), orderId: o.id });
    }
  }
  it.returnedQuantity += i.quantity;
  if (i.ticketId) {
    const t = s.tickets.find((x) => x.id === i.ticketId);
    t?.history.push({ at: nowIso(), text: `Devolução aprovada: ${i.quantity}× ${it.sku} (${i.condition === "VENDAVEL" ? "vendável" : "avariado"}; ${restock ? "retornou ao estoque" : "não retornou ao estoque"})`, by: me(s).name });
  }
  audit(s, "devolucao.registrar", `Pedido #${o.number}`, `${i.quantity}× ${it.sku} — ${i.condition}${restock ? ", retorno ao estoque" : ", sem retorno ao estoque"}`, opts?.fromStore ? "SYSTEM" : "USER");
}

export function createTask(s: MockState, i: { customerId: string; orderId?: string | null; title: string; dueAt: DateKey; assignedTo?: string }, by: "USER" | "AI" = "USER") {
  if (i.title.trim().length < 3) fail("Informe o título da tarefa.");
  const t = { id: uid("tsk"), customerId: i.customerId, orderId: i.orderId ?? null, title: i.title, dueAt: i.dueAt, status: "ABERTA" as const, assignedTo: i.assignedTo ?? me(s).name, createdAt: nowIso() };
  s.tasks.unshift(t);
  audit(s, "tarefa.criar", `Tarefa`, i.title, by);
  return t;
}

export function setTaskStatus(s: MockState, id: string, status: "ABERTA" | "CONCLUIDA" | "CANCELADA") {
  const t = s.tasks.find((x) => x.id === id) ?? fail("Tarefa não encontrada.");
  t.status = status;
  audit(s, "tarefa.status", "Tarefa", `${t.title} → ${status}`);
}

export function addSatisfaction(s: MockState, i: { orderId: string; score: number; comment: string; source: "MANUAL" | "SIMULADO" }) {
  const o = s.orders.find((x) => x.id === i.orderId) ?? fail("Pedido não encontrado.");
  if (!o.customerId) fail("Pedido sem cliente identificado.");
  if (!Number.isInteger(i.score) || i.score < 1 || i.score > 5) fail("Nota deve ser de 1 a 5.");
  if (s.satisfaction.some((x) => x.orderId === o.id)) fail("Já existe resposta de satisfação para este pedido.");
  s.satisfaction.unshift({ id: uid("sat"), customerId: o.customerId!, orderId: o.id, score: i.score, comment: i.comment, source: i.source, createdAt: nowIso() });
  audit(s, "satisfacao.registrar", `Pedido #${o.number}`, `nota ${i.score} (${i.source === "SIMULADO" ? "simulada" : "manual"})`);
}

// ------------------------------------------------------------------ MailX

const TEMPLATES: Record<string, { subject: string; body: string }> = {
  CONFIRMACAO_COMPRA: { subject: "Recebemos seu pedido #{{pedido}}", body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} foi confirmado.\n\nItens:\n{{itens}}\n\nTotal: {{total}}\n\nAvisaremos sobre cada atualização. Obrigado por comprar com a {{empresa}}." },
  ATUALIZACAO_PEDIDO: { subject: "Atualização do pedido #{{pedido}}", body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} está com status: {{status}}.\n\nQualquer dúvida, responda este e-mail.\n\nEquipe {{empresa}}" },
  PESQUISA_SATISFACAO: { subject: "Como foi sua experiência com o pedido #{{pedido}}?", body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} foi concluído. Pode nos dar uma nota de 1 a 5 e contar como foi?\n\nSua opinião nos ajuda a melhorar.\n\nEquipe {{empresa}}" },
  REATIVACAO: { subject: "{{cliente}}, temos novidades para você", body: "Olá, {{cliente}}!\n\nFaz um tempo desde sua última compra. Separamos algumas novidades que combinam com o que você já levou.\n\nEquipe {{empresa}}\n\nPara não receber mais ofertas, responda com SAIR." },
  OFERTA_PERSONALIZADA: { subject: "Uma sugestão para você, {{cliente}}", body: "Olá, {{cliente}}!\n\nCom base nas suas compras, achamos que você vai gostar de {{produto}}.\n\nEquipe {{empresa}}\n\nPara não receber mais ofertas, responda com SAIR." },
  ACOMPANHAMENTO: { subject: "Tudo certo com seu pedido #{{pedido}}?", body: "Olá, {{cliente}}!\n\nQueremos saber se está tudo certo com o pedido #{{pedido}}. Se precisar de ajuda com uso, troca ou dúvidas, é só responder.\n\nEquipe {{empresa}}" },
};
export const EMAIL_TEMPLATES = TEMPLATES;

export function renderTemplate(s: MockState, type: string, ctx: { customerId?: string | null; orderId?: string | null; productName?: string }) {
  const t = TEMPLATES[type] ?? { subject: EMAIL_TYPE_LABEL[type] ?? "Mensagem", body: "Olá, {{cliente}}!\n\n" };
  const c = ctx.customerId ? s.customers.find((x) => x.id === ctx.customerId) : null;
  const o = ctx.orderId ? s.orders.find((x) => x.id === ctx.orderId) : null;
  const vars: Record<string, string> = {
    cliente: c?.name.split(" ")[0] ?? "cliente",
    pedido: o ? String(o.number) : "—",
    itens: o ? o.items.map((i) => `• ${i.quantity}× ${i.name} — ${formatBRL(i.totalCents)}`).join("\n") : "—",
    total: o ? formatBRL(o.totalCents) : "—",
    status: o ? o.fulfillment : "—",
    empresa: s.settings.company.displayName || s.org.name,
    produto: ctx.productName ?? "nossos produtos",
  };
  const fill = (x: string) => x.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "");
  return { subject: fill(t.subject), body: fill(t.body) };
}

function buildEmail(s: MockState, i: { customerId: string | null; orderId: string | null; type: string; eventKey?: string; at?: string; createdByAi?: boolean; subject?: string; body?: string; campaignId?: string | null }): MEmail {
  const c = i.customerId ? s.customers.find((x) => x.id === i.customerId) : null;
  const r = renderTemplate(s, i.type, { customerId: i.customerId, orderId: i.orderId });
  return {
    id: uid("eml"),
    customerId: i.customerId,
    orderId: i.orderId,
    campaignId: i.campaignId ?? null,
    type: i.type,
    marketing: MARKETING_EMAIL_TYPES.has(i.type),
    toEmail: c?.email ?? null,
    subject: i.subject ?? r.subject,
    body: i.body ?? r.body,
    state: "RASCUNHO",
    version: 1,
    approvedVersion: null,
    approvedBy: null,
    scheduledAt: null,
    sentAt: null,
    createdByAi: !!i.createdByAi,
    eventKey: i.eventKey,
    createdAt: i.at ?? nowIso(),
    updatedAt: i.at ?? nowIso(),
  };
}

export function createEmail(s: MockState, i: { customerId: string | null; orderId: string | null; type: string; subject?: string; body?: string; createdByAi?: boolean }) {
  if (i.orderId && i.customerId) {
    const o = s.orders.find((x) => x.id === i.orderId);
    if (o && o.customerId !== i.customerId) fail("O pedido não pertence a este cliente.");
  }
  const e = buildEmail(s, i);
  if (!e.toEmail) fail("Cliente sem e-mail cadastrado.");
  s.emails.unshift(e);
  audit(s, "email.rascunho", `E-mail ${EMAIL_TYPE_LABEL[i.type] ?? i.type}`, customerName(s, i.customerId), i.createdByAi ? "AI" : "USER");
  return e;
}

export function updateEmail(s: MockState, id: string, patch: { subject: string; body: string }) {
  const e = s.emails.find((x) => x.id === id) ?? fail("E-mail não encontrado.");
  if (e.state === "ENVIADO_SIMULADO") fail("E-mails já enviados (simulação) não podem ser editados.");
  if (e.subject === patch.subject && e.body === patch.body) return;
  const wasApproved = e.state === "APROVADO" || e.state === "AGENDADO" || e.state === "AGUARDANDO_APROVACAO";
  e.subject = patch.subject;
  e.body = patch.body;
  e.version += 1;
  e.updatedAt = nowIso();
  if (wasApproved) {
    e.state = "RASCUNHO";
    e.scheduledAt = null;
    for (const a of s.approvals) if (a.state === "PENDENTE" && a.payload.emailId === e.id) a.state = "REJEITADA", (a.result = "Substituída: conteúdo alterado após a solicitação.");
  }
  audit(s, "email.editar", `E-mail ${e.subject}`, wasApproved ? `versão ${e.version} — exige nova aprovação` : `versão ${e.version}`);
}

export function submitEmail(s: MockState, id: string) {
  const e = s.emails.find((x) => x.id === id) ?? fail("E-mail não encontrado.");
  if (e.state !== "RASCUNHO" && e.state !== "REJEITADO") fail("Somente rascunhos podem ser enviados para aprovação.");
  e.state = "AGUARDANDO_APROVACAO";
  requestApproval(s, { actionType: "ENVIO_EMAIL", summary: `E-mail “${e.subject}” para ${customerName(s, e.customerId)} (v${e.version})`, payload: { emailId: e.id }, reason: "Envio de e-mail exige revisão humana.", requestedByType: "USER", version: e.version });
  audit(s, "email.solicitar_aprovacao", `E-mail ${e.subject}`, `v${e.version}`);
}

export function approveEmail(s: MockState, id: string, approve: boolean, reason?: string) {
  assertCan(s, "mail:approve", "Somente gestor ou administrador aprova e-mails.");
  const e = s.emails.find((x) => x.id === id) ?? fail("E-mail não encontrado.");
  if (e.state !== "AGUARDANDO_APROVACAO") fail("Este e-mail não está aguardando aprovação.");
  if (approve) {
    e.state = "APROVADO";
    e.approvedVersion = e.version;
    e.approvedBy = me(s).name;
  } else {
    e.state = "REJEITADO";
    e.rejectionReason = reason || "Sem motivo informado";
  }
  for (const a of s.approvals)
    if (a.state === "PENDENTE" && a.payload.emailId === e.id) {
      a.state = approve ? "EXECUTADA" : "REJEITADA";
      a.reviewedBy = me(s).name;
      a.reviewedAt = nowIso();
      a.result = approve ? `Aprovado (versão ${e.version}).` : `Rejeitado: ${e.rejectionReason}`;
    }
  audit(s, approve ? "email.aprovar" : "email.rejeitar", `E-mail ${e.subject}`, approve ? `versão ${e.version}` : e.rejectionReason ?? "");
}

export function scheduleEmail(s: MockState, id: string, atIso: string) {
  const e = s.emails.find((x) => x.id === id) ?? fail("E-mail não encontrado.");
  if (e.state !== "APROVADO") fail("Somente e-mails aprovados podem ser agendados.");
  e.state = "AGENDADO";
  e.scheduledAt = atIso;
  audit(s, "email.agendar", `E-mail ${e.subject}`, atIso);
}

/** Envio simulado: revalida aprovação, versão e permissão de marketing; idempotente. */
export function sendEmail(s: MockState, id: string, system = false) {
  const e = s.emails.find((x) => x.id === id) ?? fail("E-mail não encontrado.");
  if (e.state === "ENVIADO_SIMULADO") return { already: true };
  if (e.state !== "APROVADO" && e.state !== "AGENDADO") fail("O e-mail precisa estar aprovado.");
  if (e.approvedVersion !== e.version) fail("O conteúdo mudou após a aprovação. Solicite nova aprovação.");
  const c = e.customerId ? s.customers.find((x) => x.id === e.customerId) : null;
  if (!e.toEmail) fail("Destinatário sem e-mail.");
  if (e.marketing && !c?.marketingAllowed) {
    audit(s, "email.bloqueado", `E-mail ${e.subject}`, "Cliente sem permissão de marketing", system ? "SYSTEM" : "USER");
    fail(`Envio bloqueado: ${c?.name ?? "o cliente"} não autorizou comunicações de marketing.`);
  }
  e.state = "ENVIADO_SIMULADO";
  e.sentAt = nowIso();
  audit(s, "email.envio_simulado", `E-mail ${e.subject}`, `para ${e.toEmail} (simulado — nenhum e-mail real foi enviado)`, system ? "SYSTEM" : "USER");
  return { already: false };
}

export function segmentCustomers(s: MockState, seg: MCampaign["segment"]) {
  const ref = today(s);
  return s.customers.filter((c) => {
    const st = customerStats(s, c);
    if (seg.type === "TODOS_COM_PERMISSAO") return true;
    if (seg.type === "TAG") return st.tags.includes(seg.tag ?? "");
    if (seg.type === "INATIVOS") return st.lastPurchase ? daysBetween(st.lastPurchase.slice(0, 10), ref) > (seg.days ?? 90) : true;
    if (seg.type === "INTERESSE_PRODUTO") {
      const p = s.products.find((x) => x.id === seg.productId);
      if (!p) return false;
      const bought = s.orders.some((o) => o.customerId === c.id && o.status === "CONFIRMED" && o.items.some((i) => {
        const ip = s.products.find((x) => x.id === i.productId);
        return ip && (ip.category === p.category || (ip.baseName && ip.baseName === p.baseName));
      }));
      const talked = s.conversations.some((cv) => cv.customerId === c.id && cv.messages.some((m) => m.author === "CUSTOMER" && m.content.toLowerCase().includes((p.baseName ?? p.name).toLowerCase().split(" ")[0])));
      return bought || talked;
    }
    return false;
  });
}

export function previewRecipients(s: MockState, seg: MCampaign["segment"]) {
  const all = segmentCustomers(s, seg);
  return {
    eligible: all.filter((c) => c.marketingAllowed && c.email),
    blocked: all.filter((c) => !c.marketingAllowed || !c.email).map((c) => ({ customer: c, reason: !c.email ? "Sem e-mail" : "Sem permissão de marketing" })),
  };
}

export function saveCampaign(s: MockState, c: Partial<MCampaign> & { name: string; subject: string; body: string; segment: MCampaign["segment"] }) {
  if (c.name.trim().length < 3) fail("Informe o nome da campanha.");
  if (c.subject.trim().length < 3 || c.body.trim().length < 10) fail("Preencha assunto e conteúdo.");
  if (c.id) {
    const cur = s.campaigns.find((x) => x.id === c.id) ?? fail("Campanha não encontrada.");
    if (cur.state === "ENVIADA_SIMULADA") fail("Campanha já enviada (simulação).");
    const changed = cur.subject !== c.subject || cur.body !== c.body || JSON.stringify(cur.segment) !== JSON.stringify(c.segment) || cur.discountNote !== c.discountNote;
    Object.assign(cur, { name: c.name, subject: c.subject, body: c.body, segment: c.segment, discountNote: c.discountNote ?? cur.discountNote, productId: c.productId ?? cur.productId });
    if (changed) {
      cur.version += 1;
      if (cur.state !== "RASCUNHO") {
        cur.state = "RASCUNHO";
        cur.scheduledAt = null;
      }
    }
    audit(s, "campanha.editar", `Campanha ${cur.name}`, changed ? `versão ${cur.version}` : "sem alterações de conteúdo");
    return cur;
  }
  const n: MCampaign = { id: uid("cpg"), productId: c.productId ?? null, discountNote: c.discountNote ?? "", state: "RASCUNHO", version: 1, approvedVersion: null, approvedBy: null, scheduledAt: null, sentAt: null, recipients: [], createdAt: nowIso(), name: c.name, subject: c.subject, body: c.body, segment: c.segment };
  s.campaigns.unshift(n);
  audit(s, "campanha.criar", `Campanha ${n.name}`, "rascunho");
  return n;
}

export function submitCampaign(s: MockState, id: string) {
  const c = s.campaigns.find((x) => x.id === id) ?? fail("Campanha não encontrada.");
  if (c.state !== "RASCUNHO" && c.state !== "REJEITADA") fail("Somente rascunhos podem ir para aprovação.");
  c.state = "AGUARDANDO_APROVACAO";
  const pv = previewRecipients(s, c.segment);
  requestApproval(s, { actionType: "ENVIO_CAMPANHA", summary: `Campanha “${c.name}” — ${pv.eligible.length} destinatário(s) elegível(is), ${pv.blocked.length} bloqueado(s) (v${c.version})`, payload: { campaignId: c.id }, reason: "Campanhas de marketing exigem aprovação.", requestedByType: "USER", version: c.version });
  audit(s, "campanha.solicitar_aprovacao", `Campanha ${c.name}`, `v${c.version}`);
}

export function reviewCampaign(s: MockState, id: string, approve: boolean, reason?: string) {
  assertCan(s, "mail:approve", "Somente gestor ou administrador aprova campanhas.");
  const c = s.campaigns.find((x) => x.id === id) ?? fail("Campanha não encontrada.");
  if (c.state !== "AGUARDANDO_APROVACAO") fail("Campanha não está aguardando aprovação.");
  c.state = approve ? "APROVADA" : "REJEITADA";
  if (approve) {
    c.approvedVersion = c.version;
    c.approvedBy = me(s).name;
  }
  for (const a of s.approvals)
    if (a.state === "PENDENTE" && a.payload.campaignId === c.id) {
      a.state = approve ? "EXECUTADA" : "REJEITADA";
      a.reviewedBy = me(s).name;
      a.reviewedAt = nowIso();
      a.result = approve ? `Aprovada (versão ${c.version}).` : `Rejeitada: ${reason || "sem motivo"}`;
    }
  audit(s, approve ? "campanha.aprovar" : "campanha.rejeitar", `Campanha ${c.name}`, approve ? `v${c.version}` : reason ?? "");
}

export function scheduleCampaign(s: MockState, id: string, atIso: string) {
  const c = s.campaigns.find((x) => x.id === id) ?? fail("Campanha não encontrada.");
  if (c.state !== "APROVADA") fail("Somente campanhas aprovadas podem ser agendadas.");
  c.state = "AGENDADA";
  c.scheduledAt = atIso;
  audit(s, "campanha.agendar", `Campanha ${c.name}`, atIso);
}

/** Envio simulado da campanha: revalida consentimento de cada destinatário no momento do envio; idempotente por destinatário. */
export function sendCampaign(s: MockState, id: string, system = false) {
  const c = s.campaigns.find((x) => x.id === id) ?? fail("Campanha não encontrada.");
  if (c.state === "ENVIADA_SIMULADA") return { sent: 0, blocked: 0, already: true };
  if (c.state !== "APROVADA" && c.state !== "AGENDADA") fail("A campanha precisa estar aprovada.");
  if (c.approvedVersion !== c.version) fail("O conteúdo mudou após a aprovação. Solicite nova aprovação.");
  const targets = segmentCustomers(s, c.segment);
  let sent = 0;
  let blocked = 0;
  for (const cust of targets) {
    if (c.recipients.some((r) => r.customerId === cust.id)) continue;
    if (!cust.marketingAllowed || !cust.email) {
      c.recipients.push({ customerId: cust.id, state: "BLOQUEADO", reason: !cust.email ? "Sem e-mail" : "Sem permissão de marketing no momento do envio" });
      blocked++;
      continue;
    }
    const first = cust.name.split(" ")[0];
    const e = buildEmail(s, { customerId: cust.id, orderId: null, type: "CAMPANHA", campaignId: c.id, subject: c.subject.replace(/\{\{cliente\}\}/g, first), body: c.body.replace(/\{\{cliente\}\}/g, first) });
    e.state = "ENVIADO_SIMULADO";
    e.approvedVersion = e.version;
    e.approvedBy = c.approvedBy;
    e.sentAt = nowIso();
    s.emails.unshift(e);
    c.recipients.push({ customerId: cust.id, state: "ENVIADO_SIMULADO" });
    sent++;
  }
  c.state = "ENVIADA_SIMULADA";
  c.sentAt = nowIso();
  audit(s, "campanha.envio_simulado", `Campanha ${c.name}`, `${sent} envio(s) simulado(s), ${blocked} bloqueado(s)`, system ? "SYSTEM" : "USER");
  return { sent, blocked, already: false };
}

/** Processa agendamentos vencidos (e-mails e campanhas), revalidando regras. */
export function processScheduled(s: MockState) {
  const now = nowIso();
  let n = 0;
  for (const e of s.emails)
    if (e.state === "AGENDADO" && e.scheduledAt && e.scheduledAt <= now) {
      try {
        sendEmail(s, e.id, true);
        n++;
      } catch (err) {
        e.state = "APROVADO";
        e.scheduledAt = null;
        notify(s, "EMAIL_BLOQUEADO", "Envio agendado bloqueado", (err as Error).message, `/mockup/mailx/${e.id}`);
      }
    }
  for (const c of s.campaigns)
    if (c.state === "AGENDADA" && c.scheduledAt && c.scheduledAt <= now) {
      sendCampaign(s, c.id, true);
      n++;
    }
  return n;
}

// ------------------------------------------------------------------ aprovações

export function requestApproval(s: MockState, i: { actionType: string; summary: string; payload: Record<string, unknown>; reason: string; requestedByType: "USER" | "AI"; version?: number }) {
  const a = { id: uid("apr"), actionType: i.actionType, summary: i.summary, payload: i.payload, version: i.version ?? 1, requestedBy: i.requestedByType === "AI" ? "IA Jett (simulada)" : me(s).name, requestedByType: i.requestedByType, reviewedBy: null, state: "PENDENTE" as const, reason: i.reason, createdAt: nowIso(), reviewedAt: null };
  s.approvals.unshift(a);
  notify(s, "APROVACAO", "Nova solicitação de aprovação", i.summary, `${B}/configuracoes?tab=aprovacoes`);
  audit(s, "aprovacao.solicitar", i.actionType, i.summary, i.requestedByType);
  return a.id;
}

/** Revisão genérica: rejeição não executa nada; aprovação revalida condições atuais antes de executar. */
export function reviewApproval(s: MockState, id: string, approve: boolean, note?: string) {
  assertCan(s, "approvals:review", "Somente gestor ou administrador revisa aprovações.");
  const a = s.approvals.find((x) => x.id === id) ?? fail("Solicitação não encontrada.");
  if (a.state !== "PENDENTE") fail("Solicitação já revisada (execução duplicada impedida).");
  if (a.actionType === "ENVIO_EMAIL") return approveEmail(s, a.payload.emailId as string, approve, note);
  if (a.actionType === "ENVIO_CAMPANHA") return reviewCampaign(s, a.payload.campaignId as string, approve, note);
  a.reviewedBy = me(s).name;
  a.reviewedAt = nowIso();
  if (!approve) {
    a.state = "REJEITADA";
    a.result = note || "Rejeitada sem observação.";
    labOnReject(s, a);
    audit(s, "aprovacao.rejeitar", a.actionType, a.summary);
    return;
  }
  a.state = "APROVADA";
  try {
    if (typeof a.payload.labId === "string" || a.actionType === "RASCUNHO_FORNECEDOR") {
      // RASCUNHO_FORNECEDOR: só itens antigos de demonstrações salvas (o agente foi removido)
      labOnApprove(s, a, note);
    } else if (a.actionType === "DESCONTO_EXCECIONAL") {
      const pct = Number(a.payload.pct);
      if (pct > maxDiscountPct(s)) throw new MockError(`Excede o seu limite de aprovação (${maxDiscountPct(s)}%).`);
      if (a.payload.orderId) {
        const o = s.orders.find((x) => x.id === a.payload.orderId);
        if (!o) throw new MockError("Pedido não encontrado.");
        if (o.status !== "DRAFT") throw new MockError("O pedido não está mais em rascunho; desconto não aplicado.");
        recalcOrder(o, pct);
        a.result = `Desconto de ${pct}% aplicado ao pedido #${o.number} (${formatBRL(o.discountCents)}).`;
      } else if (a.payload.conversationId) {
        const cv = s.conversations.find((x) => x.id === a.payload.conversationId);
        cv?.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Desconto de ${pct}% autorizado por ${me(s).name}. O atendente deve formalizar no pedido.`, at: nowIso() });
        a.result = `Desconto de ${pct}% autorizado para negociação humana.`;
      }
    } else if (a.actionType === "PROMOCAO_ESTOQUE") {
      a.result = applyPromo(s, a.payload);
    } else if (a.actionType === "OFERTA_PARADO") {
      const ids = (a.payload.customers as string[]) ?? [];
      const ok = s.customers.filter((c) => ids.includes(c.id) && c.email && c.marketingAllowed);
      const final = (note?.trim() || String(a.payload.text ?? "")).trim();
      for (const c of ok) {
        const e = createEmail(s, { customerId: c.id, orderId: null, type: "ACOMPANHAMENTO", subject: `Novidade para você na ${s.settings.company.displayName || s.org.name}`, body: `${final}\n\nPara não receber mais novidades, responda com SAIR.` });
        e.marketing = true;
        e.state = "APROVADO";
        e.approvedVersion = e.version;
        e.approvedBy = me(s).name;
        sendEmail(s, e.id, true);
      }
      a.result = `Mensagem enviada a ${ok.length} cliente${ok.length === 1 ? "" : "s"} que aceitaram receber novidades (simulação: nenhum e-mail real saiu).`;
    } else if (a.actionType === "AJUSTE_ESTOQUE") {
      adjustStock(s, a.payload as never);
      a.result = "Ajuste executado.";
    } else if (a.actionType === "DEVOLUCAO") {
      registerReturn(s, a.payload as never);
      a.result = "Devolução registrada.";
    }
    a.state = "EXECUTADA";
    audit(s, "aprovacao.executar", a.actionType, a.result ?? "");
  } catch (e) {
    a.state = "FALHOU";
    a.result = `Não executada: ${(e as Error).message}`;
    audit(s, "aprovacao.falhou", a.actionType, a.result);
  }
}

// ------------------------------------------------------------------ aprovações do Laboratório de agentes

const labConv = (s: MockState, id: unknown) => s.agents?.lab.find((c) => c.id === id);

/** Aprovar no laboratório: publica o rascunho (editado ou não), libera o rascunho ao fornecedor ou conclui o item. */
function labOnApprove(s: MockState, a: MApproval, note?: string) {
  const by = me(s).name;
  const c = labConv(s, a.payload.labId);
  if (a.actionType === "RESPOSTA_RASCUNHO") {
    const m = c?.messages.find((x) => x.id === a.payload.messageId);
    if (!c || !m || m.draft !== "PENDENTE") throw new MockError("A resposta não está mais aguardando aprovação.");
    const final = (note?.trim() || String(a.payload.text ?? "")).trim();
    if (!final) throw new MockError("O texto da resposta não pode ficar vazio.");
    if (final !== m.content.trim()) {
      m.original = m.content;
      m.content = final;
      m.review = { status: "EDITED", by, at: nowIso(), suggested: final };
    }
    m.draft = "APROVADA";
    a.result = m.original ? "Resposta corrigida e publicada na conversa de teste." : "Resposta publicada na conversa de teste, sem edição.";
    return;
  }
  if (a.actionType === "RASCUNHO_FORNECEDOR") {
    a.result = "Item antigo arquivado. O Jett não trabalha mais com rascunhos para fornecedor; nada foi enviado.";
    return;
  }
  // encaminhamento, troca/devolução e desconto: concluir; a resposta escrita entra na conversa como mensagem da equipe
  const t = note?.trim();
  if (c && t) {
    c.messages.push({ id: uid("msg"), author: "AGENT", authorName: by, content: t.slice(0, 2000), at: nowIso() });
    c.status = "HUMAN";
    c.assignedTo = by;
  }
  a.result = `Concluído${t ? "; resposta enviada na conversa de teste" : ""}. O sistema não faz reembolso nem concede desconto: isso fica com a equipe.`;
}

/** Rejeitar um rascunho de resposta: ela fica marcada como não enviada e a conversa passa para quem rejeitou. */
function labOnReject(s: MockState, a: MApproval) {
  if (a.actionType !== "RESPOSTA_RASCUNHO") return;
  const c = labConv(s, a.payload.labId);
  const m = c?.messages.find((x) => x.id === a.payload.messageId);
  if (m) m.draft = "REJEITADA";
  if (c) {
    c.status = "HUMAN";
    c.assignedTo = me(s).name;
    c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Resposta rejeitada por ${me(s).name}: não foi enviada. A conversa passou para a equipe.`, at: nowIso() });
  }
}

// ------------------------------------------------------------------ inventário: helpers de leitura

export function lotLabel(s: MockState, lotId: string) {
  const l = s.lots.find((x) => x.id === lotId);
  if (!l) return lotId;
  const p = s.purchases.find((x) => x.id === l.purchaseId);
  return `${p?.reference ?? (l.sourceType === "LEGACY" ? "Legado" : l.sourceType)} · ${l.receivedAt ?? "sem data"}`;
}
