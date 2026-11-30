import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createAndConfirmOrder } from "@/server/services/sales";
import { checkUrgent, countProduct, endLearning, inventorySnapshotCsv, markOrdered, markWrong, quickOut, smartStockPage } from "@/server/services/smart-stock";
import { makeOrg, product, receive, qtyOf, type OrgFx } from "./helpers";

let fx: OrgFx;
let p: { id: string };

const urgentNotes = () => prisma.notification.count({ where: { organizationId: fx.org.id, type: "ESTOQUE_ACABANDO", entityId: p.id } });
const sell = (qty: number) => createAndConfirmOrder(fx.oper, { items: [{ productId: p.id, quantity: qty }], channel: "LOJA_FISICA", paymentMethod: "PIX" } as never, { confirm: true, receiveNow: false });
const rowOf = async () => {
  const d = await smartStockPage(fx.gestor);
  const g = d.groups;
  return [...g.check, ...g.out, ...g.now, ...g.week, ...g.stuck, ...g.excess, ...g.coming, ...g.quiet].find((r) => r.product.id === p.id) ?? null;
};

beforeAll(async () => {
  fx = await makeOrg("Estoque inteligente");
  p = await product(fx, "GARRAFA-750", { name: "Garrafa 750 ml", price: 8990, min: 2 });
  await receive(fx, p.id, 25, 4000, 40);
});

describe("Estoque inteligente no sistema real", () => {
  it("modo aprendizado: nos primeiros 14 dias nada sai na hora", async () => {
    await sell(10);
    await sell(15);
    expect(await qtyOf(p.id)).toBe(0);
    expect(await urgentNotes()).toBe(0);
    const d = await smartStockPage(fx.gestor);
    expect(d.learning).not.toBeNull();
    expect(d.groups.out.map((r) => r.product.id)).toContain(p.id);
  });

  it("aviso urgente sai uma vez por episódio e nunca cria nada para fornecedor", async () => {
    await endLearning(fx.gestor);
    expect(await urgentNotes()).toBe(1);
    await checkUrgent(fx.org.id, null);
    await checkUrgent(fx.org.id, [p.id]);
    expect(await urgentNotes()).toBe(1);
    expect(await prisma.approvalRequest.count({ where: { organizationId: fx.org.id, actionType: "RASCUNHO_FORNECEDOR" } })).toBe(0);
  });

  it("“Já comprei” fica só no Jett e para o aviso até a compra entrar", async () => {
    await expect(markOrdered(fx.oper, p.id, 20, 5)).rejects.toThrow();
    await markOrdered(fx.gestor, p.id, 20, 5);
    expect((await rowOf())?.status).toBe("A_CAMINHO");
    await receive(fx, p.id, 20, 4000, 0);
    const r = await rowOf();
    // em dia: sai das listas de aviso (e não fica mais "a caminho")
    expect(r?.status ?? "OK").not.toBe("A_CAMINHO");
    expect(r?.ordered ?? null).toBeNull();
    // o episódio terminou: se voltar a acabar, avisa de novo
    expect((await prisma.stockWatch.findFirstOrThrow({ where: { organizationId: fx.org.id, productId: p.id } })).notifiedStatus).toBeNull();
  });

  it("contagem às cegas corrige o saldo e deixa o saldo confiável; operador não ajusta", async () => {
    await expect(countProduct(fx.oper, p.id, 18, "Perda ou furto")).rejects.toThrow();
    const msg = await countProduct(fx.gestor, p.id, 18, "Perda ou furto");
    expect(msg).toMatch(/o sistema tinha 20/);
    expect(await qtyOf(p.id)).toBe(18);
    expect((await prisma.stockWatch.findFirstOrThrow({ where: { organizationId: fx.org.id, productId: p.id } })).countedAt).not.toBeNull();
  });

  it("“Vendi” registra a venda fora da loja virtual; saída sem venda só para gestor", async () => {
    const msg = await quickOut(fx.oper, p.id, 1, "WHATSAPP");
    expect(msg).toMatch(/venda #\d+/);
    const o = await prisma.order.findFirstOrThrow({ where: { organizationId: fx.org.id }, orderBy: { createdAt: "desc" } });
    expect(o.channel).toBe("WHATSAPP");
    expect(o.status).toBe("CONFIRMED");
    expect(await qtyOf(p.id)).toBe(17);
    await expect(quickOut(fx.oper, p.id, 1, "PERDA")).rejects.toThrow();
    await quickOut(fx.gestor, p.id, 1, "AVARIA");
    expect(await qtyOf(p.id)).toBe(16);
    await expect(quickOut(fx.gestor, p.id, 999, "BALCAO")).rejects.toThrow(/só 16 un/);
  });

  it("“Isso está errado” muda na hora e o inventário do contador sai só para quem vê custos", async () => {
    await markWrong(fx.oper, p.id, "EPOCA_FRACA");
    expect((await rowOf())?.snoozedUntil).not.toBeNull();
    await expect(inventorySnapshotCsv(fx.oper)).rejects.toThrow();
    const csv = await inventorySnapshotCsv(fx.gestor);
    expect(csv).toContain("GARRAFA-750;Garrafa 750 ml;;16;40,00;640,00;");
    expect(csv).toContain("TOTAL");
  });
});
