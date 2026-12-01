import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { verifyPassword } from "@/server/auth/session-core";
import { passwordProblem } from "@/server/auth/password";
import { addMember, changeOwnPassword, createOrganization, resetMemberPassword, setMemberActive } from "@/server/services/accounts";
import { updateSettings } from "@/server/services/settings";
import { getPublicConversation, postPublicMessage, startPublicConversation } from "@/server/services/public-chat";
import { agentAction, getConversation } from "@/server/services/conversations";
import { saveCustomer } from "@/server/services/crm";
import { createOrder, confirmOrder } from "@/server/services/sales";
import { createEmail, submitEmail, reviewEmail, sendEmail, saveCampaign, submitCampaign, reviewCampaign, sendCampaign } from "@/server/services/mailx";
import { setMailAdapterForTests, renderBodies, type MailAdapter, type MailMessage } from "@/server/mail/adapter";
import { unsubscribeToken } from "@/server/mail/unsubscribe";
import { unsubscribe, unsubscribeInfo } from "@/server/services/unsubscribe";
import { resetRateLimits } from "@/server/rate-limit";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

let fx: OrgFx;
let other: OrgFx;

beforeAll(async () => {
  fx = await makeOrg("Real");
  other = await makeOrg("Outra");
});

afterEach(() => {
  setMailAdapterForTests(null);
  resetRateLimits();
});

describe("Contas reais", () => {
  it("cria organização vazia em modo REAL com admin de senha temporária", async () => {
    const r = await createOrganization({ name: "Loja Nova", slug: `loja-nova-${Date.now()}`, adminName: "Maria Silva", adminEmail: `maria-${Date.now()}@loja.test` });
    expect(r.tempPassword).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(JSON.parse(r.org.settings).dataMode).toBe("REAL");
    const u = await prisma.user.findUniqueOrThrow({ where: { email: r.adminEmail } });
    expect(u.mustChangePassword).toBe(true);
    expect(await verifyPassword(r.tempPassword!, u.passwordHash)).toBe(true);
    expect(await prisma.warehouse.count({ where: { organizationId: r.org.id, isDefault: true } })).toBe(1);
    expect(await prisma.product.count({ where: { organizationId: r.org.id } })).toBe(0);
    await expect(createOrganization({ name: "Outra Loja", slug: r.org.slug, adminName: "Outra Pessoa", adminEmail: "y@loja.test" })).rejects.toMatchObject({ status: 409 });
  });

  it("admin adiciona pessoa; senha temporária não fica em claro nem na auditoria; só admin pode", async () => {
    const email = `nova-${Date.now()}@loja.test`;
    await expect(addMember(fx.gestor, { name: "Nova Pessoa", email, role: "OPERADOR" })).rejects.toMatchObject({ status: 403 });
    const r = await addMember(fx.admin, { name: "Nova Pessoa", email, role: "OPERADOR" });
    expect(r.tempPassword).toBeTruthy();
    const u = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(u.passwordHash).not.toContain(r.tempPassword!);
    const audits = await prisma.auditEvent.findMany({ where: { organizationId: fx.org.id, entityId: u.id } });
    expect(JSON.stringify(audits)).not.toContain(r.tempPassword!);
    await expect(addMember(fx.admin, { name: "Nova Pessoa", email, role: "OPERADOR" })).rejects.toMatchObject({ status: 409 });
  });

  it("conta usada em outra organização: entra sem trocar a senha dela e não pode ter a senha redefinida por esta", async () => {
    const otherAdmin = await prisma.user.findUniqueOrThrow({ where: { id: other.admin.userId! } });
    const r = await addMember(fx.admin, { name: "Outra Conta", email: otherAdmin.email, role: "OPERADOR" });
    expect(r.existingAccount).toBe(true);
    expect(r.tempPassword).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: otherAdmin.id } })).passwordHash).toBe(otherAdmin.passwordHash);
    await expect(resetMemberPassword(fx.admin, otherAdmin.id)).rejects.toThrow(/outra organização/);
  });

  it("redefinir e desativar encerram sessões; ninguém desativa o próprio acesso", async () => {
    const r = await addMember(fx.admin, { name: "Temp", email: `temp-${Date.now()}@loja.test`, role: "GESTOR" });
    await prisma.session.create({ data: { tokenHash: `h-${Date.now()}`, userId: r.userId, organizationId: fx.org.id, expiresAt: new Date(Date.now() + 3600_000) } });
    const reset = await resetMemberPassword(fx.admin, r.userId);
    expect(reset.tempPassword).toBeTruthy();
    expect(await prisma.session.count({ where: { userId: r.userId } })).toBe(0);
    await setMemberActive(fx.admin, r.userId, false);
    expect((await prisma.membership.findFirstOrThrow({ where: { userId: r.userId, organizationId: fx.org.id } })).active).toBe(false);
    await expect(setMemberActive(fx.admin, fx.admin.userId!, false)).rejects.toThrow(/próprio/);
  });

  it("troca da própria senha valida a atual e a política, e mantém só a sessão atual", async () => {
    const email = `troca-${Date.now()}@loja.test`;
    const r = await addMember(fx.admin, { name: "Troca Senha", email, role: "OPERADOR" });
    const s1 = await prisma.session.create({ data: { tokenHash: `a-${Date.now()}`, userId: r.userId, organizationId: fx.org.id, expiresAt: new Date(Date.now() + 3600_000) } });
    await prisma.session.create({ data: { tokenHash: `b-${Date.now()}`, userId: r.userId, organizationId: fx.org.id, expiresAt: new Date(Date.now() + 3600_000) } });
    const ctx = { orgId: fx.org.id, userId: r.userId, role: "OPERADOR" as const, actorType: "USER" as const, tz: "America/Sao_Paulo", sessionId: s1.id };
    await expect(changeOwnPassword(ctx, "errada", "Nova-senha-2026")).rejects.toThrow(/atual/);
    await expect(changeOwnPassword(ctx, r.tempPassword!, "12345678901")).rejects.toThrow();
    await changeOwnPassword(ctx, r.tempPassword!, "Nova-senha-2026");
    const u = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(u.mustChangePassword).toBe(false);
    expect(await verifyPassword("Nova-senha-2026", u.passwordHash)).toBe(true);
    expect((await prisma.session.findMany({ where: { userId: r.userId } })).map((s) => s.id)).toEqual([s1.id]);
  });

  it("política de senha", () => {
    expect(passwordProblem("curta1")).toMatch(/10/);
    expect(passwordProblem("senha123senha")).toMatch(/comum/);
    expect(passwordProblem("somenteletras")).toMatch(/Misture/);
    expect(passwordProblem("maria.silva2026", { email: "maria.silva@x.com" })).toMatch(/e-mail/);
    expect(passwordProblem("Cavalo-Bateria-42")).toBeNull();
    // chave aleatória longa: vale só pelo tamanho, até 512 caracteres
    expect(passwordProblem("qwertyuiopasdfghjklzxcvbnmQWERTY")).toBeNull();
    expect(passwordProblem("a1B2".repeat(100))).toBeNull();
    expect(passwordProblem("a1B2".repeat(130))).toMatch(/512/);
  });
});

describe("Chat público do site", () => {
  let orderNumber: number;
  let slug: string;
  beforeAll(async () => {
    slug = fx.org.slug;
    const p = await product(fx, "CHAT-TENIS-42", { price: 29990, name: "Tênis Chat 42" });
    await receive(fx, p.id, 5, 10000, 5);
    const cust = await saveCustomer(fx.oper, null, { name: "Cliente Real", email: "cliente.real@example.com", marketingAllowed: false });
    const { order } = await createOrder(fx.oper, { customerId: cust.id, channel: "LOJA_FISICA", items: [{ productId: p.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
    orderNumber = order.number;
  });

  const start = (extra: Record<string, unknown> = {}, ip = "1.1.1.1") => startPublicConversation(slug, { name: "Visitante", email: "cliente.real@example.com", consent: true, message: "Olá, qual o prazo de entrega?", ...extra }, ip);

  it("desativado por padrão: 404 sem revelar a organização", async () => {
    await expect(start()).rejects.toMatchObject({ status: 404 });
    await updateSettings(fx.admin, { publicChat: { enabled: true, greeting: "" } });
  });

  it("exige consentimento e bloqueia robô (campo invisível)", async () => {
    await expect(start({ consent: false })).rejects.toThrow();
    await expect(start({ website: "http://spam" })).rejects.toMatchObject({ status: 400 });
  });

  it("conversa com a IA; e-mail igual ao de um cliente NÃO libera dados de pedido", async () => {
    const r = await start();
    expect(r.token.length).toBeGreaterThan(30);
    expect(r.conversation.messages.some((m) => m.from === "ai")).toBe(true);
    const v = await postPublicMessage(slug, r.token, `Qual o status do pedido #${orderNumber}?`, "1.1.1.1");
    const last = v.messages.filter((m) => m.from === "ai").at(-1)!;
    expect(last.text).not.toMatch(/Confirmado|Separação|Enviado|Entregue|está:/);
    // mensagens internas (motivo do encaminhamento) não aparecem para o visitante
    expect(JSON.stringify(v)).not.toMatch(/Encaminhado para humano|sem cliente verificado/);
    const conv = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Visitante" }, orderBy: { createdAt: "desc" } });
    expect(conv.customerId).toBeNull();
    expect(conv.verifiedCustomer).toBe(false);
    expect(conv.consentVersion).toBe("privacidade-v2");
    expect(conv.publicTokenHash).not.toBe(r.token);
    // a equipe vê o contato, o aviso de cliente com mesmo e-mail, e não vê o hash do token
    const staff = await getConversation(fx.oper, conv.id);
    expect(staff.matchingCustomer?.name).toBe("Cliente Real");
    expect(JSON.stringify(staff)).not.toContain(conv.publicTokenHash!);
    // "cadastrar" recusa quando o e-mail já existe (exige verificação)
    await expect(agentAction(fx.oper, conv.id, "cadastrar")).rejects.toThrow(/Já existe/);
  });

  it("resposta da equipe chega ao visitante só com o primeiro nome; token errado ou de outra loja não abre", async () => {
    const r = await start({ email: "", name: "Ana Visitante" });
    const conv = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Ana Visitante" } });
    await agentAction(fx.oper, conv.id, "responder", { content: "Oi! Posso ajudar?" });
    const v = await getPublicConversation(slug, r.token);
    const agent = v.messages.find((m) => m.from === "agent")!;
    expect(agent.text).toBe("Oi! Posso ajudar?");
    expect(agent.author).toBe("OPERADOR");
    await expect(getPublicConversation(slug, r.token + "x")).rejects.toMatchObject({ status: 404 });
    await updateSettings(other.admin, { publicChat: { enabled: true, greeting: "" } });
    await expect(getPublicConversation(other.org.slug, r.token)).rejects.toMatchObject({ status: 404 });
    // novo contato sem e-mail pode ser cadastrado como cliente verificado (registro novo, sem histórico)
    await agentAction(fx.oper, conv.id, "cadastrar");
    const linked = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id }, include: { customer: true } });
    expect(linked.customer?.name).toBe("Ana Visitante");
    expect(linked.customer?.marketingAllowed).toBe(false);
  });

  it("cadastro automático: visitante novo com e-mail vira cliente vinculado, sem liberar pedidos", async () => {
    const r = await start({ name: "Bruno Novo", email: "bruno.novo@example.com" }, "2.2.2.1");
    const conv = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Bruno Novo" }, include: { customer: true, messages: true } });
    expect(conv.customer?.name).toBe("Bruno Novo");
    expect(conv.customer?.email).toBe("bruno.novo@example.com");
    expect(conv.customer?.marketingAllowed).toBe(false);
    expect(conv.verifiedCustomer).toBe(false); // contato digitado pelo visitante: continua sem verificação
    expect(conv.messages.some((m) => m.authorType === "SYSTEM" && m.content.startsWith("Contato cadastrado automaticamente"))).toBe(true);
    // nada a confirmar nesta conversa: o visitante não recebe botão nem código por e-mail
    expect(r.conversation.canVerify).toBe(false);
    // a mesma pessoa voltando com o mesmo e-mail não duplica o cadastro nem é vinculada sem verificação
    await start({ name: "Bruno de Novo", email: "Bruno.Novo@example.com" }, "2.2.2.2");
    expect(await prisma.customer.count({ where: { organizationId: fx.org.id, email: "bruno.novo@example.com" } })).toBe(1);
    const again = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Bruno de Novo" } });
    expect(again.customerId).toBeNull();
    // e-mail de cliente existente: não cria nem vincula
    expect(await prisma.customer.count({ where: { organizationId: fx.org.id, email: "cliente.real@example.com" } })).toBe(1);
  });

  it("cadastro automático por telefone compara só os dígitos; sem e-mail nem telefone não cadastra", async () => {
    await start({ name: "Carla Fone", email: "", phone: "(11) 98888-7777" }, "2.2.3.1");
    const carla = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Carla Fone" }, include: { customer: true } });
    expect(carla.customer?.phone).toBe("(11) 98888-7777");
    expect(carla.customer?.preferredChannel).toBe("WHATSAPP");
    await start({ name: "Carla Outra Vez", email: "", phone: "+55 11 988887777" }, "2.2.3.2");
    expect((await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Carla Outra Vez" } })).customerId).toBeNull();
    await start({ name: "Sem Contato", email: "" }, "2.2.3.3");
    expect((await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Sem Contato" } })).customerId).toBeNull();
    expect(await prisma.customer.count({ where: { organizationId: fx.org.id, name: { in: ["Carla Outra Vez", "Sem Contato"] } } })).toBe(0);
  });

  it("cadastro automático desligado nas configurações: ninguém é cadastrado sozinho", async () => {
    await updateSettings(fx.admin, { publicChat: { autoRegister: false } });
    await start({ name: "Davi Desligado", email: "davi@example.com" }, "2.2.4.1");
    expect((await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactName: "Davi Desligado" } })).customerId).toBeNull();
    expect(await prisma.customer.count({ where: { organizationId: fx.org.id, email: "davi@example.com" } })).toBe(0);
    await updateSettings(fx.admin, { publicChat: { autoRegister: true } });
  });

  it("limite de conversas por rede", async () => {
    for (let i = 0; i < 5; i++) await start({}, "9.9.9.9");
    await expect(start({}, "9.9.9.9")).rejects.toMatchObject({ status: 429 });
  });
});

class FakeAdapter implements MailAdapter {
  readonly mode = "REAL" as const;
  sent: MailMessage[] = [];
  constructor(private failFor: Set<string> = new Set()) {}
  async send(msg: MailMessage) {
    if (this.failFor.has(msg.to)) return { mode: "REAL" as const, state: "FALHOU" as const, detail: "recusado" };
    this.sent.push(msg);
    return { mode: "REAL" as const, state: "ENVIADO" as const, detail: "ok" };
  }
}

describe("E-mail real", () => {
  let ana: { id: string };
  let bia: { id: string };
  beforeAll(async () => {
    ana = await saveCustomer(fx.oper, null, { name: "Ana Mkt", email: "ana.mkt@example.com", marketingAllowed: true });
    bia = await saveCustomer(fx.oper, null, { name: "Bia Mkt", email: "bia.mkt@example.com", marketingAllowed: true });
  });

  it("falha do servidor de e-mail: nada registrado como enviado, volta para Aprovado; nova tentativa envia uma vez", async () => {
    const e = await createEmail(fx.oper, { customerId: ana.id, type: "REATIVACAO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    setMailAdapterForTests(new FakeAdapter(new Set(["ana.mkt@example.com"])));
    await expect(sendEmail(fx.oper, e.id)).rejects.toThrow(/Não foi possível enviar/);
    expect((await prisma.emailDraft.findUniqueOrThrow({ where: { id: e.id } })).state).toBe("APROVADO");
    expect(await prisma.emailDispatch.count({ where: { emailDraftId: e.id } })).toBe(0);
    const ok = new FakeAdapter();
    setMailAdapterForTests(ok);
    const r = await sendEmail(fx.oper, e.id);
    await sendEmail(fx.oper, e.id);
    expect(r.draft.state).toBe("ENVIADO");
    expect(r.dispatch?.mode).toBe("REAL");
    expect(ok.sent).toHaveLength(1);
    // marketing leva link de descadastro e remetente/resposta da empresa
    expect(ok.sent[0].unsubscribeUrl).toContain(`/descadastro/${ana.id}.`);
    expect(renderBodies(ok.sent[0]).text).toContain("Para não receber mais");
  });

  it("campanha com falha parcial: reenviar processa só quem ficou pendente", async () => {
    const c = await saveCampaign(fx.gestor, null, { name: "Campanha real", subject: "Oi {{cliente}}", body: "Novidades para você, {{cliente}}.", segment: { type: "TODOS_COM_PERMISSAO" } });
    await submitCampaign(fx.gestor, c.id);
    await reviewCampaign(fx.admin, c.id, true);
    setMailAdapterForTests(new FakeAdapter(new Set(["bia.mkt@example.com"])));
    const r1 = await sendCampaign(fx.gestor, c.id);
    expect(r1.failed).toBe(1);
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).state).toBe("APROVADA");
    const ok = new FakeAdapter();
    setMailAdapterForTests(ok);
    const r2 = await sendCampaign(fx.gestor, c.id);
    expect(r2.failed).toBe(0);
    expect(ok.sent.map((m) => m.to)).toEqual(["bia.mkt@example.com"]);
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).state).toBe("ENVIADA");
    expect(await prisma.campaignRecipient.count({ where: { campaignId: c.id, customerId: bia.id, dispatchState: "ENVIADO" } })).toBe(1);
  });

  it("descadastro pelo link: assinatura conferida, idempotente, auditado; token adulterado não vale", async () => {
    const token = unsubscribeToken(fx.org.id, bia.id);
    expect((await unsubscribeInfo(token))?.subscribed).toBe(true);
    expect((await unsubscribe(`${bia.id}.adulterado`)).ok).toBe(false);
    expect((await unsubscribe(unsubscribeToken(other.org.id, bia.id))).ok).toBe(false);
    expect((await unsubscribe(token)).ok).toBe(true);
    expect((await unsubscribe(token)).ok).toBe(true);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: bia.id } })).marketingAllowed).toBe(false);
    expect(await prisma.auditEvent.count({ where: { entityId: bia.id, action: "cliente.descadastro" } })).toBe(1);
  });
});
