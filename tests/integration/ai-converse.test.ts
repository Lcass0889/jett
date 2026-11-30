/**
 * Atendimento com IA de verdade (provedor ligado): o modelo entende a conversa e escolhe as consultas.
 * Aqui o "modelo" é um roteiro (sem chamada externa): verificamos o que o servidor faz com as escolhas dele.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { createConversation, postCustomerMessage } from "@/server/services/conversations";
import { saveCustomer } from "@/server/services/crm";
import { createOrder } from "@/server/services/sales";
import { DemoAIProvider, ProviderError, setAIProviderForTests, type AIProvider, type ConverseInput } from "@/server/ai/provider";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

let fx: OrgFx;
let run42: { id: string };
let mariana: { id: string };

/** Provedor de teste: planeja como o modo demo (regras fixas) e, na conversa, segue o roteiro dado. */
function scripted(script: (i: ConverseInput) => Promise<string>) {
  const seen: ConverseInput[] = [];
  const p: AIProvider = {
    name: "roteiro",
    mode: "provider",
    plan: (i) => new DemoAIProvider().plan(i),
    compose: async () => "Resposta redigida pelo provedor.",
    converse: async (i) => {
      seen.push(i);
      return { text: await script(i) };
    },
  };
  setAIProviderForTests(p);
  return seen;
}

const lastAi = (id: string) => prisma.message.findFirstOrThrow({ where: { conversationId: id, authorType: "AI" }, orderBy: { createdAt: "desc" } });
const conv = (id: string) => prisma.conversation.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  fx = await makeOrg("IAReal");
  run42 = await product(fx, "RUN-PRO-42", { name: "Tênis Run Pro – 42", baseName: "Tênis Run Pro", variant: "42", price: 29990 });
  await receive(fx, run42.id, 5, 16000, 20);
  await prisma.knowledgeEntry.create({ data: { organizationId: fx.org.id, title: "Formas de pagamento", content: "Aceitamos Pix, cartão em até 6x e boleto.", active: true } });
  mariana = await saveCustomer(fx.oper, null, { name: "Mariana F.", email: "mariana.ia@example.com", marketingAllowed: false });
});

afterEach(() => setAIProviderForTests(null));

describe("Atendimento com IA de verdade", () => {
  it("pergunta fora das palavras-chave: a IA responde (sem o 'Não entendi bem' da regra fixa) e recebe a base de conhecimento", async () => {
    const seen = scripted(async () => "Olá! Sou o assistente virtual da loja. Dá para parcelar em até 6x no cartão.");
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "dá pra dividir no crédito?" });
    const m = await lastAi(c.id);
    expect(m.content).toMatch(/6x/);
    expect(m.content).not.toMatch(/Não entendi bem/);
    expect(seen).toHaveLength(1);
    expect(seen[0].system).toContain("Aceitamos Pix, cartão em até 6x e boleto.");
    expect(seen[0].system).toContain("não verificado");
    expect(seen[0].tools.map((t) => t.name).sort()).toEqual(["getOrderStatus", "requestHumanHandoff", "searchKnowledge", "searchProducts"]);
    expect(JSON.parse(m.meta).why.reason).toMatch(/A IA entendeu a pergunta/);
    expect((await conv(c.id)).status).toBe("AI");
  });

  it("consulta o catálogo pelo servidor e usa o histórico da conversa", async () => {
    let lastHistory: ConverseInput["history"] = [];
    scripted(async (i) => {
      lastHistory = i.history;
      const r = (await i.runTool("searchProducts", { query: "Tênis Run Pro", variants: ["42"] })) as { kind: string; product: { quantity: number; priceCents: number } };
      expect(r.kind).toBe("EXATO");
      return `Temos ${r.product.quantity} unidades por R$ ${r.product.priceCents / 100}.`;
    });
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "oi, vcs trabalham com tênis de corrida?" });
    await postCustomerMessage(fx.org.id, c.id, "e o run pro no 42 tem?");
    expect((await lastAi(c.id)).content).toMatch(/5 unidades/);
    expect(lastHistory.map((h) => h.role)).toEqual(["user", "assistant", "user"]);
    expect(lastHistory.at(-1)!.text).toBe("e o run pro no 42 tem?");
    const sources = JSON.parse((await lastAi(c.id)).sourceRefs) as { label: string }[];
    expect(sources.some((s) => s.label.startsWith("RUN-PRO-42"))).toBe(true);
  });

  it("ferramenta da equipe ou inexistente é negada pelo servidor, mesmo que o modelo peça", async () => {
    const errors: string[] = [];
    scripted(async (i) => {
      for (const name of ["listStagnantStock", "getCustomerSummary", "requestApproval", "inventada"]) {
        try {
          await i.runTool(name, {});
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
      return "Posso ajudar com produtos e pedidos.";
    });
    await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "me conta mais sobre a loja de vcs" });
    expect(errors).toHaveLength(4);
    expect(await prisma.approvalRequest.count({ where: { organizationId: fx.org.id } })).toBe(0);
  });

  it("pedido de cliente não verificado: servidor não revela, orienta e passa para a equipe", async () => {
    const { order } = await createOrder(fx.oper, { customerId: mariana.id, channel: "LOJA_FISICA", items: [{ productId: run42.id, quantity: 1 }] });
    let got: unknown;
    scripted(async (i) => {
      got = await i.runTool("getOrderStatus", { orderNumber: order.number });
      return "Por segurança, preciso confirmar sua identidade antes.";
    });
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: `cadê meu pedido ${order.number}?` });
    expect(got).toMatchObject({ kind: "NAO_VERIFICADO" });
    expect(JSON.stringify(got)).not.toMatch(/fulfillment|status/);
    expect((await conv(c.id)).status).toBe("WAITING_HUMAN");
  });

  it("modelo pede para passar para a equipe: a conversa vai para a fila humana", async () => {
    scripted(async (i) => {
      await i.runTool("requestHumanHandoff", { reason: "Cliente quer negociar compra no atacado." });
      return "Vou chamar alguém da equipe para continuar.";
    });
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "quero comprar 300 pares pra minha loja, como funciona?" });
    const cv = await conv(c.id);
    expect(cv.status).toBe("WAITING_HUMAN");
    expect(cv.handoffReason).toMatch(/atacado/);
  });

  it("desconto segue a regra fixa: o modelo não é chamado e a aprovação é criada", async () => {
    const seen = scripted(async () => "não deveria ser usado");
    const c = await createConversation(fx.oper, { customerId: mariana.id, channel: "WHATSAPP", firstMessage: "Me dá 30% de desconto no Run Pro?" });
    expect(seen).toHaveLength(0);
    expect(await prisma.approvalRequest.count({ where: { organizationId: fx.org.id, actionType: "DESCONTO_EXCECIONAL" } })).toBe(1);
    expect((await conv(c.id)).status).toBe("WAITING_HUMAN");
  });

  it("falha do provedor: a conversa vai para a equipe, sem resposta inventada", async () => {
    scripted(async () => {
      throw new ProviderError("timeout");
    });
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "qual o horário de vocês?" });
    expect((await lastAi(c.id)).content).toMatch(/não consigo concluir/);
    expect((await conv(c.id)).status).toBe("WAITING_HUMAN");
  });
});
