/**
 * Produto parado (estoque inteligente): promoção que muda o preço de verdade (Jett + loja virtual) com aprovação,
 * fim automático que devolve o preço, e oferta por e-mail só para quem aceitou novidades.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectWithKeys, loadForOrg, runImport } from "@/server/stores/engine";
import { simulatedPrice } from "@/server/stores/adapters/simulacao";
import { reviewApproval } from "@/server/services/approvals";
import { endPromotion, expirePromotions, requestOffer, requestPromotion } from "@/server/services/stock-promotions";
import { smartStockPage } from "@/server/services/smart-stock";
import { saveCustomer, setMarketingConsent } from "@/server/services/crm";
import { createOrder, confirmOrder } from "@/server/services/sales";
import { promoPrice } from "@/lib/smart-stock";
import { addDays, todayKey } from "@/lib/dates";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

let fx: OrgFx;
let run42: { id: string };
let ana: { id: string };
let bruno: { id: string };
let caio: { id: string };

const priceOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id } })).priceCents;
const pendingFor = (productId: string, type: string) => prisma.approvalRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, actionType: type, state: "PENDENTE", entityId: productId } });
const storePrice = async () => simulatedPrice((await loadForOrg(fx.org.id))!.conn, "RUN-PRO-42");

beforeAll(async () => {
  fx = await makeOrg("Promo");
  run42 = await product(fx, "RUN-PRO-42", { price: 29990 });
  await receive(fx, run42.id, 10, 16000, 200);
  const other = await product(fx, "OUTRO-1", { price: 5000 });
  await receive(fx, other.id, 10, 2000, 30);
  ana = await saveCustomer(fx.admin, null, { name: "Ana Souza", email: "ana.promo@example.com", marketingAllowed: true });
  bruno = await saveCustomer(fx.admin, null, { name: "Bruno Lima", email: "bruno.promo@example.com", marketingAllowed: false });
  caio = await saveCustomer(fx.admin, null, { name: "Caio Reis", email: "caio.promo@example.com", marketingAllowed: true });
  for (const c of [ana, bruno, caio]) {
    const { order } = await createOrder(fx.oper, { customerId: c.id, channel: "LOJA_FISICA", items: [{ productId: other.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
  }
  await connectWithKeys(fx.gestor, "SIMULACAO", {});
  let done = false;
  for (let i = 0; i < 10 && !done; i++) done = (await runImport((await loadForOrg(fx.org.id))!, 50)).done;
});

describe("Promoção de produto parado", () => {
  it("operador não pede; gestor pede e o preço só muda depois da aprovação", async () => {
    await expect(requestPromotion(fx.oper, run42.id, 20, 15)).rejects.toThrow(/gestor ou administrador/);
    const msg = await requestPromotion(fx.gestor, run42.id, 20, 15);
    expect(msg).toMatch(/Aprovações/);
    expect(await priceOf(run42.id)).toBe(29990);
    await expect(requestPromotion(fx.gestor, run42.id, 25, 7)).rejects.toThrow(/esperando aprovação/);
    const page = await smartStockPage(fx.gestor);
    expect(page.promos.pendingPromo).toContain(run42.id);
  });

  it("aprovada: preço muda no Jett e na loja virtual; o fim manual devolve o preço nos dois", async () => {
    const a = await pendingFor(run42.id, "PROMOCAO_ESTOQUE");
    const r = await reviewApproval(fx.admin, a.id, true);
    expect(r.state).toBe("EXECUTADA");
    expect(r.result).toMatch(/loja virtual também/);
    const to = promoPrice(29990, 20);
    expect(await priceOf(run42.id)).toBe(to);
    expect(await storePrice()).toBe(to);
    const promo = await prisma.stockPromotion.findFirstOrThrow({ where: { productId: run42.id, status: "ATIVA" } });
    expect(promo.endsOn).toBe(addDays(todayKey("America/Sao_Paulo"), 15));
    expect(promo.storeSynced).toBe(true);
    await expect(requestPromotion(fx.gestor, run42.id, 10, 7)).rejects.toThrow(/já está em promoção/);
    await endPromotion(fx.gestor, run42.id);
    expect(await priceOf(run42.id)).toBe(29990);
    expect(await storePrice()).toBe(29990);
  });

  it("preço mudado entre o pedido e a aprovação: nada é feito", async () => {
    await requestPromotion(fx.gestor, run42.id, 30, 7);
    await prisma.product.update({ where: { id: run42.id }, data: { priceCents: 27990 } });
    const r = await reviewApproval(fx.admin, (await pendingFor(run42.id, "PROMOCAO_ESTOQUE")).id, true);
    expect(r.state).toBe("FALHOU");
    expect(r.result).toMatch(/preço mudou/);
    expect(await priceOf(run42.id)).toBe(27990);
    await prisma.product.update({ where: { id: run42.id }, data: { priceCents: 29990 } });
  });

  it("na data de fim o preço volta sozinho e a equipe é avisada; se mudaram o preço no meio, fica como está", async () => {
    await requestPromotion(fx.gestor, run42.id, 20, 7);
    await reviewApproval(fx.admin, (await pendingFor(run42.id, "PROMOCAO_ESTOQUE")).id, true);
    const yesterday = addDays(todayKey("America/Sao_Paulo"), -1);
    await prisma.stockPromotion.updateMany({ where: { productId: run42.id, status: "ATIVA" }, data: { endsOn: yesterday } });
    expect(await expirePromotions(fx.org.id)).toBe(1);
    expect(await priceOf(run42.id)).toBe(29990);
    expect(await storePrice()).toBe(29990);
    expect(await prisma.notification.count({ where: { organizationId: fx.org.id, title: { startsWith: "Promoção de RUN-PRO-42 terminou" } } })).toBe(1);

    await requestPromotion(fx.gestor, run42.id, 20, 7);
    await reviewApproval(fx.admin, (await pendingFor(run42.id, "PROMOCAO_ESTOQUE")).id, true);
    await prisma.product.update({ where: { id: run42.id }, data: { priceCents: 25000 } });
    await prisma.stockPromotion.updateMany({ where: { productId: run42.id, status: "ATIVA" }, data: { endsOn: yesterday } });
    await expirePromotions(fx.org.id);
    expect(await priceOf(run42.id)).toBe(25000);
    const ended = await prisma.stockPromotion.findFirstOrThrow({ where: { productId: run42.id }, orderBy: { createdAt: "desc" } });
    expect(ended.status).toBe("ENCERRADA");
    expect(ended.endNote).toMatch(/ficou como está/);
  });
});

describe("Oferta para quem compra parecido", () => {
  it("vai para Aprovações só com quem aceitou novidades; aprovada, manda um e-mail de marketing por cliente", async () => {
    const msg = await requestOffer(fx.gestor, run42.id);
    expect(msg).toMatch(/2 clientes/);
    const a = await pendingFor(run42.id, "OFERTA_PARADO");
    const payload = JSON.parse(a.payload);
    expect(payload.customerIds.sort()).toEqual([ana.id, caio.id].sort());
    await expect(requestOffer(fx.gestor, run42.id)).rejects.toThrow(/esperando aprovação/);
    // Caio desiste de receber novidades antes da aprovação: fica de fora
    await setMarketingConsent(fx.admin, caio.id, false);
    const r = await reviewApproval(fx.admin, a.id, true, "Oi, {{cliente}}! Temos o Tênis Run Pro esperando por você.");
    expect(r.state).toBe("EXECUTADA");
    expect(r.result).toMatch(/Oferta enviada a 1 cliente/);
    expect(r.result).toMatch(/deixaram de aceitar/);
    const sent = await prisma.emailDraft.findMany({ where: { organizationId: fx.org.id, type: "OFERTA_PERSONALIZADA" } });
    expect(sent).toHaveLength(1);
    expect(sent[0].customerId).toBe(ana.id);
    expect(sent[0].marketing).toBe(true);
    expect(sent[0].state).toBe("ENVIADO");
    expect(sent[0].body).toBe("Oi, Ana! Temos o Tênis Run Pro esperando por você.");
    expect(sent.some((e) => e.customerId === bruno.id)).toBe(false);
  });
});
