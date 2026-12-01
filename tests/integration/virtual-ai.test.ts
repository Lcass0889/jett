/**
 * Teste "virtual" da IA de verdade: o Jett fala com um servidor que imita a API do Claude (POST /v1/messages)
 * pela rede, usando o SDK oficial, como faria com a Anthropic. O servidor confere o que a API de verdade confere
 * (cabeçalhos, modelo, parâmetros recusados por modelo, consultas e respostas casadas) e responde em roteiro.
 * Regras conferidas na referência da API (nov/2026):
 * - Haiku 5.5 não tem modelo reserva no servidor (`fallbacks` não vale); Sonnet/Opus 5.5 aceitam `fallbacks: "default"`
 *   com o beta `server-side-fallback-2026-07-01`.
 * - Opus/Sonnet 5.5: `thinking: disabled`, `budget_tokens`, `temperature` e `tool_choice` any/tool dão 400.
 * - Sem "prefill" (última mensagem do assistente) nos modelos atuais.
 * - Todo tool_use precisa de tool_result com o mesmo id, todos na MESMA mensagem seguinte do usuário.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { clearAiKeyCache, deletePanelAiKey, writePanelAiKey } from "@/server/ai/platform-config";
import { savePlatformAiKey } from "@/server/admin/services";
import { createConversation, postCustomerMessage } from "@/server/services/conversations";
import { respondToStaff } from "@/server/ai/orchestrator";
import { makeOrg, product, receive, type OrgFx } from "./helpers";

type Req = { headers: IncomingMessage["headers"]; body: Record<string, any>; url: string };
type Reply = { status?: number; body: Record<string, unknown>; headers?: Record<string, string> };

const seen: Req[] = [];
let script: ((r: Req) => Reply) | null = null;
let server: Server;
let n = 0;

const err = (status: number, type: string, message: string): Reply => ({ status, body: { type: "error", error: { type, message } } });
const msg = (model: string, content: unknown[], stop: string): Reply => ({
  body: { id: `msg_${++n}`, type: "message", role: "assistant", model, content, stop_reason: stop, stop_sequence: null, stop_details: null, usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
});
const KEY = (s: string) => `sk-ant-api03-${s.padEnd(40, "x")}AB12`;

const keyOf = (r: Req) => String(r.headers["x-api-key"] ?? String(r.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));

/** O que a API de verdade recusa com 400 (validação antes do roteiro). */
function validate(r: Req): Reply | null {
  const b = r.body;
  const beta = String(r.headers["anthropic-beta"] ?? "");
  // a chave vai em x-api-key ou, no SDK atual, em Authorization: Bearer
  if (!keyOf(r)) return err(401, "authentication_error", "x-api-key header is required");
  if (!r.headers["anthropic-version"]) return err(400, "invalid_request_error", "anthropic-version header is required");
  if (typeof b.model !== "string" || !["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"].includes(b.model)) return err(404, "not_found_error", `model: ${b.model}`);
  if (!Number.isInteger(b.max_tokens) || b.max_tokens < 1 || b.max_tokens > 128000) return err(400, "invalid_request_error", "max_tokens inválido");
  if (b.max_tokens > 21333 && !b.stream) return err(400, "invalid_request_error", "streaming is required for large max_tokens");
  if (b.temperature !== undefined || b.top_p !== undefined || b.top_k !== undefined) return err(400, "invalid_request_error", "sampling parameters are not supported for this model");
  if (b.thinking && (b.thinking.type === "disabled" || b.thinking.type === "enabled" || b.thinking.budget_tokens !== undefined)) return err(400, "invalid_request_error", "thinking type not supported for this model");
  if (b.output_config?.effort && !["low", "medium", "high", "xhigh", "max"].includes(b.output_config.effort)) return err(400, "invalid_request_error", "effort inválido");
  if (b.fallbacks !== undefined) {
    if (b.model === "claude-haiku-5-5") return err(400, "invalid_request_error", "fallbacks are not supported for this model");
    if (!beta.includes("server-side-fallback-2026-07-01")) return err(400, "invalid_request_error", "fallbacks requires the server-side-fallback-2026-07-01 beta");
    if (b.fallbacks !== "default" && !Array.isArray(b.fallbacks)) return err(400, "invalid_request_error", "fallbacks inválido");
  }
  if (b.tool_choice && ["any", "tool"].includes(b.tool_choice.type) && b.model !== "claude-haiku-5-5") return err(400, "invalid_request_error", 'tool_choice: type "tool" and "any" are not supported for this model.');
  if (b.tool_choice && !["auto", "any", "tool", "none"].includes(b.tool_choice.type)) return err(400, "invalid_request_error", "tool_choice inválido");
  for (const t of b.tools ?? []) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(t.name ?? "")) return err(400, "invalid_request_error", `tools: nome inválido ${t.name}`);
    if (t.input_schema?.type !== "object") return err(400, "invalid_request_error", `tools.${t.name}.input_schema.type must be "object"`);
  }
  if (b.system !== undefined && typeof b.system !== "string") {
    if (!Array.isArray(b.system) || b.system.some((x: any) => x.type !== "text" || typeof x.text !== "string" || !x.text)) return err(400, "invalid_request_error", "system inválido");
    if (b.system.some((x: any) => x.cache_control && x.cache_control.type !== "ephemeral")) return err(400, "invalid_request_error", "cache_control inválido");
  }
  const ms: any[] = b.messages;
  if (!Array.isArray(ms) || !ms.length) return err(400, "invalid_request_error", "messages: at least one message is required");
  if (ms[0].role !== "user") return err(400, "invalid_request_error", "first message must use the user role");
  if (ms[ms.length - 1].role === "assistant") return err(400, "invalid_request_error", "assistant message prefill is not supported for this model");
  const blocks = (m: any) => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content);
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (!["user", "assistant"].includes(m.role)) return err(400, "invalid_request_error", `role inválido ${m.role}`);
    const content = blocks(m);
    if (!Array.isArray(content) || !content.length) return err(400, "invalid_request_error", "content vazio");
    if (content.some((c: any) => c.type === "text" && !c.text?.trim())) return err(400, "invalid_request_error", "text content blocks must be non-empty");
    const uses = m.role === "assistant" ? content.filter((c: any) => c.type === "tool_use").map((c: any) => c.id) : [];
    if (uses.length) {
      const next = ms[i + 1];
      const res = next && next.role === "user" ? blocks(next).filter((c: any) => c.type === "tool_result").map((c: any) => c.tool_use_id) : [];
      if (uses.some((id: string) => !res.includes(id))) return err(400, "invalid_request_error", "tool_use ids were found without tool_result blocks immediately after");
    }
    const results = m.role === "user" ? content.filter((c: any) => c.type === "tool_result") : [];
    if (results.length) {
      const prev = ms[i - 1];
      const ids = prev?.role === "assistant" ? blocks(prev).filter((c: any) => c.type === "tool_use").map((c: any) => c.id) : [];
      if (results.some((c: any) => !ids.includes(c.tool_use_id))) return err(400, "invalid_request_error", "unexpected tool_use_id found in tool_result blocks");
      if (results.some((c: any) => typeof c.content !== "string" && !Array.isArray(c.content))) return err(400, "invalid_request_error", "tool_result content inválido");
    }
  }
  return null;
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body: Record<string, any> = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {}
      const r: Req = { headers: req.headers, body, url: req.url ?? "" };
      seen.push(r);
      const out = !req.url?.startsWith("/v1/messages") ? err(404, "not_found_error", "rota") : (validate(r) ?? script?.(r) ?? err(500, "api_error", "sem roteiro"));
      res.writeHead(out.status ?? 200, { "content-type": "application/json", "request-id": `req_${n}`, ...(out.headers ?? {}) });
      res.end(JSON.stringify(out.body));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  delete process.env.ANTHROPIC_BASE_URL;
  await deletePanelAiKey();
  clearAiKeyCache();
  await new Promise((ok) => server.close(ok));
});

afterEach(async () => {
  script = null;
  seen.length = 0;
  await deletePanelAiKey();
  clearAiKeyCache();
});

let fx: OrgFx;
beforeAll(async () => {
  fx = await makeOrg("IAVirtual");
  const p = await product(fx, "RUN-PRO-42", { name: "Tênis Run Pro – 42", baseName: "Tênis Run Pro", variant: "42", price: 29990 });
  await receive(fx, p.id, 5, 16000, 20);
  await prisma.knowledgeEntry.create({ data: { organizationId: fx.org.id, title: "Formas de pagamento", content: "Aceitamos Pix, cartão em até 6x e boleto.", active: true } });
});

/** Roteiro de um "modelo" que usa as ferramentas: pergunta de produto → consulta; com o resultado → responde com o preço. */
function shopModel(r: Req): Reply {
  const ms = r.body.messages;
  const last = ms[ms.length - 1];
  const lastBlocks = typeof last.content === "string" ? [{ type: "text", text: last.content }] : last.content;
  const result = lastBlocks.find((c: any) => c.type === "tool_result");
  if (result) {
    const data = JSON.parse(typeof result.content === "string" ? result.content : result.content[0].text);
    const p = data.product;
    return msg(r.body.model, [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: p ? `Temos sim! ${p.name} por R$ ${(p.priceCents / 100).toFixed(2).replace(".", ",")}, ${p.quantity} em estoque.` : "Não encontrei esse produto." }], "end_turn");
  }
  if (r.body.tool_choice?.type !== "none" && r.body.tools?.some((t: any) => t.name === "searchProducts"))
    return msg(r.body.model, [{ type: "thinking", thinking: "", signature: "sig" }, { type: "tool_use", id: `toolu_${n}`, name: "searchProducts", input: { query: "Tênis Run Pro", variants: ["42"] } }], "tool_use");
  return msg(r.body.model, [{ type: "text", text: "ok" }], "end_turn");
}

const lastAi = (id: string) => prisma.message.findFirstOrThrow({ where: { conversationId: id, authorType: "AI" }, orderBy: { createdAt: "desc" } });

describe("IA de verdade contra a imitação da API do Claude", () => {
  it("painel /admin: a chave só é salva depois que a API responde; cabeçalhos e parâmetros aceitos pela API", async () => {
    script = (r) => msg(r.body.model, [{ type: "text", text: "ok" }], "end_turn");
    expect(await savePlatformAiKey("equipe@jett.test", { apiKey: KEY("painel"), model: "claude-haiku-5-5" })).toMatch(/Chave salva e testada/);
    const r = seen[0];
    expect(keyOf(r)).toBe(KEY("painel"));
    expect(r.body.model).toBe("claude-haiku-5-5");
    expect(r.body.output_config).toEqual({ effort: "low" });
    expect(r.body.fallbacks).toBeUndefined(); // Haiku não tem modelo reserva
    // Sonnet: com o modelo reserva do servidor (beta + "default")
    seen.length = 0;
    expect(await savePlatformAiKey("equipe@jett.test", { apiKey: KEY("sonnet"), model: "claude-sonnet-5-5" })).toMatch(/Chave salva/);
    expect(seen[0].body.fallbacks).toBe("default");
    expect(String(seen[0].headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
  });

  it("chave recusada pela API (401) não é salva", async () => {
    script = () => err(401, "authentication_error", "invalid x-api-key");
    await expect(savePlatformAiKey("equipe@jett.test", { apiKey: KEY("ruim"), model: "claude-haiku-5-5" })).rejects.toThrow(/não aceitou essa chave/);
    expect(await prisma.platformSetting.count({ where: { key: "ai.apiKey" } })).toBe(0);
  });

  for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]) {
    it(`atendimento (${model}): a IA consulta o produto, recebe o preço real e responde ao cliente`, async () => {
      await writePanelAiKey("equipe@jett.test", KEY(model), model);
      clearAiKeyCache();
      script = shopModel;
      const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "oi, vcs tem aquele tenis run pro no 42?" });
      const ai = await lastAi(c.id);
      // a primeira resposta da conversa começa com a apresentação da loja
      expect(ai.content).toBe("Olá! Sou o assistente virtual da IAVirtual (teste). Temos sim! Tênis Run Pro – 42 por R$ 299,90, 5 em estoque.");
      // 2 chamadas: consulta e resposta; a segunda devolve o raciocínio e a consulta, e o resultado na mensagem seguinte
      expect(seen.length).toBe(2);
      const second = seen[1].body;
      expect(second.messages.at(-2).content.some((b: any) => b.type === "thinking")).toBe(true);
      expect(second.messages.at(-1).content[0].type).toBe("tool_result");
      expect(second.system[0].cache_control).toEqual({ type: "ephemeral" });
      expect(second.tools.map((t: any) => t.name).sort()).toEqual(["getOrderStatus", "requestHumanHandoff", "searchKnowledge", "searchProducts"]);
      // o resultado da consulta nunca leva custo
      expect(JSON.stringify(second.messages.at(-1))).not.toMatch(/16000|custo|cost/i);
    });
  }

  it("modelo que só pede consultas: na última rodada o Jett obriga a responder (tool_choice none) sem passar de 4 rodadas", async () => {
    await writePanelAiKey("equipe@jett.test", KEY("loop"), "claude-sonnet-5-5");
    clearAiKeyCache();
    script = (r) =>
      r.body.tool_choice?.type === "none"
        ? msg(r.body.model, [{ type: "text", text: "Não consegui confirmar agora; vou passar para a equipe." }], "end_turn")
        : msg(r.body.model, [{ type: "tool_use", id: `toolu_${n}`, name: "searchKnowledge", input: { query: "pagamento" } }], "tool_use");
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "como funciona o pagamento?" });
    expect((await lastAi(c.id)).content).toMatch(/passar para a equipe/);
    expect(seen.length).toBeLessThanOrEqual(5);
    expect(seen.at(-1)!.body.tool_choice).toEqual({ type: "none" });
  });

  it("recusa do modelo, sobrecarga (529) e chave revogada: o cliente recebe aviso e a conversa vai para a equipe", async () => {
    await writePanelAiKey("equipe@jett.test", KEY("falhas"), "claude-haiku-5-5");
    clearAiKeyCache();
    for (const fail of [
      (r: Req) => ({ ...msg(r.body.model, [], "refusal"), body: { ...msg(r.body.model, [], "refusal").body, stop_details: { type: "refusal", category: null, explanation: "x" } } }),
      () => err(529, "overloaded_error", "Overloaded"),
      () => err(401, "authentication_error", "revoked"),
    ]) {
      script = fail;
      seen.length = 0;
      const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "vocês entregam em Curitiba?" });
      expect((await lastAi(c.id)).content).toMatch(/Um atendente vai continuar/);
      expect((await prisma.conversation.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("WAITING_HUMAN");
    }
    // 529 é tentado de novo uma vez pelo SDK (maxRetries 1), 401 não
    script = () => err(529, "overloaded_error", "Overloaded");
    seen.length = 0;
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "e para Recife?" });
    await lastAi(c.id);
    expect(seen.length).toBe(2);
  });

  it("assistente da equipe: a resposta é redigida pela IA a partir dos números do Jett", async () => {
    await writePanelAiKey("equipe@jett.test", KEY("staff"), "claude-opus-5-5");
    clearAiKeyCache();
    script = (r) => {
      const user = r.body.messages[0].content as string;
      return msg(r.body.model, [{ type: "text", text: user.includes("RUN-PRO-42") ? "Reponha o RUN-PRO-42: o estoque está baixo." : "Sem dados." }], "end_turn");
    };
    await prisma.product.updateMany({ where: { organizationId: fx.org.id, sku: "RUN-PRO-42" }, data: { minQuantity: 10 } });
    const r = await respondToStaff(fx.gestor, "Quais produtos precisam de reposição?", {});
    expect(r.text).toBe("Reponha o RUN-PRO-42: o estoque está baixo.");
    expect(seen[0].body.fallbacks).toBe("default");
  });

  it("cliente seguindo a conversa: o histórico vai em ordem (cliente/assistente), sem mensagem final do assistente", async () => {
    await writePanelAiKey("equipe@jett.test", KEY("hist"), "claude-haiku-5-5");
    clearAiKeyCache();
    script = shopModel;
    const c = await createConversation(fx.oper, { channel: "CHAT_SITE", firstMessage: "tem o run pro 42?" });
    seen.length = 0;
    await postCustomerMessage(fx.org.id, c.id, "e no Pix tem desconto?");
    // pedido de desconto é regra fixa (não vai para o modelo); a pergunta seguinte vai com todo o histórico
    await postCustomerMessage(fx.org.id, c.id, "beleza, e o run pro 42 ainda tem?");
    const last = seen.at(-1)!.body.messages;
    expect(last[0].role).toBe("user");
    expect(last.at(-1).role).toBe("user");
  });
});
