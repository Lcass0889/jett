import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { listConversations } from "@/server/services/conversations";
import { reviewApproval } from "@/server/services/approvals";
import { createAndConfirmOrder } from "@/server/services/sales";
import { getAgents, runAgentCommand } from "@/server/agents/config";
import { createLabConversation, postLabMessage, clearLab } from "@/server/agents/lab";
import { agentsPageData, setInterestState } from "@/server/agents/insights";
import { defaultAgentsSettings } from "@/lib/agents";
import { makeOrg, product, receive, qtyOf, type OrgFx } from "./helpers";

let fx: OrgFx;
let run42: { id: string };

beforeAll(async () => {
  fx = await makeOrg("Agentes");
  run42 = await product(fx, "RUN-PRO-42", { name: "Tênis Run Pro – 42", baseName: "Tênis Run Pro", variant: "42", price: 29990 });
  await receive(fx, run42.id, 12, 16000, 20);
});

// cada teste começa com os agentes no padrão
beforeEach(async () => {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: fx.org.id } });
  await prisma.organization.update({ where: { id: fx.org.id }, data: { settings: JSON.stringify({ ...JSON.parse(org.settings), agents: defaultAgentsSettings() }) } });
});

const lab = async () => (await createLabConversation(fx.oper)).id;
const say = (id: string, text: string, simulate: "AGORA" | "DENTRO" | "FORA" = "AGORA") => postLabMessage(fx.oper, id, text, simulate);
const lastAi = async (id: string) => {
  const m = await prisma.message.findFirstOrThrow({ where: { conversationId: id, authorType: "AI" }, orderBy: { createdAt: "desc" } });
  return { ...m, meta: JSON.parse(m.meta) };
};
const conv = (id: string) => prisma.conversation.findUniqueOrThrow({ where: { id } });
const pending = (type: string, entityId: string) => prisma.approvalRequest.findMany({ where: { organizationId: fx.org.id, actionType: type, state: "PENDENTE", entityId } });

describe("Agentes no sistema real", () => {
  it("roteia pelo assunto, Vendas assume a compra e registra o interesse (sem venda)", async () => {
    const id = await lab();
    await say(id, "Quanto custa o tênis Run Pro 42?");
    const a = await lastAi(id);
    expect(a.meta.agent).toBe("ATENDIMENTO");
    expect(a.content).toMatch(/^Olá! Sou o assistente virtual/);
    await say(id, "Quero comprar");
    const b = await lastAi(id);
    expect(b.meta.agent).toBe("VENDAS");
    expect(b.meta.transferredFrom).toBe("ATENDIMENTO");
    expect(b.meta.interest).toMatchObject({ state: "ABERTA", productId: run42.id });
    expect(b.content).toContain("R$");
    // Vendas segura a conversa numa dúvida no meio da compra
    await say(id, "Qual o prazo de entrega?");
    expect((await lastAi(id)).meta.agent).toBe("VENDAS");
    await setInterestState(fx.oper, b.id, "VENDIDA");
    const data = await agentsPageData(fx.gestor);
    expect(data.interests.find((x) => x.messageId === b.id)?.state).toBe("VENDIDA");
    expect(await qtyOf(run42.id)).toBe(12);
  });

  it("desconto dentro da regra informa a condição; acima vira aprovação e vai para a equipe", async () => {
    await runAgentCommand(fx.gestor, { type: "limits", agent: "VENDAS", discountPct: 10, discountCondition: "pagamento no Pix" });
    const id = await lab();
    await say(id, "Me dá 10% de desconto?");
    const a = await lastAi(id);
    expect(a.content).toContain("10% de desconto para pagamento no Pix");
    expect((await conv(id)).status).toBe("AI");
    expect(await pending("DESCONTO_EXCECIONAL", id)).toHaveLength(0);
    await say(id, "Me dá 40% de desconto?");
    expect((await lastAi(id)).content).toMatch(/não consigo ir além/);
    expect(await pending("DESCONTO_EXCECIONAL", id)).toHaveLength(1);
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
  });

  it("modo rascunho: resposta só sai depois de aprovada; a edição vira correção e pode virar exemplo", async () => {
    await runAgentCommand(fx.gestor, { type: "mode", agent: "ATENDIMENTO", mode: "RASCUNHO" });
    const id = await lab();
    await say(id, "Qual o prazo de entrega?");
    const a = await lastAi(id);
    expect(a.meta.draft).toBe("PENDENTE");
    expect((await conv(id)).firstResponseAt).toBeNull();
    const [ap] = await pending("RESPOSTA_RASCUNHO", id);
    expect(ap).toBeTruthy();
    // operador não aprova
    await expect(reviewApproval(fx.oper, ap.id, true)).rejects.toThrow();
    const r = await reviewApproval(fx.gestor, ap.id, true, "Entregamos em até 5 dias úteis em todo o Brasil.");
    expect(r.state).toBe("EXECUTADA");
    const b = await lastAi(id);
    expect(b.content).toBe("Entregamos em até 5 dias úteis em todo o Brasil.");
    expect(b.meta).toMatchObject({ draft: "APROVADA", review: { status: "EDITED" } });
    expect(b.meta.original).toBeTruthy();
    await runAgentCommand(fx.gestor, { type: "exampleFromCorrection", messageId: b.id });
    expect((await getAgents(fx.org.id)).config.ATENDIMENTO.examples[0]).toMatchObject({ question: "Qual o prazo de entrega?", origin: "CORRECAO" });
    // o exemplo é usado na próxima pergunta parecida (de volta ao automático)
    await runAgentCommand(fx.gestor, { type: "mode", agent: "ATENDIMENTO", mode: "AUTO" });
    const id2 = await lab();
    await say(id2, "qual é o prazo da entrega?");
    expect((await lastAi(id2)).content).toContain("Entregamos em até 5 dias úteis em todo o Brasil.");
  });

  it("rejeitar rascunho: cliente nunca vê e a conversa vai para uma pessoa", async () => {
    await runAgentCommand(fx.gestor, { type: "mode", agent: "ATENDIMENTO", mode: "RASCUNHO" });
    const id = await lab();
    await say(id, "Aceitam Pix?");
    const [ap] = await pending("RESPOSTA_RASCUNHO", id);
    await reviewApproval(fx.gestor, ap.id, false, "Não é isso");
    expect((await lastAi(id)).meta.draft).toBe("REJEITADA");
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
  });

  it("frase proibida força rascunho mesmo no automático", async () => {
    await runAgentCommand(fx.gestor, { type: "forbidden", agent: "VENDAS", list: ["sai por"] });
    const id = await lab();
    await say(id, "Quero comprar o tênis Run Pro 42");
    const a = await lastAi(id);
    expect(a.meta.agent).toBe("VENDAS");
    expect(a.meta.draft).toBe("PENDENTE");
    expect(a.meta.why.reason).toContain("frase proibida");
  });

  it("pausar todos, agente desligado e horário: decidem quem responde", async () => {
    await runAgentCommand(fx.gestor, { type: "pause", paused: true });
    let id = await lab();
    await say(id, "Oi");
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
    expect((await conv(id)).handoffReason).toContain("pausados");
    await runAgentCommand(fx.gestor, { type: "pause", paused: false });

    await runAgentCommand(fx.gestor, { type: "on", agent: "VENDAS", on: false });
    id = await lab();
    await say(id, "Quero comprar o tênis Run Pro 42");
    expect((await lastAi(id)).meta.agent).toBe("ATENDIMENTO");
    await runAgentCommand(fx.gestor, { type: "rule", key: "fallback", value: false });
    id = await lab();
    await say(id, "Quero comprar o tênis Run Pro 42");
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
    await runAgentCommand(fx.gestor, { type: "on", agent: "VENDAS", on: true });

    await runAgentCommand(fx.gestor, { type: "hours", enabled: true, days: [0, 1, 2, 3, 4, 5, 6], start: "09:00", end: "18:00" });
    await runAgentCommand(fx.gestor, { type: "outMode", agent: "ATENDIMENTO", mode: "HUMANO" });
    id = await lab();
    await say(id, "Aceitam Pix?", "FORA");
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
    id = await lab();
    await say(id, "Aceitam Pix?", "DENTRO");
    expect((await conv(id)).status).toBe("AI");
  });

  it("não entendeu: pede detalhes uma vez e depois passa para uma pessoa", async () => {
    const id = await lab();
    await say(id, "zorblax quimptrel flonk");
    expect((await lastAi(id)).meta.askedDetail).toBe(true);
    await say(id, "zorblax de novo flonk quimptrel");
    expect((await conv(id)).status).toBe("WAITING_HUMAN");
  });

  it("laboratório fica fora do Atendimento; só gestor configura; limpar apaga os testes", async () => {
    const id = await lab();
    await say(id, "Oi");
    const list = await listConversations(fx.oper, { tab: "todos" });
    expect(list.items.some((c) => c.id === id)).toBe(false);
    await expect(runAgentCommand(fx.oper, { type: "on", agent: "VENDAS", on: false })).rejects.toThrow(/gestores e administradores/);
    await expect(runAgentCommand(fx.gestor, { type: "handoffKeywords", list: ["procon"] })).rejects.toThrow();
    await runAgentCommand(fx.admin, { type: "handoffKeywords", list: ["procon", "Advogado"] });
    const r = await clearLab(fx.gestor);
    expect(r.removed).toBeGreaterThan(0);
    expect(await prisma.conversation.count({ where: { organizationId: fx.org.id, channel: "LABORATORIO" } })).toBe(0);
  });

  it("Fornecedores: venda que leva ao estoque mínimo gera um rascunho de reposição (uma vez)", async () => {
    const p = await product(fx, "GARRAFA-1L", { name: "Garrafa térmica 1L", min: 5, price: 8990 });
    await receive(fx, p.id, 7, 4000, 10);
    const sell = (qty: number) => createAndConfirmOrder(fx.oper, { items: [{ productId: p.id, quantity: qty, unitPriceCents: 8990 }], channel: "LOJA_FISICA", paymentMethod: "PIX" } as never, { confirm: true, receiveNow: false });
    await sell(2);
    let drafts = await pending("RASCUNHO_FORNECEDOR", p.id);
    expect(drafts).toHaveLength(1);
    expect(JSON.parse(drafts[0].payload).text).toContain("GARRAFA-1L");
    await sell(1);
    drafts = await pending("RASCUNHO_FORNECEDOR", p.id);
    expect(drafts).toHaveLength(1);
    const r = await reviewApproval(fx.gestor, drafts[0].id, true);
    expect(r.result).toMatch(/nada foi enviado/);
  });
});
