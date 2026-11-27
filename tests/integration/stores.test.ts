import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectWithKeys, handleWebhook, ingestOrder, loadForOrg, loadByApiToken, apiIngestOrder, runImport, simulateEvent, syncConnection, updateStoreOptions, getStoreStatus } from "@/server/stores/engine";
import { simulatedStock } from "@/server/stores/adapters/simulacao";
import { adjustStock } from "@/server/services/inventory";
import { updateFulfillment } from "@/server/services/crm";
import { saveCustomer } from "@/server/services/crm";
import type { ExtOrder } from "@/server/stores/types";
import { makeOrg, product, qtyOf, receive, type OrgFx } from "./helpers";

let fx: OrgFx;
let run42: { id: string };

const order = (o: Partial<ExtOrder> & { externalId: string; lines: ExtOrder["lines"] }): ExtOrder => ({
  number: o.externalId.replace(/^o/, ""),
  status: "PAID",
  createdAt: new Date().toISOString(),
  customer: { externalId: "cx1", name: "Thiago R.", email: "thiago.r@example.com", phone: null, acceptsMarketing: true },
  discountCents: 0,
  shippingCents: 1990,
  totalCents: 0,
  payment: "PIX",
  ...o,
});

async function L() {
  const l = await loadForOrg(fx.org.id);
  if (!l) throw new Error("sem conexão");
  return l;
}

beforeAll(async () => {
  fx = await makeOrg("Loja");
  run42 = await product(fx, "RUN-PRO-42", { price: 29990, min: 2 });
  await receive(fx, run42.id, 10, 16000, 20);
  await saveCustomer(fx.admin, null, { name: "Mariana F.", email: "beatriz.n@example.com", marketingAllowed: false });
});

describe("Loja virtual — conexão e importação", () => {
  it("operador não conecta; gestor conecta a loja de teste com credenciais cifradas", async () => {
    await expect(connectWithKeys(fx.oper, "SIMULACAO", {})).rejects.toThrow(/administradores e gestores/);
    const r = await connectWithKeys(fx.gestor, "SIMULACAO", {});
    expect(r.connectionId).toBeTruthy();
    const row = await prisma.storeConnection.findUniqueOrThrow({ where: { organizationId: fx.org.id } });
    expect(row.credentials.startsWith("v1:")).toBe(true);
    expect(row.webhookSecret.startsWith("v1:")).toBe(true);
    await expect(connectWithKeys(fx.gestor, "SIMULACAO", {})).rejects.toThrow(/Já existe uma loja conectada/);
  });

  it("importa em etapas: liga pelo SKU, cria o que só existe na loja, junta clientes pelo e-mail e envia o saldo do Jett", async () => {
    let done = false;
    for (let i = 0; i < 10 && !done; i++) done = (await runImport(await L(), 50)).done;
    expect(done).toBe(true);
    const links = await prisma.storeProductLink.count({ where: { organizationId: fx.org.id } });
    expect(links).toBe(8);
    // RUN-PRO-42 já existia: ligado, não duplicado; saldo do Jett (10) vale e vai para a loja (que tinha 14)
    expect(await prisma.product.count({ where: { organizationId: fx.org.id, sku: "RUN-PRO-42" } })).toBe(1);
    expect(await qtyOf(run42.id)).toBe(10);
    expect(simulatedStock((await L()).conn, "RUN-PRO-42")).toBe(10);
    // produto só da loja: criado com o saldo da loja e sem custo
    const meia = await prisma.product.findFirstOrThrow({ where: { organizationId: fx.org.id, sku: "MEIA-CANO-ALTO" } });
    expect(meia.quantity).toBe(40);
    expect(meia.priceCents).toBe(2990);
    // cliente com o mesmo e-mail foi juntado (não duplicado) e manteve a escolha de marketing do Jett
    const bea = await prisma.customer.findMany({ where: { organizationId: fx.org.id, email: "beatriz.n@example.com" } });
    expect(bea).toHaveLength(1);
    expect(bea[0].marketingAllowed).toBe(false);
    const larissa = await prisma.customer.findFirstOrThrow({ where: { organizationId: fx.org.id, email: "larissa.m@example.com" } });
    expect(larissa.marketingAllowed).toBe(true);
    const st = await getStoreStatus(fx.admin);
    expect(st.connection?.importedAt).toBeTruthy();
    expect(st.events.some((e) => e.detail.startsWith("Importação concluída"))).toBe(true);
    expect(JSON.stringify(st)).not.toMatch(/"credentials"|webhookSecret/);
  });
});

describe("Loja virtual — pedidos", () => {
  it("pedido pago vira venda confirmada: baixa estoque, recebimento, e-mail de confirmação; repetido não duplica", async () => {
    const before = await qtyOf(run42.id);
    const ext = order({ externalId: "o9001", lines: [{ externalProductId: "p1", externalVariantId: null, sku: "RUN-PRO-42", name: "Tênis Run Pro – 42", quantity: 2, unitPriceCents: 28990 }], discountCents: 1000, totalCents: 2 * 28990 - 1000 + 1990 });
    const r = await ingestOrder(await L(), ext);
    expect(r.result).toBe("CRIADO");
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.orderId! }, include: { items: true, receipts: true } });
    expect(o.status).toBe("CONFIRMED");
    expect(o.channel).toBe("LOJA_VIRTUAL");
    expect(o.totalCents).toBe(2 * 28990 - 1000); // frete fica fora do total do Jett
    expect(o.items[0].unitPriceCents).toBe(28990); // preço cobrado na loja
    expect(o.receipts.reduce((a, x) => a + x.amountCents, 0)).toBe(o.totalCents);
    expect(await qtyOf(run42.id)).toBe(before - 2);
    expect(await prisma.emailDraft.count({ where: { orderId: o.id, type: "CONFIRMACAO_COMPRA" } })).toBe(1);
    // o mesmo aviso de novo (webhook repetido / varredura)
    expect((await ingestOrder(await L(), ext)).result).toBe("JA_EXISTE");
    expect(await prisma.order.count({ where: { organizationId: fx.org.id, externalRef: "SIMULACAO:o9001" } })).toBe(1);
    expect(await qtyOf(run42.id)).toBe(before - 2);
    // a loja já baixou o próprio saldo com a venda: o Jett registra isso e não reenvia o mesmo número
    const link = await prisma.storeProductLink.findFirstOrThrow({ where: { productId: run42.id } });
    expect(link.lastPushedQty).toBe(before - 2);
    expect(link.pushPending).toBe(false);
  });

  it("pedido pendente é ignorado até ser pago", async () => {
    const ext = order({ externalId: "o9002", status: "PENDING", lines: [{ externalProductId: "p4", externalVariantId: null, sku: "TERM-750", name: "Garrafa", quantity: 1, unitPriceCents: 6990 }] });
    expect((await ingestOrder(await L(), ext)).result).toBe("IGNORADO");
    expect(await prisma.storeOrderLink.count({ where: { externalId: "o9002" } })).toBe(0);
  });

  it("sem estoque no Jett: entra como rascunho e a equipe é avisada (nunca saldo negativo)", async () => {
    const ext = order({ externalId: "o9003", lines: [{ externalProductId: "p1", externalVariantId: null, sku: "RUN-PRO-42", name: "Tênis", quantity: 500, unitPriceCents: 29990 }] });
    const r = await ingestOrder(await L(), ext);
    expect(r.result).toBe("RASCUNHO");
    const o = await prisma.order.findUniqueOrThrow({ where: { id: r.orderId! } });
    expect(o.status).toBe("DRAFT");
    expect(await qtyOf(run42.id)).toBeGreaterThanOrEqual(0);
    expect(await prisma.notification.count({ where: { organizationId: fx.org.id, title: { contains: "sem estoque no Jett" } } })).toBe(1);
  });

  it("cancelado na loja: cancela a venda e devolve o estoque", async () => {
    const before = await qtyOf(run42.id);
    const ext = order({ externalId: "o9001", status: "CANCELLED", lines: [] });
    expect((await ingestOrder(await L(), ext)).result).toBe("CANCELADO");
    expect(await qtyOf(run42.id)).toBe(before + 2);
    const link = await prisma.storeOrderLink.findFirstOrThrow({ where: { externalId: "o9001" } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: link.orderId } })).status).toBe("CANCELLED");
  });

  it("status de entrega mudado no Jett é enviado para a loja", async () => {
    const r = await simulateEvent(fx.admin, "PEDIDO");
    expect(r.result).toBe("CRIADO");
    await updateFulfillment(fx.oper, r.orderId!, "ENVIADO");
    const link = await prisma.storeOrderLink.findUniqueOrThrow({ where: { orderId: r.orderId! } });
    expect(link.lastFulfillment).toBe("ENVIADO");
    const st = JSON.parse((await L()).conn.credentials.state) as { fulfillments: Record<string, string> };
    expect(st.fulfillments[link.externalId]).toBe("ENVIADO");
  });

  it("ajuste de estoque no Jett atualiza a loja", async () => {
    await adjustStock(fx.gestor, { productId: run42.id, warehouseId: fx.wh.id, delta: 3, reason: "Contagem do balcão" });
    expect(simulatedStock((await L()).conn, "RUN-PRO-42")).toBe(await qtyOf(run42.id));
  });

  it("carrinho abandonado vira oportunidade; e-mail só para quem aceitou novidades", async () => {
    const before = await prisma.opportunity.count({ where: { organizationId: fx.org.id } });
    await simulateEvent(fx.admin, "CARRINHO");
    expect(await prisma.opportunity.count({ where: { organizationId: fx.org.id } })).toBe(before + 1);
    const drafts = await prisma.emailDraft.findMany({ where: { organizationId: fx.org.id, type: "ACOMPANHAMENTO" }, include: { customer: true } });
    for (const d of drafts) expect(d.customer?.marketingAllowed).toBe(true);
  });
});

describe("Loja virtual — webhooks, API própria e assinatura", () => {
  it("webhook com segredo errado é recusado; com o certo, processa o pedido", async () => {
    const l = await L();
    await expect(handleWebhook(l.row.id, { headers: new Headers(), rawBody: '{"orderId":"o10231"}', url: `${l.conn.webhookUrl}?t=errado` })).rejects.toThrow(/Assinatura/);
    const r = await handleWebhook(l.row.id, { headers: new Headers(), rawBody: "{}", url: `${l.conn.webhookUrl}?t=${encodeURIComponent(l.conn.webhookSecret)}` });
    expect(r.processed).toBe(0); // PING
  });

  it("desligar Pedidos faz a loja ignorar novos pedidos", async () => {
    await updateStoreOptions(fx.gestor, { orders: false });
    const ext = order({ externalId: "o9100", lines: [{ externalProductId: "p4", externalVariantId: null, sku: "TERM-750", name: "Garrafa", quantity: 1, unitPriceCents: 6990 }] });
    expect((await ingestOrder(await L(), ext)).result).toBe("IGNORADO");
    await updateStoreOptions(fx.gestor, { orders: true });
  });

  it("API própria: token cifrado, pedido por SKU vira venda e o token errado não entra", async () => {
    const fx2 = await makeOrg("LojaApi");
    const p = await product(fx2, "CAMISA-G", { price: 5000 });
    await receive(fx2, p.id, 5, 2000, 3);
    const r = await connectWithKeys(fx2.admin, "API", { storeUrl: "https://www.minhaloja.com.br/" });
    expect(r.apiToken).toMatch(/^jett_/);
    const row = await prisma.storeConnection.findUniqueOrThrow({ where: { organizationId: fx2.org.id } });
    expect(row.storeUrl).toBe("www.minhaloja.com.br");
    expect(row.apiTokenHash).not.toContain(r.apiToken!.slice(5, 15));
    expect(await loadByApiToken("jett_errado_errado_errado")).toBeNull();
    const l = (await loadByApiToken(r.apiToken!))!;
    const res = await apiIngestOrder(l, order({ externalId: "site-77", customer: null, lines: [{ externalProductId: null, externalVariantId: null, sku: "camisa-g", name: "Camisa G", quantity: 2, unitPriceCents: 5000 }], totalCents: 10000 }));
    expect(res.result).toBe("CRIADO");
    expect(await qtyOf(p.id)).toBe(3);
  });

  it("conta aguardando pagamento: conecta, mas não sincroniza até liberar", async () => {
    const fx3 = await makeOrg("LojaPendente", { paid: false });
    await prisma.subscription.create({ data: { organizationId: fx3.org.id, plan: "UNICO", status: "PENDENTE", method: "PIX" } });
    await connectWithKeys(fx3.admin, "SIMULACAO", {});
    const l = (await loadForOrg(fx3.org.id))!;
    expect(await syncConnection(l)).toEqual({ skipped: "assinatura" });
    expect(await prisma.storeProductLink.count({ where: { organizationId: fx3.org.id } })).toBe(0);
    await expect(simulateEvent(fx3.admin, "PEDIDO")).rejects.toThrow();
  });
});
