import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { setMailAdapterForTests, type MailAdapter, type MailMessage } from "@/server/mail/adapter";
import { resetRateLimits } from "@/server/rate-limit";
import { verifyPassword } from "@/server/auth/session-core";
import { addMember } from "@/server/services/accounts";
import {
  assertWritable,
  cancelSubscription,
  choosePlan,
  getSubscription,
  keepSubscription,
  markInvoicePaid,
  setPaymentInfo,
  simulatePayment,
  subscribe,
  syncSubscription,
} from "@/server/billing/service";
import { platformOverview, runPlatformCommand } from "@/server/billing/platform";
import { startSignup, verifySignup } from "@/server/services/signup";
import { requestPasswordReset, resetPassword } from "@/server/services/password-reset";
import { runAgentCommand } from "@/server/agents/config";
import { createLabConversation } from "@/server/agents/lab";
import { PLANS, priceOf } from "@/lib/plans";
import type { SessionInfo } from "@/server/auth/session";
import { makeOrg, type OrgFx } from "./helpers";

const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const ahead = (d: number) => new Date(Date.now() + d * DAY);

class Capture implements MailAdapter {
  readonly mode = "SIMULATION" as const;
  sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
    return { mode: "SIMULATION" as const, state: "SIMULADO" as const, detail: "" };
  }
}

const sub = (fx: OrgFx) => prisma.subscription.findUniqueOrThrow({ where: { organizationId: fx.org.id } });
const invoices = (fx: OrgFx) => prisma.invoice.findMany({ where: { organizationId: fx.org.id }, orderBy: { createdAt: "asc" } });
const setSub = async (fx: OrgFx, data: Record<string, unknown>) => prisma.subscription.update({ where: { organizationId: fx.org.id }, data });

afterEach(() => {
  setMailAdapterForTests(null);
  resetRateLimits();
  delete process.env.PLATFORM_ADMIN_EMAILS;
});

describe("Assinatura das lojas", () => {
  let fx: OrgFx;
  beforeAll(async () => {
    fx = await makeOrg("Cobranca", { paid: false });
  });

  it("conta nova não tem acesso grátis: aguarda o 1º pagamento com a fatura já emitida; só consulta até pagar", async () => {
    const s = await syncSubscription(fx.org.id);
    expect(s.status).toBe("PENDENTE");
    const [first] = await invoices(fx);
    expect(first).toMatchObject({ status: "ABERTA", amountCents: PLANS.PROFISSIONAL.monthlyCents });
    await expect(assertWritable(fx.org.id)).rejects.toMatchObject({ status: 402, code: "ASSINATURA_SUSPENSA" });
    // trocar de plano antes de pagar troca a fatura em aberto
    await expect(choosePlan(fx.gestor, "ESSENCIAL", "MENSAL")).rejects.toThrow(/administrador/);
    await choosePlan(fx.admin, "ESSENCIAL", "MENSAL");
    const open = (await invoices(fx)).filter((i) => i.status === "ABERTA");
    expect(open).toHaveLength(1);
    expect(open[0].amountCents).toBe(PLANS.ESSENCIAL.monthlyCents);
    await expect(subscribe(fx.admin)).rejects.toThrow(/falta só o pagamento/);
  });

  it("pagamento confirmado libera a conta e abre o período a partir do dia do pagamento", async () => {
    await setPaymentInfo(fx.admin, { method: "PIX", billingDocument: "12.345.678/0001-90" });
    const [open] = (await invoices(fx)).filter((i) => i.status === "ABERTA");
    await simulatePayment(fx.admin, open.id);
    const s = await sub(fx);
    expect(s.status).toBe("ATIVA");
    expect(Math.round((s.periodEnd!.getTime() - Date.now()) / DAY)).toBeGreaterThanOrEqual(28);
    await expect(assertWritable(fx.org.id)).resolves.toBeUndefined();
  });

  it("fatura vencida: atrasada com 7 dias de tolerância, depois suspensa; pagar reativa", async () => {
    const mail = new Capture();
    setMailAdapterForTests(mail);
    const s = await sub(fx);
    const inv = await prisma.invoice.create({ data: { organizationId: fx.org.id, number: `T-${Date.now()}`, description: "teste", amountCents: 100, method: "PIX", dueDate: ago(2) } });
    expect((await syncSubscription(fx.org.id)).status).toBe("ATRASADA");
    expect(mail.sent.some((m) => m.subject.includes("em atraso"))).toBe(true);
    await expect(assertWritable(fx.org.id)).resolves.toBeUndefined();
    await prisma.invoice.update({ where: { id: inv.id }, data: { dueDate: ago(8) } });
    expect((await syncSubscription(fx.org.id)).status).toBe("SUSPENSA");
    await markInvoicePaid(inv.id, "teste");
    const after = await sub(fx);
    expect(after.status).toBe("ATIVA");
    expect(after.periodEnd!.getTime()).toBe(s.periodEnd!.getTime());
  });

  it("subir de plano cobra a diferença na hora; descer vale na renovação; a renovação gera a fatura nova", async () => {
    await setSub(fx, { periodStart: ago(15), periodEnd: ahead(15), status: "ATIVA" });
    const before = (await invoices(fx)).length;
    expect((await choosePlan(fx.admin, "PROFISSIONAL", "MENSAL")).effect).toBe("AGORA");
    const diff = (await invoices(fx)).at(-1)!;
    expect(diff.kind).toBe("DIFERENCA");
    expect(diff.amountCents).toBeGreaterThan(7000);
    expect(diff.amountCents).toBeLessThan(8000); // ~metade de (299 − 149)
    expect((await invoices(fx)).length).toBe(before + 1);

    expect((await choosePlan(fx.admin, "ESSENCIAL", "ANUAL")).effect).toBe("RENOVACAO");
    let s = await sub(fx);
    expect(s).toMatchObject({ plan: "PROFISSIONAL", nextPlan: "ESSENCIAL", nextCycle: "ANUAL" });

    await prisma.invoice.updateMany({ where: { organizationId: fx.org.id }, data: { status: "PAGA" } });
    await setSub(fx, { periodStart: ago(31), periodEnd: ago(1) });
    s = await syncSubscription(fx.org.id);
    expect(s).toMatchObject({ status: "ATIVA", plan: "ESSENCIAL", cycle: "ANUAL", nextPlan: null });
    expect(s.periodEnd!.getTime()).toBeGreaterThan(Date.now() + 300 * DAY);
    const renewal = (await invoices(fx)).at(-1)!;
    expect(renewal.amountCents).toBe(priceOf("ESSENCIAL", "ANUAL"));
    expect(renewal.status).toBe("ABERTA");
  });

  it("cancelar vale no fim do período; manter desfaz; depois do fim a conta fica só consulta", async () => {
    await cancelSubscription(fx.admin, "Está caro para a loja");
    expect((await sub(fx)).cancelAtPeriodEnd).toBe(true);
    await keepSubscription(fx.admin);
    expect((await sub(fx)).cancelAtPeriodEnd).toBe(false);
    await cancelSubscription(fx.admin, null);
    await setSub(fx, { periodEnd: ago(1) });
    expect((await syncSubscription(fx.org.id)).status).toBe("CANCELADA");
    await expect(assertWritable(fx.org.id)).rejects.toMatchObject({ status: 402 });
  });
});

describe("Limites do plano", () => {
  it("Essencial: até 3 pessoas; sem agentes separados nem laboratório", async () => {
    const fx = await makeOrg("Limite");
    await getSubscription(fx.org.id);
    await setSub(fx, { plan: "ESSENCIAL" });
    await expect(addMember(fx.admin, { name: "Quarta Pessoa", email: `quarta-${fx.org.slug}@test.local`, role: "OPERADOR" })).rejects.toMatchObject({ code: "LIMITE_PLANO" });
    await expect(runAgentCommand(fx.gestor, { type: "mode", agent: "VENDAS", mode: "RASCUNHO" })).rejects.toMatchObject({ code: "LIMITE_PLANO" });
    await expect(runAgentCommand(fx.gestor, { type: "pause", paused: true })).resolves.toBeTruthy();
    await expect(createLabConversation(fx.oper)).rejects.toMatchObject({ code: "LIMITE_PLANO" });
    await setSub(fx, { plan: "PROFISSIONAL" });
    await expect(addMember(fx.admin, { name: "Quarta Pessoa", email: `quarta-${fx.org.slug}@test.local`, role: "OPERADOR" })).resolves.toBeTruthy();
    // descer para o Essencial com 4 pessoas é bloqueado
    await expect(choosePlan(fx.admin, "ESSENCIAL", "MENSAL")).rejects.toThrow(/desative/);
  });
});

describe("Cadastro pelo site", () => {
  it("código por e-mail cria loja real, administrador e teste do plano escolhido", async () => {
    const mail = new Capture();
    setMailAdapterForTests(mail);
    const email = `dona-${Date.now()}@loja.test`;
    const input = { company: "Loja Nova Teste", name: "Maria Dona", email, password: "senhaForte2026x", plan: "COMPLETO", cycle: "ANUAL", terms: true };
    await expect(startSignup({ ...input, password: "123" }, "1.1.1.1")).rejects.toThrow(/10 caracteres/);
    const r = await startSignup(input, "1.1.1.1");
    expect(mail.sent[0].to).toBe(email);
    expect(mail.sent[0].body).toContain(r.devCode!);
    await expect(verifySignup(r.id, "000000", "1.1.1.1")).rejects.toThrow(/Código incorreto/);
    const done = await verifySignup(r.id, r.devCode, "1.1.1.1");
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: done.orgId } });
    expect(org.slug).toMatch(/^loja-nova-teste/);
    expect(JSON.parse(org.settings).dataMode).toBe("REAL");
    const s = await prisma.subscription.findUniqueOrThrow({ where: { organizationId: org.id } });
    expect(s).toMatchObject({ status: "PENDENTE", plan: "COMPLETO", cycle: "ANUAL", billingEmail: email });
    const inv = await prisma.invoice.findFirstOrThrow({ where: { organizationId: org.id } });
    expect(inv).toMatchObject({ status: "ABERTA", amountCents: priceOf("COMPLETO", "ANUAL") });
    expect(mail.sent.some((m) => m.to === email && m.subject.includes("fatura"))).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await verifyPassword("senhaForte2026x", user.passwordHash)).toBe(true);
    expect(user.mustChangePassword).toBe(false);
    // o mesmo código não serve de novo; o mesmo e-mail não cria outra conta
    await expect(verifySignup(r.id, r.devCode, "1.1.1.1")).rejects.toThrow();
    await expect(startSignup(input, "1.1.1.2")).rejects.toThrow(/já tem conta/);
  });
});

describe("Esqueci minha senha", () => {
  it("link de uso único troca a senha e encerra as sessões; e-mail desconhecido não revela nada", async () => {
    const fx = await makeOrg("Senha");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: fx.admin.userId! } });
    await prisma.session.create({ data: { tokenHash: `x-${Date.now()}`, userId: user.id, organizationId: fx.org.id, expiresAt: ahead(1) } });
    const mail = new Capture();
    setMailAdapterForTests(mail);
    await expect(requestPasswordReset("ninguem@nada.test", "2.2.2.2")).resolves.toEqual({ ok: true });
    expect(mail.sent).toHaveLength(0);
    await requestPasswordReset(user.email, "2.2.2.2");
    const token = mail.sent[0].body.match(/token=([\w-]+)/)![1];
    await expect(resetPassword(token, "curta", "2.2.2.2")).rejects.toThrow(/10 caracteres/);
    await resetPassword(token, "novaSenhaBoa2026", "2.2.2.2");
    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(await verifyPassword("novaSenhaBoa2026", after.passwordHash)).toBe(true);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    await expect(resetPassword(token, "outraSenhaBoa2026", "2.2.2.2")).rejects.toThrow(/já foi usado/);
  });
});

describe("Painel da plataforma", () => {
  it("só a equipe do Jett entra; ativa loja do beta como paga e confirma Pix", async () => {
    const fx = await makeOrg("Beta");
    const me = await prisma.user.findUniqueOrThrow({ where: { id: fx.gestor.userId! } });
    const session = { ...fx.gestor, userEmail: me.email } as SessionInfo;
    await expect(platformOverview(session)).rejects.toThrow(/equipe do Jett/);
    process.env.PLATFORM_ADMIN_EMAILS = `outra@x.test, ${me.email.toUpperCase()}`;
    const r = await runPlatformCommand(session, { type: "activatePaid", orgId: fx.org.id, plan: "PROFISSIONAL", cycle: "MENSAL", note: "cliente do beta" });
    expect(r.message).toContain("ativa");
    const s = await sub(fx);
    expect(s.status).toBe("ATIVA");
    const [paid] = await invoices(fx);
    expect(paid).toMatchObject({ status: "PAGA", amountCents: PLANS.PROFISSIONAL.monthlyCents });
    expect(paid.confirmedBy).toContain(me.email);

    const open = await prisma.invoice.create({ data: { organizationId: fx.org.id, number: `T2-${Date.now()}`, description: "renovação", amountCents: 29900, method: "PIX", dueDate: ahead(3) } });
    await runPlatformCommand(session, { type: "confirmInvoice", invoiceId: open.id });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: open.id } })).status).toBe("PAGA");

    await runPlatformCommand(session, { type: "extendTrial", orgId: fx.org.id, days: 7 });
    expect((await sub(fx)).status).toBe("TESTE");
    await setSub(fx, { trialEndsAt: ago(1) });
    expect((await syncSubscription(fx.org.id)).status).toBe("SUSPENSA");
    const view = await platformOverview(session);
    expect(view.rows.some((x) => x.id === fx.org.id)).toBe(true);
  });
});
