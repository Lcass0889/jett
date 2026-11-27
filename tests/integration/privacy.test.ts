import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { updateSettings } from "@/server/services/settings";
import { confirmVerificationCode, postPublicMessage, requestVerificationCode, startPublicConversation } from "@/server/services/public-chat";
import { saveCustomer } from "@/server/services/crm";
import { createOrder, confirmOrder } from "@/server/services/sales";
import { anonymizeCustomer, createPublicPrivacyRequest, exportCustomerData, listPrivacyRequests, updatePrivacyRequest } from "@/server/services/privacy";
import { setMailAdapterForTests, type MailAdapter, type MailMessage } from "@/server/mail/adapter";
import { resetRateLimits } from "@/server/rate-limit";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

class Capture implements MailAdapter {
  readonly mode = "REAL" as const;
  sent: MailMessage[] = [];
  async send(msg: MailMessage) {
    this.sent.push(msg);
    return { mode: "REAL" as const, state: "ENVIADO" as const, detail: "ok" };
  }
}
const codeOf = (m: MailMessage) => m.body.match(/\b(\d{6})\b/)![1];

let fx: OrgFx;
let other: OrgFx;
let joana: { id: string };
let pedro: { id: string };
let orderNumber: number;
let pedroOrder: number;

beforeAll(async () => {
  fx = await makeOrg("Lgpd");
  other = await makeOrg("LgpdOutra");
  await updateSettings(fx.admin, { publicChat: { enabled: true, greeting: "" } });
  const p = await product(fx, "LGPD-TENIS", { price: 20000, name: "Tênis LGPD" });
  await receive(fx, p.id, 10, 9000, 5);
  joana = await saveCustomer(fx.oper, null, { name: "Joana Lima", email: "joana@example.com", phone: "11 90000-0000", marketingAllowed: true });
  pedro = await saveCustomer(fx.oper, null, { name: "Pedro Alves", email: "pedro@example.com", marketingAllowed: false });
  const o1 = await createOrder(fx.oper, { customerId: joana.id, channel: "LOJA_FISICA", items: [{ productId: p.id, quantity: 1 }] });
  await confirmOrder(fx.oper, o1.order.id);
  orderNumber = o1.order.number;
  const o2 = await createOrder(fx.oper, { customerId: pedro.id, channel: "LOJA_FISICA", items: [{ productId: p.id, quantity: 1 }] });
  await confirmOrder(fx.oper, o2.order.id);
  pedroOrder = o2.order.number;
});

afterEach(() => {
  setMailAdapterForTests(null);
  resetRateLimits();
});

describe("Chat: confirmação de identidade por código", () => {
  it("e-mail que não é cliente: mesma resposta, nada enviado", async () => {
    const mail = new Capture();
    setMailAdapterForTests(mail);
    const c = await startPublicConversation(fx.org.slug, { name: "Alguém", email: "ninguem@example.com", consent: true, message: "Oi" }, "2.2.2.2");
    const r = await requestVerificationCode(fx.org.slug, c.token, "2.2.2.2");
    expect(r.message).toMatch(/Se este e-mail estiver no cadastro/);
    expect(mail.sent).toHaveLength(0);
    await expect(confirmVerificationCode(fx.org.slug, c.token, "123456", "2.2.2.2")).rejects.toThrow(/inválido ou expirado/);
  });

  it("cliente confirma com o código e passa a ver o próprio pedido (e só o próprio); IA volta a atender", async () => {
    const mail = new Capture();
    setMailAdapterForTests(mail);
    const c = await startPublicConversation(fx.org.slug, { name: "Joana", email: "joana@example.com", consent: true, message: `Qual o status do pedido #${orderNumber}?` }, "3.3.3.3");
    // sem verificação: nada de status, conversa vai para a equipe
    expect(c.conversation.messages.filter((m) => m.from === "ai").at(-1)!.text).toMatch(/Confirmar meu e-mail/);
    expect(c.conversation.canVerify).toBe(true);
    const r = await requestVerificationCode(fx.org.slug, c.token, "3.3.3.3");
    expect(r.message).toMatch(/Se este e-mail estiver no cadastro/);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("joana@example.com");
    const code = codeOf(mail.sent[0]);
    const conv = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Joana" } });
    expect(conv.verifyCodeHash).not.toContain(code); // só o hash fica no banco
    const wrong = code === "000000" ? "111111" : "000000";
    await expect(confirmVerificationCode(fx.org.slug, c.token, wrong, "3.3.3.3")).rejects.toThrow(/Restam 4/);
    // código de outra loja não vale
    await expect(confirmVerificationCode(other.org.slug, c.token, code, "3.3.3.3")).rejects.toMatchObject({ status: 404 });
    const v = await confirmVerificationCode(fx.org.slug, c.token, code, "3.3.3.3");
    expect(v.verified).toBe(true);
    expect(v.messages.at(-1)!.text).toMatch(/Identidade confirmada/);
    const after = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } });
    expect(after.customerId).toBe(joana.id);
    expect(after.status).toBe("AI");
    const v2 = await postPublicMessage(fx.org.slug, c.token, `Qual o status do pedido #${orderNumber}?`, "3.3.3.3");
    expect(v2.messages.filter((m) => m.from === "ai").at(-1)!.text).toMatch(new RegExp(`#${orderNumber} está`));
    const v3 = await postPublicMessage(fx.org.slug, c.token, `E o pedido #${pedroOrder}?`, "3.3.3.3");
    expect(v3.messages.filter((m) => m.from === "ai").at(-1)!.text).not.toMatch(new RegExp(`#${pedroOrder} está`));
  });

  it("5 tentativas erradas invalidam o código", async () => {
    const mail = new Capture();
    setMailAdapterForTests(mail);
    const c = await startPublicConversation(fx.org.slug, { name: "Tentativas", email: "pedro@example.com", consent: true, message: "Oi" }, "4.4.4.4");
    await requestVerificationCode(fx.org.slug, c.token, "4.4.4.4");
    const code = codeOf(mail.sent[0]);
    const wrong = code === "999999" ? "888888" : "999999";
    for (let i = 0; i < 5; i++) await expect(confirmVerificationCode(fx.org.slug, c.token, wrong, "4.4.4.4")).rejects.toThrow();
    await expect(confirmVerificationCode(fx.org.slug, c.token, code, "4.4.4.4")).rejects.toThrow(/inválido ou expirado/);
  });
});

describe("LGPD: pedidos, exportação e anonimização", () => {
  it("formulário público registra o pedido com prazo de 15 dias e avisa a equipe; robô e loja inexistente recusados", async () => {
    const r = await createPublicPrivacyRequest(fx.org.slug, { name: "Joana Lima", email: "JOANA@example.com", type: "ACESSO", details: "Quero meus dados" }, "5.5.5.5");
    expect(r.number).toBeGreaterThan(0);
    const req = await prisma.privacyRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, number: r.number } });
    expect(req.email).toBe("joana@example.com");
    expect(Math.round((req.dueAt.getTime() - req.createdAt.getTime()) / 86_400_000)).toBe(15);
    expect(await prisma.notification.count({ where: { organizationId: fx.org.id, entityId: req.id } })).toBe(1);
    await expect(createPublicPrivacyRequest(fx.org.slug, { name: "Robô", email: "x@example.com", type: "ACESSO", website: "spam" }, "5.5.5.5")).rejects.toMatchObject({ status: 400 });
    await expect(createPublicPrivacyRequest("nao-existe", { name: "X Y", email: "x@example.com", type: "ACESSO" }, "5.5.5.5")).rejects.toMatchObject({ status: 404 });
  });

  it("equipe trata o pedido: operador não acessa; concluir exige resposta registrada", async () => {
    await expect(listPrivacyRequests(fx.oper)).rejects.toMatchObject({ status: 403 });
    const rows = await listPrivacyRequests(fx.gestor);
    const req = rows.find((r) => r.email === "joana@example.com")!;
    expect(req.candidates.map((c) => c.id)).toEqual([joana.id]);
    await expect(updatePrivacyRequest(fx.gestor, req.id, { status: "CONCLUIDO" })).rejects.toThrow(/Descreva a resposta/);
    const done = await updatePrivacyRequest(fx.gestor, req.id, { customerId: joana.id, identityChecked: true, status: "CONCLUIDO", resolution: "Arquivo enviado por e-mail." });
    expect(done.resolvedAt).not.toBeNull();
    await expect(updatePrivacyRequest(other.gestor, req.id, { status: "ABERTO" })).rejects.toMatchObject({ status: 404 });
  });

  it("exportação traz só os dados do titular e é auditada", async () => {
    await expect(exportCustomerData(fx.oper, joana.id)).rejects.toMatchObject({ status: 403 });
    await expect(exportCustomerData(other.gestor, joana.id)).rejects.toMatchObject({ status: 404 });
    const d = await exportCustomerData(fx.gestor, joana.id);
    expect(d.titular.email).toBe("joana@example.com");
    expect(d.pedidos.map((o) => o.numero)).toEqual([orderNumber]);
    expect(d.conversas.length).toBeGreaterThan(0);
    expect(JSON.stringify(d)).not.toContain("pedro@example.com");
    expect(JSON.stringify(d)).not.toMatch(/unitCostCents|custo/i);
    expect(await prisma.auditEvent.count({ where: { entityId: joana.id, action: "privacidade.exportar" } })).toBe(1);
  });

  it("anonimização: só admin, exige o nome exato, apaga dados pessoais e mantém pedidos sem identificação", async () => {
    await expect(anonymizeCustomer(fx.gestor, joana.id, "Joana Lima")).rejects.toMatchObject({ status: 403 });
    await expect(anonymizeCustomer(fx.admin, joana.id, "Joana")).rejects.toThrow(/exatamente/);
    const r = await anonymizeCustomer(fx.admin, joana.id, "Joana Lima");
    expect(r.label).toMatch(/^Cliente anonimizado /);
    const c = await prisma.customer.findUniqueOrThrow({ where: { id: joana.id } });
    expect([c.email, c.phone, c.notes, c.marketingAllowed, c.active]).toEqual([null, null, null, false, false]);
    const convs = await prisma.conversation.findMany({ where: { organizationId: fx.org.id, customerId: joana.id }, include: { messages: true } });
    expect(convs.length).toBeGreaterThan(0);
    for (const v of convs) {
      expect([v.contactName, v.contactEmail, v.publicTokenHash]).toEqual([null, null, null]);
      expect(v.messages.filter((m) => m.authorType !== "SYSTEM").every((m) => m.content === "[removido a pedido do titular]")).toBe(true);
    }
    const order = await prisma.order.findFirstOrThrow({ where: { organizationId: fx.org.id, number: orderNumber } });
    expect(order.customerId).toBe(joana.id);
    expect(order.totalCents).toBe(20000);
    const pr = await prisma.privacyRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, customerId: joana.id } });
    expect(pr.email).toBe("anonimizado");
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { entityId: joana.id, action: "privacidade.anonimizar" } });
    expect(audit.metadata).not.toMatch(/Joana|joana@/);
    await expect(anonymizeCustomer(fx.admin, joana.id, r.label)).rejects.toThrow(/já foi anonimizado/);
    // outro cliente intacto
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: pedro.id } })).email).toBe("pedro@example.com");
  });
});
