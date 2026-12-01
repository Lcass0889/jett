/**
 * Parte 4 da demonstração no sistema real: convite da equipe por link, senha nova por e-mail,
 * política de privacidade com versão, registro de consentimentos, pedido de privacidade que apaga e avisa,
 * "quero receber novidades" no chat, chat fechado com os contatos da loja e cadastro com segmento, CNPJ e fuso.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { setMailAdapterForTests, type MailAdapter, type MailMessage } from "@/server/mail/adapter";
import { resetRateLimits } from "@/server/rate-limit";
import { acceptInvite, cancelInvite, emailMemberReset, inviteInfo, inviteMember, listInvites, resendInvite } from "@/server/services/invites";
import { listConsents, publishPrivacyPolicy, savePrivacyPolicy } from "@/server/services/privacy-policy";
import { createPublicPrivacyRequest, updatePrivacyRequest } from "@/server/services/privacy";
import { closedChatInfo, privacyInfo, startPublicConversation } from "@/server/services/public-chat";
import { saveCustomer, setMarketingConsent } from "@/server/services/crm";
import { updateSettings } from "@/server/services/settings";
import { startSignup, verifySignup } from "@/server/services/signup";
import { makeOrg, type OrgFx } from "./helpers";

class Capture implements MailAdapter {
  readonly mode = "SIMULATION" as const;
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
    return { mode: "SIMULATION" as const, state: "SIMULADO" as const, detail: "" };
  }
}

let fx: OrgFx;
let mail: Capture;
const linkToken = (m: MailMessage) => m.body.match(/\/convite\/([A-Za-z0-9_-]+)/)?.[1] ?? "";

beforeAll(async () => {
  fx = await makeOrg("Equipe");
});
afterEach(() => {
  setMailAdapterForTests(null);
  resetRateLimits();
});

describe("Equipe por convite", () => {
  it("convite por e-mail: a pessoa cria a própria senha; reenviar troca o link; cancelado não vale", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    await expect(inviteMember(fx.gestor, { name: "Nina", email: "nina@example.com", role: "OPERADOR" })).rejects.toMatchObject({ status: 403 });
    const r = await inviteMember(fx.admin, { name: "Nina Souza", email: "nina@example.com", role: "OPERADOR" });
    expect(r.invited).toBe(true);
    const first = linkToken(mail.sent[0]);
    expect(first.length).toBeGreaterThan(20);
    expect(await inviteInfo(first)).toMatchObject({ name: "Nina Souza", role: "Operador/vendedor" });
    await resendInvite(fx.admin, r.inviteId!);
    const second = linkToken(mail.sent[1]);
    expect(await inviteInfo(first)).toBeNull();
    await expect(acceptInvite(second, "123", "9.9.9.9")).rejects.toThrow(/10 caracteres/);
    await acceptInvite(second, "SenhaForte2026!", "9.9.9.9");
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "nina@example.com" }, include: { memberships: true } });
    expect(u.mustChangePassword).toBe(false);
    expect(u.memberships[0]).toMatchObject({ organizationId: fx.org.id, role: "OPERADOR" });
    await expect(acceptInvite(second, "SenhaForte2026!", "9.9.9.9")).rejects.toThrow(/já foi usado/);
    expect(await prisma.notification.count({ where: { organizationId: fx.org.id, title: "Nina Souza entrou na equipe" } })).toBe(1);

    const r2 = await inviteMember(fx.admin, { name: "Caio", email: "caio.convite@example.com", role: "GESTOR" });
    expect((await listInvites(fx.admin)).map((i) => i.email)).toContain("caio.convite@example.com");
    await cancelInvite(fx.admin, r2.inviteId!);
    expect(await inviteInfo(linkToken(mail.sent.at(-1)!))).toBeNull();
  });

  it("senha nova da equipe por link no e-mail (o administrador não vê a senha)", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    const oper = await prisma.user.findUniqueOrThrow({ where: { id: fx.oper.userId! } });
    expect(await emailMemberReset(fx.admin, oper.id)).toMatch(/Link para criar senha nova/);
    expect(mail.sent[0].to).toBe(oper.email);
    expect(mail.sent[0].body).toContain("/redefinir-senha?token=");
    expect(mail.sent[0].body).toContain("administrador da loja pediu");
  });
});

describe("Privacidade", () => {
  it("política: publicar exige os dados; cada nova publicação sobe a versão; página pública mostra encarregado e prazo", async () => {
    await expect(publishPrivacyPolicy(fx.gestor)).rejects.toThrow(/Preencha/);
    await expect(savePrivacyPolicy(fx.gestor, { dpoEmail: "nao-e-email" })).rejects.toThrow(/inválido/);
    await savePrivacyPolicy(fx.gestor, { controllerName: "Loja Equipe Ltda.", dpoName: "Paula Dias", dpoEmail: "dpo@example.com", retentionMonths: 36 });
    expect(await publishPrivacyPolicy(fx.gestor)).toMatch(/versão 2/);
    expect(await publishPrivacyPolicy(fx.gestor)).toMatch(/versão 3/);
    const info = await privacyInfo(fx.org.slug);
    expect(info).toMatchObject({ controller: "Loja Equipe Ltda.", dpoName: "Paula Dias", retentionMonths: 36, version: 3 });
  });

  it("consentimentos: aceite do chat (com a versão), novidades marcadas no chat, mudança no cadastro", async () => {
    await updateSettings(fx.admin, { publicChat: { enabled: true, greeting: "" } });
    await startPublicConversation(fx.org.slug, { name: "Lia Nova", email: "lia.nova@example.com", consent: true, marketing: true, message: "Oi, vocês têm tênis 38?" }, "7.7.7.7");
    const lia = await prisma.customer.findFirstOrThrow({ where: { organizationId: fx.org.id, email: "lia.nova@example.com" } });
    expect(lia.marketingAllowed).toBe(true);
    const conv = await prisma.conversation.findFirstOrThrow({ where: { organizationId: fx.org.id, contactEmail: "lia.nova@example.com" } });
    expect(conv.consentVersion).toBe("privacidade-v3");
    await startPublicConversation(fx.org.slug, { name: "Rui Sem", email: "rui.sem@example.com", consent: true, message: "Qual o horário?" }, "7.7.7.8");
    expect((await prisma.customer.findFirstOrThrow({ where: { organizationId: fx.org.id, email: "rui.sem@example.com" } })).marketingAllowed).toBe(false);
    await setMarketingConsent(fx.oper, lia.id, false);
    const rows = await listConsents(fx.gestor);
    const kinds = rows.filter((r) => r.customerId === lia.id).map((r) => `${r.kind}/${r.source}/${r.policyVersion}`);
    expect(kinds).toEqual(expect.arrayContaining(["AVISO_PRIVACIDADE/CHAT_SITE/privacidade-v3", "MARKETING_SIM/CHAT_SITE/privacidade-v3", "MARKETING_NAO/CRM/privacidade-v3"]));
  });

  it("pedido de exclusão concluído apaga os dados do cliente e avisa o titular por e-mail; recusa também avisa", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    const joana = await saveCustomer(fx.admin, null, { name: "Joana Apagar", email: "joana.apagar@example.com", phone: "11 90000-0000", marketingAllowed: true });
    await createPublicPrivacyRequest(fx.org.slug, { name: "Joana Apagar", email: "joana.apagar@example.com", type: "EXCLUSAO" }, "6.6.6.6");
    const req = await prisma.privacyRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, email: "joana.apagar@example.com" } });
    await expect(updatePrivacyRequest(fx.admin, req.id, { customerId: joana.id, status: "CONCLUIDO", resolution: "Dados apagados." })).rejects.toThrow(/Confira a identidade/);
    await expect(updatePrivacyRequest(fx.gestor, req.id, { customerId: joana.id, identityChecked: true, status: "CONCLUIDO", resolution: "Dados apagados." })).rejects.toThrow(/administradores/);
    await updatePrivacyRequest(fx.admin, req.id, { customerId: joana.id, identityChecked: true, status: "CONCLUIDO", resolution: "Seus dados pessoais foram apagados." });
    const after = await prisma.customer.findUniqueOrThrow({ where: { id: joana.id } });
    expect(after.name).toMatch(/^Cliente anonimizado/);
    expect(after.email).toBeNull();
    const reply = mail.sent.find((m) => m.to === "joana.apagar@example.com")!;
    expect(reply.subject).toContain("pedido de privacidade");
    expect(reply.body).toContain("foi atendido");
    expect(reply.body).toContain("Seus dados pessoais foram apagados.");

    await createPublicPrivacyRequest(fx.org.slug, { name: "Teo", email: "teo.pedido@example.com", type: "ACESSO" }, "6.6.6.7");
    const r2 = await prisma.privacyRequest.findFirstOrThrow({ where: { organizationId: fx.org.id, email: "teo.pedido@example.com" } });
    await updatePrivacyRequest(fx.gestor, r2.id, { status: "RECUSADO", resolution: "Não encontramos cadastro com este e-mail." });
    expect(mail.sent.find((m) => m.to === "teo.pedido@example.com")?.body).toContain("não pôde ser atendido");
  });

  it("chat fechado: a página mostra os contatos da loja em vez de 'não encontrada'", async () => {
    await updateSettings(fx.admin, { publicChat: { enabled: false }, company: { email: "contato@loja.example", phone: "(11) 4000-0000" } as never });
    expect(await closedChatInfo(fx.org.slug)).toMatchObject({ email: "contato@loja.example", phone: "(11) 4000-0000" });
    expect(await closedChatInfo("loja-que-nao-existe")).toBeNull();
  });
});

describe("Cadastro pelo site", () => {
  it("guarda segmento, CNPJ (na fatura) e o fuso horário da loja", async () => {
    mail = new Capture();
    setMailAdapterForTests(mail);
    const email = `nova.${Date.now()}@example.com`;
    const r = await startSignup({ company: "Loja do Norte", name: "Ana Norte", email, password: "SenhaForte2026!", terms: true, segment: "Calçados", document: "12.345.678/0001-90", timezone: "America/Manaus" }, "8.8.8.8");
    await expect(startSignup({ company: "X Loja", name: "Ana", email: `x.${Date.now()}@example.com`, password: "SenhaForte2026!", terms: true, document: "123" }, "8.8.8.9")).rejects.toThrow(/CNPJ de 14/);
    const done = await verifySignup(r.id, r.devCode, "8.8.8.8");
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: done.orgId } });
    expect(org.timezone).toBe("America/Manaus");
    expect(JSON.parse(org.settings).company.segment).toBe("Calçados");
    expect((await prisma.subscription.findUniqueOrThrow({ where: { organizationId: org.id } })).billingDocument).toBe("12345678000190");
  });
});
