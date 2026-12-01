/**
 * Itens que existiam só na demonstração e passaram para o sistema real (Parte 1):
 * total líquido em Vendas, histórico das solicitações, busca e cadastro no Atendimento,
 * "Para hoje" com a loja virtual, perguntas novas do Assistente, números do menu e data de envio no MailX.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createOrder, confirmOrder, listOrders } from "@/server/services/sales";
import { createTicket, getCustomerProfile, listTickets, registerReturn, saveCustomer, setTicketStatus } from "@/server/services/crm";
import { agentAction, createConversation, getConversation, listConversations } from "@/server/services/conversations";
import { todayBoard } from "@/server/services/dashboard";
import { respondToStaff } from "@/server/ai/orchestrator";
import { navCounts } from "@/server/services/nav-counts";
import { createEmail, listEmails, reviewEmail, sendEmail, submitEmail } from "@/server/services/mailx";
import { makeOrg, product, receive, T, type OrgFx } from "./helpers";

let fx: OrgFx;
let shoe: { id: string };
let mariana: { id: string };
let orderA: { id: string; totalCents: number };
let orderB: { id: string; totalCents: number };

beforeAll(async () => {
  fx = await makeOrg("Paridade");
  shoe = await product(fx, "RUN-PRO-42", { price: 20000, min: 3 });
  await receive(fx, shoe.id, 20, 9000, 40);
  mariana = await saveCustomer(fx.oper, null, { name: "Mariana Paridade", email: "mariana.p@example.com", phone: "(11) 98765-4321", marketingAllowed: true });
  const a = (await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_FISICA", items: [{ productId: shoe.id, quantity: 2 }] })).order;
  await confirmOrder(fx.oper, a.id);
  const b = (await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_FISICA", items: [{ productId: shoe.id, quantity: 1 }] })).order;
  await confirmOrder(fx.oper, b.id);
  await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_FISICA", items: [{ productId: shoe.id, quantity: 5 }] }); // rascunho
  orderA = a;
  orderB = b;
});

describe("Vendas: valores líquidos de devolução", () => {
  it("lista soma as vendas confirmadas do filtro e o 'Recebido' compara com o total depois da devolução", async () => {
    const tk = await createTicket(fx.oper, { customerId: mariana.id, orderId: orderA.id, type: "TROCA", description: "Tamanho errado" });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: orderA.id } });
    await registerReturn(fx.gestor, { orderId: orderA.id, orderItemId: item.id, quantity: 1, condition: "VENDAVEL", restock: true, ticketId: tk.id });
    const r = await listOrders(fx.oper, {});
    expect(r.confirmedNetCents).toBe(orderA.totalCents + orderB.totalCents - 20000);
    const a = r.items.find((o) => o.id === orderA.id)!;
    expect(a.returnedCents).toBe(20000);
    expect(a.netCents).toBe(orderA.totalCents - 20000);
    // filtro por status de rascunho: nada confirmado entra na soma
    expect((await listOrders(fx.oper, { status: "DRAFT" })).confirmedNetCents).toBe(0);
  });

  it("solicitação de pós-venda guarda o histórico: abertura, devolução ligada a ela e mudança de status", async () => {
    const [tk] = (await listTickets(fx.oper, {})).filter((t) => t.orderId === orderA.id);
    await setTicketStatus(fx.gestor, tk.id, "ENCERRADA", "Trocado por outro tamanho");
    const again = (await listTickets(fx.oper, {})).find((t) => t.id === tk.id)!;
    const texts = again.history.map((h) => h.text);
    expect(texts[0]).toBe("Solicitação aberta");
    expect(texts.some((t) => t.startsWith("Devolução registrada: 1× RUN-PRO-42"))).toBe(true);
    expect(texts.some((t) => t.includes("Encerrada") && t.includes("Trocado por outro tamanho"))).toBe(true);
    const prof = await getCustomerProfile(fx.oper, mariana.id);
    expect(prof.tickets.find((t) => t.id === tk.id)!.history.length).toBe(again.history.length);
  });

  it("devolução não aceita solicitação de outro cliente", async () => {
    const other = await saveCustomer(fx.oper, null, { name: "Outra Pessoa", email: "outra.p@example.com" });
    const tk = await createTicket(fx.oper, { customerId: other.id, type: "SUPORTE", description: "Dúvida geral" });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: orderB.id } });
    await expect(registerReturn(fx.gestor, { orderId: orderB.id, orderItemId: item.id, quantity: 1, condition: "VENDAVEL", restock: true, ticketId: tk.id })).rejects.toThrow(/não encontrada/);
  });
});

describe("Atendimento", () => {
  it("busca encontra a conversa pelo texto de uma mensagem antiga", async () => {
    const c = await createConversation(fx.oper, { channel: "WHATSAPP", subject: "Dúvida", firstMessage: "Vocês entregam em Petrópolis?" });
    await prisma.message.create({ data: { conversationId: c.id, authorType: "CUSTOMER", content: "Outra coisa depois" } });
    const r = await listConversations(fx.oper, { q: "petrópolis" });
    expect(r.items.map((x) => x.id)).toContain(c.id);
    expect((await listConversations(fx.oper, { q: "xilofone-inexistente" })).items).toHaveLength(0);
  });

  it("visitante com o mesmo telefone de um cliente: aponta o cliente e não deixa cadastrar duplicado", async () => {
    const c = await prisma.conversation.create({ data: { organizationId: fx.org.id, channel: "CHAT_SITE", subject: "Chat", contactName: "Mari", contactPhone: "+55 11 98765-4321" } });
    const conv = await getConversation(fx.oper, c.id);
    expect(conv.matchingCustomer?.id).toBe(mariana.id);
    await expect(agentAction(fx.oper, c.id, "cadastrar")).rejects.toThrow(/e-mail ou telefone/);
    expect(await prisma.customer.count({ where: { organizationId: fx.org.id, name: "Mari" } })).toBe(0);
  });

  it("contexto do cliente não mostra pedidos em rascunho e marca quem foi cadastrado pelo chat", async () => {
    const c = await prisma.conversation.create({ data: { organizationId: fx.org.id, channel: "CHAT_SITE", subject: "Chat", customerId: mariana.id } });
    await prisma.message.create({ data: { conversationId: c.id, authorType: "SYSTEM", content: "Contato cadastrado automaticamente como cliente." } });
    const conv = await getConversation(fx.oper, c.id);
    expect(conv.orders.every((o) => o.status !== "DRAFT")).toBe(true);
    expect(conv.autoRegistered).toBe(true);
  });
});

describe("Painel 'Para hoje'", () => {
  it("avisa a falha da loja virtual primeiro e some quando a sincronização volta", async () => {
    const conn = await prisma.storeConnection.create({ data: { organizationId: fx.org.id, platform: "SIMULACAO", storeUrl: "https://loja.example", credentials: "{}", webhookSecret: "x", errorCount: 2, lastError: "Pedidos: a loja não respondeu", importedAt: new Date(), lastSyncAt: new Date() } });
    const b = await todayBoard(fx.gestor, T, 0);
    expect(b.items[0].title).toBe("Loja virtual com falha");
    expect(b.items[0].short).toContain("a loja não respondeu");
    // operador não mexe na integração: não vê o aviso
    expect((await todayBoard(fx.oper, T, 0)).items.some((i) => i.title.startsWith("Loja virtual"))).toBe(false);
    await prisma.storeConnection.update({ where: { id: conn.id }, data: { errorCount: 0, lastError: null, lastSyncAt: new Date(Date.now() - 40 * 3_600_000) } });
    expect((await todayBoard(fx.gestor, T, 0)).items[0].title).toBe("Loja virtual sem responder");
    await prisma.storeConnection.update({ where: { id: conn.id }, data: { lastSyncAt: new Date() } });
    expect((await todayBoard(fx.gestor, T, 0)).items.some((i) => i.title.startsWith("Loja virtual"))).toBe(false);
    await prisma.storeConnection.delete({ where: { id: conn.id } });
  });
});

describe("Assistente: perguntas que antes ficavam sem resposta", () => {
  it("desempenho comercial responde com números reais", async () => {
    const r = await respondToStaff(fx.gestor, "Como está o desempenho comercial?", {});
    expect(r.intent).toBe("DESEMPENHO");
    expect(r.text).toMatch(/Últimos 30 dias: 2 venda\(s\) confirmada\(s\)/);
    expect(r.text).not.toMatch(/modo demonstração/);
    expect(r.links.some((l) => l.href === "/?tab=relatorios")).toBe(true);
  });

  it("clientes inativos, aprovações pendentes e recuperação de custo", async () => {
    await prisma.customer.update({ where: { id: (await prisma.customer.findFirstOrThrow({ where: { organizationId: fx.org.id, name: "Outra Pessoa" } })).id }, data: { createdAt: new Date(Date.now() - 400 * 86_400_000) } });
    const inactive = await respondToStaff(fx.gestor, "Quais clientes estão inativos?", {});
    expect(inactive.intent).toBe("CLIENTES_INATIVOS");
    expect(inactive.text).toContain("Outra Pessoa");
    const appr = await respondToStaff(fx.gestor, "Tem aprovações pendentes?", {});
    expect(appr.intent).toBe("APROVACOES");
    expect(appr.text).toMatch(/aprovaç/i);
    // operador não aprova: a ferramenta recusa
    expect((await respondToStaff(fx.oper, "Tem aprovações pendentes?", {})).text).toMatch(/Não posso concluir/);
    const rec = await respondToStaff(fx.gestor, "Como está a recuperação de custo?", {});
    expect(rec.intent).toBe("RECUPERACAO");
    expect(rec.text).toContain("RUN-PRO-42");
  });

  it("campanha mostra o público com e sem permissão de marketing", async () => {
    const r = await respondToStaff(fx.gestor, "Sugira uma campanha para o RUN-PRO-42", {});
    expect(r.intent).toBe("CAMPANHA");
    expect(r.text).toMatch(/pode\(m\) receber/);
    expect(r.links.some((l) => l.href === `/mailx?tab=campanhas&novo=${shoe.id}`)).toBe(true);
  });

  it("rascunho de pós-venda fica ligado à última compra confirmada", async () => {
    await respondToStaff(fx.gestor, "Crie um e-mail de pós-venda para Mariana", { customerId: mariana.id });
    const d = await prisma.emailDraft.findFirstOrThrow({ where: { organizationId: fx.org.id, customerId: mariana.id, createdByAi: true }, orderBy: { createdAt: "desc" } });
    expect(d.orderId).toBe(orderB.id);
  });
});

describe("Menu e MailX", () => {
  it("números do menu respeitam o perfil", async () => {
    const g = await navCounts(fx.gestor);
    expect(g.subs["/crm"].suporte).toBeGreaterThanOrEqual(1);
    expect(g.subs["/configuracoes"]).toBeDefined();
    const o = await navCounts(fx.oper);
    expect(o.subs["/configuracoes"].aprovacoes).toBe(0);
    expect(o.badges["/configuracoes"]).toBe(0);
  });

  it("aba Enviados traz a data do envio", async () => {
    const e = await createEmail(fx.oper, { customerId: mariana.id, type: "ACOMPANHAMENTO" });
    await submitEmail(fx.oper, e.id);
    await reviewEmail(fx.gestor, e.id, true);
    await sendEmail(fx.oper, e.id);
    const r = await listEmails(fx.oper, { states: ["ENVIADO"] });
    const row = r.items.find((x) => x.id === e.id)!;
    expect(row.sentAt).toBeInstanceOf(Date);
  });
});
