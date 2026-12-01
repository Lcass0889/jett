/**
 * IA, e-mail e chat do site vistos pelo painel /admin.
 * IA e e-mail valem para todas as lojas (vêm do plano) e são configurados pela equipe do Jett: a chave da IA
 * é colada aqui no painel (fica cifrada no banco); o e-mail vem das variáveis da hospedagem. A loja não vê nem altera. O chat do site é por loja, ligado aqui.
 * Chaves e senhas nunca saem do servidor: a tela só sabe se foram encontradas.
 */
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { z } from "zod";
import { getAIProvider, ProviderError, providerForKey } from "../ai/provider";
import { AI_MODEL_OPTIONS, DEFAULT_AI_MODEL, deletePanelAiKey, isAiModel, readPanelAiKey, writePanelAiKey, writePanelAiModel } from "../ai/platform-config";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { orgSettingsSchema, parseSettings, publicChatSettingsSchema } from "../services/settings";
import { platformEnv } from "@/server/platform/env";

export type PlatformServices = {
  ai: {
    live: boolean;
    provider: string;
    model: string;
    keyFound: boolean;
    /** de onde vem a chave em uso: salva no painel, variável da hospedagem ou nenhuma */
    source: "painel" | "servidor" | null;
    /** final da chave salva no painel ("•••• abcd") — a chave em si nunca sai do servidor */
    keyHint: string | null;
    /** a chave salva no painel não abre mais (segredo do servidor mudou): salvar de novo */
    keyUnreadable: boolean;
    savedAt: string | null;
    savedBy: string | null;
    models: { value: string; label: string }[];
  };
  mail: { live: boolean; host: string | null; from: string | null };
};

export async function platformServices(): Promise<PlatformServices> {
  const openai = process.env.AI_PROVIDER === "openai-compatible";
  const panel = await readPanelAiKey().catch(() => null);
  const envKey = process.env.AI_MODE === "provider" && Boolean(process.env.AI_API_KEY);
  const fromPanel = Boolean(panel?.key);
  return {
    ai: {
      live: (await getAIProvider()).mode === "provider",
      provider: fromPanel || !openai ? "Anthropic (Claude)" : "Compatível com OpenAI",
      model: fromPanel ? panel!.model : process.env.AI_MODEL || (openai ? "" : DEFAULT_AI_MODEL),
      keyFound: fromPanel || envKey,
      source: fromPanel ? "painel" : envKey ? "servidor" : null,
      keyHint: panel?.hint ?? null,
      keyUnreadable: panel?.unreadable ?? false,
      savedAt: panel?.updatedAt?.toISOString() ?? null,
      savedBy: panel?.updatedBy ?? null,
      models: AI_MODEL_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    },
    mail: { live: mailMode() === "REAL", host: platformEnv("SMTP_HOST") || null, from: platformEnv("MAIL_FROM") || null },
  };
}

const PING = { audience: "STAFF" as const, message: "Teste de conexão do painel. Responda apenas: ok.", plan: { intent: "TESTE", toolCalls: [] }, results: [], tone: "neutro" };
const secs = (t0: number) => ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",");

/** Pede uma resposta curtinha ao provedor. Falha vira erro com mensagem segura (sem detalhes da requisição). */
export async function testPlatformAi() {
  const p = await getAIProvider();
  if (p.mode === "demo") throw badRequest("A IA está em modo de demonstração: cole a chave da API da Anthropic aqui no painel e salve.");
  const t0 = Date.now();
  try {
    await p.compose(PING);
  } catch (e) {
    throw badRequest(e instanceof ProviderError ? `A IA não respondeu: ${e.message}` : "A IA não respondeu. Confira a chave e o modelo.");
  }
  return `A IA respondeu em ${secs(t0)} s.`;
}

export const aiKeyInput = z.object({
  apiKey: z.string().trim().max(400).optional().default(""),
  model: z.string().trim().refine(isAiModel, "Escolha um dos modelos da lista."),
});

/**
 * Salva a chave da IA (vale para todas as lojas). Antes de salvar, testa a chave com uma pergunta curtinha:
 * chave recusada não entra no ar. Sem chave nova, só troca o modelo da chave já salva.
 */
export async function savePlatformAiKey(by: string, raw: unknown) {
  const i = aiKeyInput.parse(raw);
  if (!i.apiKey) {
    const cur = await readPanelAiKey();
    if (!cur.key) throw badRequest("Cole a chave da API da Anthropic.");
    const t0 = Date.now();
    try {
      await providerForKey(cur.key, i.model).compose(PING);
    } catch {
      throw badRequest("Esse modelo não respondeu com a chave salva. Nada foi alterado.");
    }
    await writePanelAiModel(by, i.model);
    return `Modelo trocado. A IA respondeu em ${secs(t0)} s.`;
  }
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(i.apiKey)) throw badRequest("Isso não parece uma chave da Anthropic. Ela começa com sk-ant- e fica em console.anthropic.com → API Keys.");
  const t0 = Date.now();
  try {
    await providerForKey(i.apiKey, i.model).compose(PING);
  } catch {
    throw badRequest("A Anthropic não aceitou essa chave (ou está sem crédito). Confira em console.anthropic.com. Nada foi salvo.");
  }
  await writePanelAiKey(by, i.apiKey, i.model);
  return `Chave salva e testada: a IA respondeu em ${secs(t0)} s. Já vale para o atendimento de todas as lojas.`;
}

/** Remove a chave salva no painel. A IA volta para a variável da hospedagem, se houver, ou para o modo demonstração. */
export async function removePlatformAiKey() {
  await deletePanelAiKey();
  const p = await getAIProvider();
  return p.mode === "demo" ? "Chave removida. A IA voltou para o modo demonstração (respostas prontas)." : "Chave do painel removida. A IA segue com a chave da hospedagem.";
}

/** Envia um e-mail de teste para quem está no painel. */
export async function testPlatformMail(to: string) {
  let adapter;
  try {
    adapter = getMailAdapter();
  } catch {
    throw badRequest("O envio de e-mail está configurado pela metade: confira SMTP_HOST, MAIL_FROM e APP_URL na hospedagem.");
  }
  const r = await adapter.send({ to, subject: "Teste de envio do Jett", body: "Este é um e-mail de teste enviado pelo painel de administração do Jett.\n\nSe chegou, o envio de e-mails está funcionando para todas as lojas." });
  if (r.mode === "SIMULATION") throw badRequest("O envio está em simulação (MAIL_MODE): nenhum e-mail saiu.");
  if (r.state !== "ENVIADO") throw badRequest("O e-mail não saiu. Confira o usuário e a senha do SMTP na hospedagem.");
  return `E-mail de teste enviado para ${to}. Confira a caixa de entrada (e o spam).`;
}

export const chatPatchSchema = publicChatSettingsSchema.partial();

/** Liga/desliga o chat do site de uma loja, troca a mensagem de boas-vindas ou o cadastro automático. */
export async function adminSetChat(adminEmail: string, orgId: string, raw: unknown) {
  const patch = chatPatchSchema.parse(raw);
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { id: true, settings: true } });
  if (!org) throw notFound("Loja");
  const current = parseSettings(org.settings);
  const next = orgSettingsSchema.parse({ ...current, publicChat: { ...current.publicChat, ...patch } });
  await prisma.organization.update({ where: { id: orgId }, data: { settings: JSON.stringify(next) } });
  await audit(prisma, { orgId, userId: null, actorType: "SYSTEM" }, "plataforma.chat", "Organization", orgId, { campos: Object.keys(patch), plataforma: adminEmail });
  if (patch.enabled !== undefined) return patch.enabled ? "Chat do site ligado." : "Chat do site desligado.";
  return "Chat do site atualizado.";
}

export function chatOf(settings: string | null | undefined) {
  return parseSettings(settings).publicChat;
}
