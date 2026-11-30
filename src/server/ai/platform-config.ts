import "server-only";
/**
 * Chave e modelo da IA da plataforma, salvos pela equipe do Jett no painel /admin.
 * Vale para todas as lojas. A chave fica cifrada no banco (AES-256-GCM) e nunca volta para a tela:
 * o painel só vê o final dela ("•••• abcd").
 *
 * Ordem: chave salva no painel → variáveis da hospedagem (AI_MODE=provider + AI_API_KEY) → modo demonstração.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { prisma } from "../db";
import { DEFAULT_AI_MODEL, isAiModel } from "@/lib/ai-models";

export { AI_MODEL_OPTIONS, DEFAULT_AI_MODEL, isAiModel } from "@/lib/ai-models";

export const AI_KEY_SETTING = "ai.apiKey";
export const AI_MODEL_SETTING = "ai.model";

/**
 * Segredo que cifra a chave. Usa PLATFORM_SECRET_KEY ou STORE_CREDENTIALS_KEY quando existem;
 * senão deriva do SESSION_SECRET (sempre presente). Se o segredo mudar, a chave salva deixa de abrir
 * e o painel pede para salvá-la de novo.
 */
function cipherKey(): Buffer {
  const base = process.env.PLATFORM_SECRET_KEY || process.env.STORE_CREDENTIALS_KEY || process.env.SESSION_SECRET || "dev-local";
  return createHash("sha256").update(`platform-ai:${base}`).digest();
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function unsealSecret(sealed: string): string | null {
  try {
    const [v, iv, tag, data] = sealed.split(":");
    if (v !== "v1" || !iv || !tag || !data) return null;
    const d = createDecipheriv("aes-256-gcm", cipherKey(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export const keyHint = (k: string) => (k.length > 8 ? `•••• ${k.slice(-4)}` : "••••");

export type PanelAiKey = {
  /** chave aberta (só no servidor) */
  key: string | null;
  /** a chave existe no banco mas não abre (segredo do servidor mudou) */
  unreadable: boolean;
  model: string;
  hint: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

// Cache curto: cada resposta da IA consulta a chave; 30 s evita ir ao banco a toda mensagem.
// Quem salva/remove no painel limpa o cache da própria instância na hora.
let cache: { at: number; value: PanelAiKey } | null = null;
const TTL_MS = 30_000;

export function clearAiKeyCache() {
  cache = null;
}

export async function readPanelAiKey(): Promise<PanelAiKey> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: [AI_KEY_SETTING, AI_MODEL_SETTING] } } });
  const keyRow = rows.find((r) => r.key === AI_KEY_SETTING && r.value);
  const modelRow = rows.find((r) => r.key === AI_MODEL_SETTING && r.value);
  const key = keyRow ? unsealSecret(keyRow.value) : null;
  const model = modelRow && isAiModel(modelRow.value) ? modelRow.value : DEFAULT_AI_MODEL;
  const value: PanelAiKey = {
    key,
    unreadable: !!keyRow && !key,
    model,
    hint: key ? keyHint(key) : null,
    updatedAt: keyRow?.updatedAt ?? null,
    updatedBy: keyRow?.updatedBy ?? null,
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function writePanelAiKey(by: string, key: string, model: string) {
  const sealed = sealSecret(key);
  await prisma.$transaction([
    prisma.platformSetting.upsert({ where: { key: AI_KEY_SETTING }, create: { key: AI_KEY_SETTING, value: sealed, updatedBy: by }, update: { value: sealed, updatedBy: by } }),
    prisma.platformSetting.upsert({ where: { key: AI_MODEL_SETTING }, create: { key: AI_MODEL_SETTING, value: model, updatedBy: by }, update: { value: model, updatedBy: by } }),
  ]);
  clearAiKeyCache();
}

export async function writePanelAiModel(by: string, model: string) {
  await prisma.platformSetting.upsert({ where: { key: AI_MODEL_SETTING }, create: { key: AI_MODEL_SETTING, value: model, updatedBy: by }, update: { value: model, updatedBy: by } });
  clearAiKeyCache();
}

export async function deletePanelAiKey() {
  await prisma.platformSetting.deleteMany({ where: { key: { in: [AI_KEY_SETTING, AI_MODEL_SETTING] } } });
  clearAiKeyCache();
}
