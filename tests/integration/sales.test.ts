import { describe, expect, it, beforeAll } from "vitest";
import { prisma } from "@/server/db";
import { createOrder, confirmOrder, cancelOrder, registerReceipt, createQuote, convertQuote } from "@/server/services/sales";
import { saveCustomer, getCustomerProfile, registerReturn, updateFulfillment } from "@/server/services/crm";
import { makeOrg, product, receive, qtyOf, lotsSum, T, type OrgFx } from "./helpers";

let fx: OrgFx;
let shoe: { id: string };
let service: { id: string };
let mariana: { id: string };

beforeAll(async () => {
  fx = await makeOrg("Vendas");
  shoe = await product(fx, "RUN-PRO-42", { price: 29990, min: 5 });
  service = await product(fx, "SERV-01", { price: 4990, tracks: false });
  await receive(fx, shoe.id, 12, 16000, 30);
  mariana = await saveCustomer(fx.oper, null, { name: "Mariana F.", email: "mariana@example.com", marketingAllowed: true });
});

describe("Gestão de vendas — transações de estoque", () => {
  it("T05 — confirma venda de 2 unidades em loja física: estoque −2, CRM e pós-venda atualizados", async () => {
    const before = await qtyOf(shoe.id);
    const { order } = await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_FISICA", items: [{ productId: shoe.id, quantity: 2 }] });
    expect(await qtyOf(shoe.id)).toBe(before); // rascunho não altera estoque
    const r = await confirmOrder(fx.oper, order.id);
    expect(r.order.status).toBe("CONFIRMED");
    expect(await qtyOf(shoe.id)).toBe(before - 2);
    expect(await lotsSum(shoe.id)).toBe(before - 2);
    const prof = await getCustomerProfile(fx.oper, mariana.id);
    expect(prof.stats.orders).toBe(1);
    expect(prof.stats.totalCents).toBe(59980);
    const draft = await prisma.emailDraft.findFirst({ where: { orderId: order.id, type: "CONFIRMACAO_COMPRA" } });
    expect(draft?.state).toBe("RASCUNHO");
    expect(await prisma.fulfillmentEvent.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("T06 — estoque insuficiente: rejeita sem efeitos parciais", async () => {
    const before = await qtyOf(shoe.id);
    const other = await product(fx, "DRY-M", { price: 8990 });
    await receive(fx, other.id, 5, 3500, 10);
    const { order } = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: other.id, quantity: 1 }, { productId: shoe.id, quantity: before + 1 }] });
    await expect(confirmOrder(fx.oper, order.id)).rejects.toThrow(/Estoque insuficiente/);
    expect(await qtyOf(shoe.id)).toBe(before);
    expect(await qtyOf(other.id)).toBe(5); // o primeiro item não foi baixado
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("DRAFT");
    expect(await prisma.saleLotAllocation.count({ where: { orderItem: { orderId: order.id } } })).toBe(0);
  });

  it("vendas simultâneas com estoque para apenas uma: somente uma confirma", async () => {
    const p = await product(fx, "LIMITADO", { price: 1000 });
    await receive(fx, p.id, 3, 500, 5);
    const a = (await createOrder(fx.oper, { channel: "LOJA_VIRTUAL", items: [{ productId: p.id, quantity: 2 }] })).order;
    const b = (await createOrder(fx.oper, { channel: "LOJA_VIRTUAL", items: [{ productId: p.id, quantity: 2 }] })).order;
    const res = await Promise.allSettled([confirmOrder(fx.oper, a.id), confirmOrder(fx.oper, b.id)]);
    expect(res.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(await qtyOf(p.id)).toBe(1);
    expect(await lotsSum(p.id)).toBe(1);
  });

  it("T07 — confirmar repetidamente não duplica baixa; cancelar duas vezes reverte uma única vez", async () => {
    const before = await qtyOf(shoe.id);
    const { order } = await createOrder(fx.oper, { channel: "TELEFONE", items: [{ productId: shoe.id, quantity: 1 }] });
    await Promise.all([confirmOrder(fx.oper, order.id), confirmOrder(fx.oper, order.id)]);
    const again = await confirmOrder(fx.oper, order.id);
    expect(again.already).toBe(true);
    expect(await qtyOf(shoe.id)).toBe(before - 1);
    await expect(cancelOrder(fx.oper, order.id, "teste")).rejects.toThrow(/gestor ou administrador/);
    await cancelOrder(fx.gestor, order.id, "Cliente desistiu");
    const second = await cancelOrder(fx.gestor, order.id, "de novo");
    expect(second.already).toBe(true);
    expect(await qtyOf(shoe.id)).toBe(before);
    expect(await prisma.inventoryMovement.count({ where: { orderId: order.id, type: "SALE_REVERSAL" } })).toBe(1);
  });

  it("T08 — venda de serviço não movimenta estoque", async () => {
    const { order } = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: service.id, quantity: 2 }] });
    await confirmOrder(fx.oper, order.id);
    expect(await prisma.inventoryMovement.count({ where: { orderId: order.id } })).toBe(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).totalCents).toBe(9980);
  });

  it("T25 — venda atravessa dois lotes (FIFO com custo histórico) e cancelamento reverte os saldos originais", async () => {
    const p = await product(fx, "DOIS-LOTES", { price: 5000 });
    await receive(fx, p.id, 3, 1000, 60);
    await receive(fx, p.id, 5, 1500, 10);
    const { order } = await createOrder(fx.oper, { channel: "B2B", items: [{ productId: p.id, quantity: 5 }] });
    await confirmOrder(fx.oper, order.id);
    const allocs = await prisma.saleLotAllocation.findMany({ where: { orderItem: { orderId: order.id } }, include: { lot: true }, orderBy: { lot: { receivedAt: "asc" } } });
    expect(allocs.map((a) => [a.quantity, a.unitCostCents])).toEqual([
      [3, 1000],
      [2, 1500],
    ]);
    expect(allocs.reduce((s, a) => s + a.netRevenueCents, 0)).toBe(25000); // rateio conserva centavos
    await cancelOrder(fx.admin, order.id, "teste FIFO");
    const lots = await prisma.inventoryLot.findMany({ where: { productId: p.id }, orderBy: { receivedAt: "asc" } });
    expect(lots.map((l) => l.quantityRemaining)).toEqual([3, 5]);
    await cancelOrder(fx.admin, order.id, "repetido");
    expect(await lotsSum(p.id)).toBe(8);
  });

  it("T34 — orçamento convertido não baixa estoque; devolução avariada não retorna ao estoque, vendável sim", async () => {
    const p = await product(fx, "ORC-1", { price: 2000 });
    await receive(fx, p.id, 10, 800, 20);
    const q = await createQuote(fx.oper, { customerId: mariana.id, items: [{ productId: p.id, quantity: 4 }] });
    const c1 = await convertQuote(fx.oper, q.id);
    const c2 = await convertQuote(fx.oper, q.id);
    expect(c2.order.id).toBe(c1.order.id);
    expect(await qtyOf(p.id)).toBe(10);
    await confirmOrder(fx.oper, c1.order.id);
    expect(await qtyOf(p.id)).toBe(6);
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: c1.order.id } });
    await expect(registerReturn(fx.oper, { orderId: c1.order.id, orderItemId: item.id, quantity: 1, condition: "AVARIADO", restock: true })).rejects.toThrow(/aprovadas/);
    await registerReturn(fx.gestor, { orderId: c1.order.id, orderItemId: item.id, quantity: 1, condition: "AVARIADO", restock: true });
    expect(await qtyOf(p.id)).toBe(6); // avariado não volta ao estoque vendável
    await registerReturn(fx.gestor, { orderId: c1.order.id, orderItemId: item.id, quantity: 2, condition: "VENDAVEL", restock: true });
    expect(await qtyOf(p.id)).toBe(8);
    await expect(registerReturn(fx.gestor, { orderId: c1.order.id, orderItemId: item.id, quantity: 2, condition: "VENDAVEL", restock: true })).rejects.toThrow(/máximo 1/);
    const rec = await prisma.returnRecord.aggregate({ where: { orderId: c1.order.id }, _sum: { revenueCents: true } });
    expect(rec._sum.revenueCents).toBe(6000);
  });

  it("T23 — recebimento acima do saldo é bloqueado; repetição com mesmo requestId não duplica", async () => {
    const { order } = await createOrder(fx.oper, { customerId: mariana.id, channel: "B2B", paymentMethod: "PRAZO", items: [{ productId: service.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
    await expect(registerReceipt(fx.oper, order.id, { amountCents: 5000, receivedAt: T })).rejects.toThrow(/acima do saldo/);
    await registerReceipt(fx.oper, order.id, { amountCents: 2000, receivedAt: T, requestId: "abc" });
    const dup = await registerReceipt(fx.oper, order.id, { amountCents: 2000, receivedAt: T, requestId: "abc" });
    expect(dup.duplicated).toBe(true);
    expect((await prisma.customerReceipt.aggregate({ where: { orderId: order.id }, _sum: { amountCents: true } }))._sum.amountCents).toBe(2000);
  });

  it("T09 — concluir entrega duas vezes: linha do tempo consistente e uma única tarefa", async () => {
    const { order } = await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_VIRTUAL", items: [{ productId: service.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
    await updateFulfillment(fx.oper, order.id, "ENVIADO");
    await updateFulfillment(fx.oper, order.id, "CONCLUIDO");
    const again = await updateFulfillment(fx.oper, order.id, "CONCLUIDO");
    expect(again.already).toBe(true);
    await expect(updateFulfillment(fx.oper, order.id, "EM_PREPARACAO")).rejects.toThrow(/não permitida/);
    expect(await prisma.followUpTask.count({ where: { orderId: order.id } })).toBe(1);
    expect(await prisma.emailDraft.count({ where: { orderId: order.id, type: "PESQUISA_SATISFACAO" } })).toBe(1);
    expect(await prisma.fulfillmentEvent.count({ where: { orderId: order.id } })).toBe(3);
  });

  it("T13 — perfil do cliente reflete registros reais", async () => {
    const prof = await getCustomerProfile(fx.oper, mariana.id);
    const confirmed = await prisma.order.findMany({ where: { customerId: mariana.id, status: "CONFIRMED" } });
    const returns = await prisma.returnRecord.aggregate({ where: { orderId: { in: confirmed.map((o) => o.id) } }, _sum: { revenueCents: true } });
    expect(prof.stats.orders).toBe(confirmed.length);
    expect(prof.stats.totalCents).toBe(confirmed.reduce((a, o) => a + o.totalCents, 0) - (returns._sum.revenueCents ?? 0));
    expect(prof.stats.lastPurchase).not.toBeNull();
  });

  it("T37 — módulo de vendas funciona sem IA e aplica regra determinística de desconto", async () => {
    const { order, approvalId } = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: service.id, quantity: 1 }], discountPct: 20 });
    expect(order.discountCents).toBe(0); // acima do limite do operador (5%) → sem desconto + aprovação
    expect(approvalId).toBeTruthy();
    const ok = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: service.id, quantity: 1 }], discountPct: 5 });
    expect(ok.order.discountCents).toBe(250);
    await expect(createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: service.id, quantity: 1, unitPriceCents: 100 }] })).rejects.toThrow(/preço unitário/);
  });
});
