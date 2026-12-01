/**
 * Agentes › Automações no sistema real: modos, texto aprovado (sem desconto no automático), parcela, carrinho em
 * sequência, boas-vindas, Pix/boleto, resumo do dia, falha com a loja e avisos de estoque. Sem repetir envios.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { setMailAdapterForTests, type MailAdapter, type MailMessage } from "@/server/mail/adapter";
import { approveAutomationText, automationsPage, saveAutomationSteps, setAutomationMode, setAutomationParam } from "@/server/automations/core";
import { cartDetected, resolveSyncIssues, runOrgAutomations, setAutomationHourForTests, syncFailureSafe } from "@/server/automations/run";
import { reviewApproval } from "@/server/services/approvals";
import { createOrder, confirmOrder } from "@/server/services/sales";
import { saveCustomer } from "@/server/services/crm";
import { checkUrgent } from "@/server/services/smart-stock";
import { AUTO_TEXTS } from "@/lib/automations";
import { addDays } from "@/lib/dates";
import { makeOrg, product, receive, T, type OrgFx } from "./helpers";

class Capture implements MailAdapter {
  readonly mode = "SIMULATION" as const;
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
    return { mode: "SIMULATION" as const, state: "SIMULADO" as const, detail: "" };
  }
}

let fx: OrgFx;
let shoe: { id: string };
let mari: { id: string };
let rafa: { id: string };
let mail: Capture;
const TZ = "America/Sao_Paulo";
const tick = () => runOrgAutomations(fx.org.id, TZ);
const runs = (key: string) => prisma.automationRun.findMany({ where: { organizationId: fx.org.id, key }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  fx = await makeOrg("Automacoes");
  shoe = await product(fx, "RUN-PRO-42", { price: 20000 });
  await receive(fx, shoe.id, 30, 9000, 60);
  mari = await saveCustomer(fx.oper, null, { name: "Mariana Auto", email: "mariana.auto@example.com", marketingAllowed: true });
  rafa = await saveCustomer(fx.oper, null, { name: "Rafael Auto", email: "rafael.auto@example.com", marketingAllowed: false });
  setAutomationHourForTests(10);
});
afterEach(() => setMailAdapterForTests(null));
afterAll(() => setAutomationHourForTests(null));

describe("Configuração e texto aprovado", () => {
  it("operador não muda; automático só com texto aprovado; desconto nunca vai no automático; texto novo derruba a aprovação", async () => {
    await expect(setAutomationMode(fx.oper, "CARRINHO", "REGRA")).rejects.toThrow(/gestor ou administrador/);
    await expect(setAutomationMode(fx.gestor, "CARRINHO", "REGRA")).rejects.toThrow(/Aprove o texto/);
    const steps = structuredClone(AUTO_TEXTS.CARRINHO!);
    steps[1].body += "\n\nUse o cupom VOLTA10 e ganhe 10% de desconto.";
    await saveAutomationSteps(fx.gestor, "CARRINHO", steps);
    await expect(approveAutomationText(fx.gestor, "CARRINHO")).rejects.toThrow(/desconto, cupom ou porcentagem/);
    await saveAutomationSteps(fx.gestor, "CARRINHO", structuredClone(AUTO_TEXTS.CARRINHO!));
    await approveAutomationText(fx.gestor, "CARRINHO");
    await setAutomationMode(fx.gestor, "CARRINHO", "REGRA");
    let page = await automationsPage(fx.gestor);
    expect(page.config.CARRINHO.mode).toBe("REGRA");
    const edited = structuredClone(AUTO_TEXTS.CARRINHO!);
    edited[0].subject = "{nome}, ainda pensando no {produto}?";
    expect(await saveAutomationSteps(fx.gestor, "CARRINHO", edited)).toMatch(/voltou para rascunho/);
    page = await automationsPage(fx.gestor);
    expect(page.config.CARRINHO.mode).toBe("RASCUNHO");
    expect(page.config.CARRINHO.approvedAt).toBeNull();
    await approveAutomationText(fx.gestor, "CARRINHO");
    await setAutomationMode(fx.gestor, "CARRINHO", "REGRA");
  });
});

describe("Lembrete de parcela", () => {
  it("antes do vencimento vai para Aprovações; aprovado, sai na hora; atraso sempre para aprovar; nada se repete", async () => {
    const { order } = await createOrder(fx.oper, {
      customerId: mari.id,
      channel: "LOJA_FISICA",
      paymentMethod: "BOLETO",
      items: [{ productId: shoe.id, quantity: 2 }],
      receivables: [
        { dueDate: addDays(T, -2), amountCents: 20000 },
        { dueDate: addDays(T, 2), amountCents: 20000 },
      ],
    });
    await confirmOrder(fx.oper, order.id);
    await tick();
    await tick();
    const rs = await runs("PARCELA");
    expect(rs).toHaveLength(2);
    expect(rs.every((r) => r.outcome === "RASCUNHO")).toBe(true);
    const drafts = await prisma.emailDraft.findMany({ where: { organizationId: fx.org.id, eventKey: { startsWith: "auto:parcela:" } } });
    expect(drafts.every((d) => d.state === "AGUARDANDO_APROVACAO" && !d.marketing)).toBe(true);
    const soon = drafts.find((d) => d.subject.includes("vence em"))!;
    expect(soon.body).toMatch(/R\$\s200,00/);
    const a = await prisma.approvalRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, entityType: "EmailDraft", entityId: soon.id } });
    await reviewApproval(fx.gestor, a.id, true);
    expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: soon.id } })).state).toBe("ENVIADO");

    // modo automático: a parcela vencida continua indo para aprovação
    await approveAutomationText(fx.gestor, "PARCELA");
    await setAutomationMode(fx.gestor, "PARCELA", "REGRA");
    await prisma.automationRun.deleteMany({ where: { organizationId: fx.org.id, key: "PARCELA" } });
    await prisma.emailDraft.deleteMany({ where: { organizationId: fx.org.id, eventKey: { startsWith: "auto:parcela:" }, state: { not: "ENVIADO" } } });
    await prisma.approvalRequest.deleteMany({ where: { organizationId: fx.org.id, actionType: "ENVIO_EMAIL", state: "PENDENTE" } });
    await tick();
    const after = await runs("PARCELA");
    expect(after.find((r) => r.refKey?.endsWith(":1"))?.outcome).toBe("RASCUNHO");
  });
});

describe("Carrinho abandonado em sequência", () => {
  it("automático: 1ª mensagem depois do tempo escolhido, 2ª no dia seguinte; quem comprou não recebe a 2ª; sem permissão fica só a oportunidade", async () => {
    const r = await cartDetected(fx.org.id, { connectionId: "c1", cartId: "k1", customerId: mari.id, customerName: "Mariana Auto", productName: "Tênis Run Pro – 42", totalCents: 20000, recoveryUrl: "https://loja.example/carrinho/k1", at: new Date() });
    expect(r).toMatch(/sozinho depois de 3 horas/);
    const job = await prisma.automationJob.findFirstOrThrow({ where: { organizationId: fx.org.id, refKey: "cart:c1:k1:0" } });
    expect(job.dueAt.getTime()).toBeGreaterThan(Date.now() + 2.9 * 3_600_000);
    await tick();
    expect(await prisma.emailDraft.count({ where: { organizationId: fx.org.id, eventKey: "auto:cart:c1:k1:0" } })).toBe(0); // ainda não venceu
    await prisma.automationJob.update({ where: { id: job.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    await tick();
    const first = await prisma.emailDraft.findFirstOrThrow({ where: { organizationId: fx.org.id, eventKey: "auto:cart:c1:k1:0" } });
    expect(first.state).toBe("ENVIADO");
    expect(first.marketing).toBe(true);
    expect(first.subject).toBe("Mariana, ainda pensando no Tênis Run Pro – 42?");
    expect(first.body).toContain("https://loja.example/carrinho/k1");
    const second = await prisma.automationJob.findFirstOrThrow({ where: { organizationId: fx.org.id, refKey: "cart:c1:k1:1" } });
    // comprou antes da 2ª
    const { order } = await createOrder(fx.oper, { customerId: mari.id, channel: "LOJA_VIRTUAL", items: [{ productId: shoe.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
    await prisma.automationJob.update({ where: { id: second.id }, data: { dueAt: new Date(Date.now() - 1000) } });
    await tick();
    expect(await prisma.emailDraft.count({ where: { organizationId: fx.org.id, eventKey: "auto:cart:c1:k1:1" } })).toBe(0);
    expect((await runs("CARRINHO")).some((x) => x.detail.includes("comprou antes da 2ª"))).toBe(true);
    // a compra veio até 7 dias depois da mensagem: conta como venda trazida
    expect((await automationsPage(fx.gestor)).summary.revenueCents).toBeGreaterThan(0);

    expect(await cartDetected(fx.org.id, { connectionId: "c1", cartId: "k2", customerId: rafa.id, customerName: "Rafael Auto", productName: "Tênis", totalCents: 20000, recoveryUrl: null, at: new Date() })).toMatch(/não aceitou receber novidades/);
    expect(await prisma.automationJob.count({ where: { organizationId: fx.org.id, refKey: { startsWith: "cart:c1:k2" } } })).toBe(0);
  });
});

describe("Boas-vindas e Pix", () => {
  it("primeira compra de quem aceitou novidades começa a série (1ª agora, 2ª e 3ª depois); só uma vez", async () => {
    await approveAutomationText(fx.gestor, "BOAS_VINDAS");
    await setAutomationMode(fx.gestor, "BOAS_VINDAS", "REGRA");
    const nova = await saveCustomer(fx.oper, null, { name: "Bia Nova", email: "bia.nova@example.com", marketingAllowed: true });
    const { order } = await createOrder(fx.oper, { customerId: nova.id, channel: "LOJA_FISICA", items: [{ productId: shoe.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
    await tick();
    await tick();
    const welcome = await prisma.emailDraft.findMany({ where: { organizationId: fx.org.id, customerId: nova.id, eventKey: { startsWith: "auto:boas:" } } });
    expect(welcome).toHaveLength(1);
    expect(welcome[0].state).toBe("ENVIADO");
    expect(await prisma.automationJob.count({ where: { organizationId: fx.org.id, customerId: nova.id, key: "BOAS_VINDAS" } })).toBe(2);
    // Mariana já tinha compras antes: não é primeira compra
    expect(await prisma.emailDraft.count({ where: { organizationId: fx.org.id, customerId: mari.id, eventKey: { startsWith: "auto:boas:" } } })).toBe(0);
  });

  it("pedido da loja esperando pagamento há mais que o tempo escolhido: lembrete com o link do pedido, uma vez", async () => {
    const conn = await prisma.storeConnection.create({ data: { organizationId: fx.org.id, platform: "SIMULACAO", storeUrl: "https://loja.example", credentials: "{}", webhookSecret: "x", importedAt: new Date(), lastSyncAt: new Date() } });
    await prisma.storePendingOrder.create({ data: { organizationId: fx.org.id, connectionId: conn.id, externalId: "o77", productIds: [], number: "10077", customerId: rafa.id, totalCents: 19990, payment: "PIX", payUrl: "https://loja.example/pedido/o77/pagar", createdAt: new Date(Date.now() - 3 * 3_600_000) } });
    await tick();
    await tick();
    const d = await prisma.emailDraft.findMany({ where: { organizationId: fx.org.id, eventKey: { startsWith: "auto:pix:" } } });
    expect(d).toHaveLength(1);
    expect(d[0].state).toBe("AGUARDANDO_APROVACAO"); // padrão: para aprovar
    expect(d[0].marketing).toBe(false); // lembrete de pagamento não é marketing
    expect(d[0].body).toContain("https://loja.example/pedido/o77/pagar");
    expect(d[0].subject).toContain("#10077");
  });
});

describe("Avisos para a equipe", () => {
  it("resumo do dia: e-mail para a gestão uma vez por dia, a partir do horário escolhido", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    await setAutomationParam(fx.gestor, "RESUMO_DIARIO", 9);
    await prisma.automationRun.deleteMany({ where: { organizationId: fx.org.id, key: "RESUMO_DIARIO" } }); // as rodadas anteriores (10h) já mandaram o de hoje
    setAutomationHourForTests(8);
    await tick();
    expect(mail.sent.filter((m) => m.subject.startsWith("Resumo de"))).toHaveLength(0);
    setAutomationHourForTests(10);
    await tick();
    await tick();
    const digests = mail.sent.filter((m) => m.subject.startsWith("Resumo de"));
    expect(digests.map((m) => m.to).sort()).toEqual([fx.admin, fx.gestor].map((c) => `${c.role!.toLowerCase()}-${fx.org.slug}@test.local`).sort());
    expect(digests[0].body).toContain("A RECEBER DE CLIENTES");
    expect(digests[0].body).toContain("Mariana Auto");
  });

  it("falha com a loja: aviso aberto no sino e por e-mail, sem repetir; fecha quando a sincronização volta", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    await syncFailureSafe(fx.org.id, "Importar pedido #10231", "a loja respondeu 500", false);
    await syncFailureSafe(fx.org.id, "Importar pedido #10231", "a loja respondeu 500", false);
    let page = await automationsPage(fx.gestor);
    expect(page.issues).toHaveLength(1);
    expect(mail.sent.filter((m) => m.subject.includes("falha com a loja"))).toHaveLength(2); // admin e gestor
    expect(await prisma.notification.count({ where: { organizationId: fx.org.id, title: "Loja virtual: algo não passou para o Jett" } })).toBe(1);
    await resolveSyncIssues(fx.org.id, "a sincronização seguinte deu certo");
    page = await automationsPage(fx.gestor);
    expect(page.issues).toHaveLength(0);
    expect(page.runs[0].outcome).toBe("RESOLVIDO");
  });

  it("aviso de estoque acabando desligado: nada sai na hora", async () => {
    await setAutomationMode(fx.gestor, "ESTOQUE_ACABANDO", "DESLIGADA");
    expect(await checkUrgent(fx.org.id, null)).toBe(0);
    await setAutomationMode(fx.gestor, "ESTOQUE_ACABANDO", "LIGADA");
  });
});
