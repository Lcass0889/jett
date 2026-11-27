/**
 * IA, e-mail e chat do site vistos pelo painel /admin.
 * IA e e-mail valem para todas as lojas (vêm do plano) e são configurados pela equipe do Jett no servidor
 * (variáveis de ambiente da hospedagem); a loja não vê nem altera. O chat do site é por loja, ligado aqui.
 * Chaves e senhas nunca saem do servidor: a tela só sabe se foram encontradas.
 */
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { getAIProvider, ProviderError } from "../ai/provider";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { orgSettingsSchema, parseSettings, publicChatSettingsSchema } from "../services/settings";

export type PlatformServices = {
  ai: { live: boolean; provider: string; model: string; keyFound: boolean };
  mail: { live: boolean; host: string | null; from: string | null };
};

export function platformServices(): PlatformServices {
  const openai = process.env.AI_PROVIDER === "openai-compatible";
  return {
    ai: {
      live: getAIProvider().mode === "provider",
      provider: openai ? "Compatível com OpenAI" : "Anthropic (Claude)",
      model: process.env.AI_MODEL || (openai ? "" : "claude-haiku-5-5"),
      keyFound: Boolean(process.env.AI_API_KEY),
    },
    mail: { live: mailMode() === "REAL", host: process.env.SMTP_HOST || null, from: process.env.MAIL_FROM || null },
  };
}

/** Pede uma resposta curtinha ao provedor. Falha vira erro com mensagem segura (sem detalhes da requisição). */
export async function testPlatformAi() {
  const p = getAIProvider();
  if (p.mode === "demo") throw badRequest("A IA está em modo de demonstração: falta AI_MODE=provider e a chave AI_API_KEY na hospedagem.");
  const t0 = Date.now();
  try {
    await p.compose({ audience: "STAFF", message: "Teste de conexão do painel. Responda apenas: ok.", plan: { intent: "TESTE", toolCalls: [] }, results: [], tone: "neutro" });
  } catch (e) {
    throw badRequest(e instanceof ProviderError ? `A IA não respondeu: ${e.message}` : "A IA não respondeu. Confira a chave e o modelo na hospedagem.");
  }
  return `A IA respondeu em ${((Date.now() - t0) / 1000).toFixed(1).replace(".", ",")} s.`;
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
