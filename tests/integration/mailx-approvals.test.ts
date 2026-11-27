import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createEmail, submitEmail, reviewEmail, sendEmail, updateEmail, saveCampaign, submitCampaign, reviewCampaign, sendCampaign, previewRecipients } from "@/server/services/mailx";
import { saveCustomer, setMarketingConsent } from "@/server/services/crm";
import { createOrder, confirmOrder } from "@/server/services/sales";
import { requestApproval, reviewApproval } from "@/server/services/approvals";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

let fx: OrgFx;
let mariana: { id: string };
let rafael: { id: string };
let carlos: { id: string };
let trail: { id: string };

beforeAll(async () => {
  fx = await makeOrg("MailX");
  mariana = await saveCustomer(fx.oper, null, { name: "Mariana F.", email: "mariana@example.com", marketingAllowed: true });
  rafael = await saveCustomer(fx.oper, null, { name: "Rafael S.", email: "rafael@example.com", marketingAllowed: false });
  carlos = await saveCustomer(fx.oper, null, { name: "Carlos L.", email: "carlos@example.com", marketingAllowed: true });
  trail = await product(fx, "TRAIL-X-40", { price: 34990 });
  await receive(fx, trail.id, 20, 15000, 120);
  const run = await product(fx, "RUN-1", { price: 1000 });
  await receive(fx, run.id, 10, 500, 10);
  for (const c of [mariana, rafael, carlos]) {
    const { order } = await createOrder(fx.oper, { customerId: c.id, channel: "LOJA_FISICA", items: [{ productId: run.id, quantity: 1 }] });
    await confirmOrder(fx.oper, order.id);
  }
});

describe("MailX", () => {
  it("T10 — rascunho persistido, aprovação e envio simulado idempotente", async () => {
    const e = await createEmail(fx.oper, { customerId: mariana.id, type: "ACOMPANHAMENTO" });
    await expect(sendEmail(fx.oper, e.id)).rejects.toThrow(/aprovado/);
    await submitEmail(fx.oper, e.id);
    await expect(reviewEmail(fx.oper, e.id, true)).rejects.toMatchObject({ status: 403 });
    await reviewEmail(fx.gestor, e.id, true);
    const r1 = await sendEmail(fx.oper, e.id);
    const r2 = await sendEmail(fx.oper, e.id);
    expect(r1.draft.state).toBe("ENVIADO");
    expect(r1.dispatch?.mode).toBe("SIMULATION");
    expect(r2.already).toBe(true);
    expect(await prisma.emailDispatch.count({ where: { emailDraftId: e.id } })).toBe(1);
    const ap = await prisma.approvalRequest.findFirst({ where: { entityType: "EmailDraft", entityId: e.id } });
    expect(ap?.state).toBe("EXECUTADA");
    expect(ap?.reviewedById).toBe(fx.gestor.userId);
  });

  it("T11 — editar rascunho aprovado exige nova aprovação antes do envio", async () => {
    const e = await createEmail(fx.oper, { customerId: mariana.id, type: "ACOMPANHAMENTO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    const edited = await updateEmail(fx.oper, e.id, { subject: "Novo assunto", body: "Novo conteúdo do e-mail." });
    expect(edited.state).toBe("RASCUNHO");
    expect(edited.version).toBe(2);
    await expect(sendEmail(fx.oper, e.id)).rejects.toThrow(/aprovado/);
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true, undefined, 2);
    const r = await sendEmail(fx.oper, e.id);
    expect(r.dispatch?.approvedVersion).toBe(2);
  });

  it("T12 — e-mail promocional para cliente sem permissão de marketing é bloqueado", async () => {
    const e = await createEmail(fx.oper, { customerId: rafael.id, type: "REATIVACAO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    await expect(sendEmail(fx.oper, e.id)).rejects.toThrow(/não autorizou comunicações de marketing/);
    expect(await prisma.emailDispatch.count({ where: { emailDraftId: e.id } })).toBe(0);
    // e-mail operacional não depende de consentimento de marketing
    const op = await createEmail(fx.oper, { customerId: rafael.id, type: "ACOMPANHAMENTO" });
    await submitEmail(fx.oper, op.id);
    await reviewEmail(fx.gestor, op.id, true);
    expect((await sendEmail(fx.oper, op.id)).draft.state).toBe("ENVIADO");
  });

  it("T35 — campanha agendada: consentimento revalidado no envio e envio idempotente", async () => {
    const seg = { type: "TODOS_COM_PERMISSAO" as const };
    const pv = await previewRecipients(fx.oper, seg);
    expect(pv.eligible.map((c) => c.name).sort()).toEqual(["Carlos L.", "Mariana F."]);
    expect(pv.blocked.map((b) => b.customer.name)).toEqual(["Rafael S."]);
    const c = await saveCampaign(fx.gestor, null, { name: "Trail X", relatedProductId: trail.id, segment: seg, subject: "{{cliente}}, novidade", body: "Olá {{cliente}}, conheça o Trail X." });
    await submitCampaign(fx.gestor, c.id);
    await reviewCampaign(fx.gestor, c.id, true);
    await setMarketingConsent(fx.oper, carlos.id, false); // consentimento revogado depois da aprovação
    const r1 = await sendCampaign(fx.gestor, c.id);
    const r2 = await sendCampaign(fx.gestor, c.id);
    expect(r1).toMatchObject({ sent: 1, blocked: 2 });
    expect(r2.already).toBe(true);
    const recips = await prisma.campaignRecipient.findMany({ where: { campaignId: c.id }, include: { customer: true } });
    expect(recips.find((r) => r.customer.name === "Carlos L.")?.dispatchState).toBe("BLOQUEADO");
    expect(recips.find((r) => r.customer.name === "Mariana F.")?.dispatchState).toBe("ENVIADO");
    const drafts = await prisma.emailDraft.findMany({ where: { campaignId: c.id }, select: { id: true } });
    expect(await prisma.emailDispatch.count({ where: { emailDraftId: { in: drafts.map((d) => d.id) } } })).toBe(1);
  });

  it("campanha editada após aprovação volta para rascunho e exige nova aprovação", async () => {
    const c = await saveCampaign(fx.gestor, null, { name: "Teste", segment: { type: "TODOS_COM_PERMISSAO" }, subject: "Assunto", body: "Conteúdo de teste da campanha." });
    await submitCampaign(fx.gestor, c.id);
    await reviewCampaign(fx.gestor, c.id, true);
    const u = await saveCampaign(fx.gestor, c.id, { name: "Teste", segment: { type: "TODOS_COM_PERMISSAO" }, subject: "Assunto 2", body: "Conteúdo de teste da campanha." });
    expect(u.state).toBe("RASCUNHO");
    await expect(sendCampaign(fx.gestor, c.id)).rejects.toThrow(/aprovada/);
  });
});

describe("Aprovações", () => {
  it("T33 — negar aprovação não executa; condições alteradas impedem execução; revisão dupla bloqueada", async () => {
    const svc = await product(fx, "SVC-AP", { price: 10000, tracks: false });
    const { order, approvalId } = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: svc.id, quantity: 1 }], discountPct: 10 });
    expect(approvalId).toBeTruthy();
    // rejeição
    await reviewApproval(fx.gestor, approvalId!, false, "Fora da política");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).discountCents).toBe(0);
    await expect(reviewApproval(fx.gestor, approvalId!, true)).rejects.toThrow(/já revisada/);
    // condições mudam antes da execução: pedido confirmado → desconto não aplicado
    const second = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: svc.id, quantity: 1 }], discountPct: 10 });
    await confirmOrder(fx.oper, second.order.id);
    const a2 = await reviewApproval(fx.gestor, second.approvalId!, true);
    expect(a2.state).toBe("FALHOU");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: second.order.id } })).discountCents).toBe(0);
    // caminho feliz: rascunho ainda válido
    const third = await createOrder(fx.oper, { channel: "LOJA_FISICA", items: [{ productId: svc.id, quantity: 1 }], discountPct: 10 });
    const a3 = await reviewApproval(fx.gestor, third.approvalId!, true);
    expect(a3.state).toBe("EXECUTADA");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: third.order.id } })).discountCents).toBe(1000);
    // operador não revisa
    const a4 = await requestApproval(fx.oper, { actionType: "DESCONTO_EXCECIONAL", payload: { orderId: third.order.id, pct: 12 }, reason: "teste" });
    await expect(reviewApproval(fx.oper, a4.id, true)).rejects.toMatchObject({ status: 403 });
    // aprovador sem limite suficiente
    const a5 = await requestApproval(fx.oper, { actionType: "DESCONTO_EXCECIONAL", payload: { orderId: third.order.id, pct: 25 }, reason: "teste" });
    expect((await reviewApproval(fx.gestor, a5.id, true)).state).toBe("FALHOU");
    const audits = await prisma.auditEvent.count({ where: { organizationId: fx.org.id, action: { in: ["aprovacao.rejeitar", "aprovacao.falhou", "aprovacao.executar"] } } });
    expect(audits).toBeGreaterThanOrEqual(4);
  });
});
