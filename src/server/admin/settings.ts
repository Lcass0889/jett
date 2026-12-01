/**
 * Configurações da plataforma editáveis no painel /admin (sem mexer nas variáveis da hospedagem).
 * Cada valor vem do banco; se estiver vazio, usa a variável de ambiente correspondente.
 */
import { z } from "zod";
import { prisma } from "../db";
import { platformEnv } from "@/server/platform/env";

export const SETTING_KEYS = {
  pixKey: { key: "pix.key", env: "BILLING_PIX_KEY", label: "Chave Pix" },
  pixHolder: { key: "pix.holder", env: "BILLING_PIX_HOLDER", label: "Titular do Pix" },
  contact: { key: "billing.contact", env: "BILLING_CONTACT", label: "Contato de cobrança" },
} as const;
export type SettingName = keyof typeof SETTING_KEYS;

export async function getPlatformSettings(): Promise<Record<SettingName, string>> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: Object.values(SETTING_KEYS).map((k) => k.key) } } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const out = {} as Record<SettingName, string>;
  for (const [name, def] of Object.entries(SETTING_KEYS) as [SettingName, (typeof SETTING_KEYS)[SettingName]][]) {
    out[name] = (byKey.get(def.key) || process.env[def.env] || "").trim();
  }
  return out;
}

export const settingsInput = z.object({
  pixKey: z.string().trim().max(140),
  pixHolder: z.string().trim().max(120),
  contact: z.string().trim().max(160),
});

export async function savePlatformSettings(by: string, raw: unknown) {
  const i = settingsInput.parse(raw);
  for (const [name, value] of Object.entries(i) as [SettingName, string][]) {
    const key = SETTING_KEYS[name].key;
    await prisma.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } });
  }
}

/** Pix mostrado nas faturas da cobrança manual (null quando não configurado). */
export async function billingPix() {
  const s = await getPlatformSettings();
  if (!s.pixKey) return null;
  return { key: s.pixKey, holder: s.pixHolder || "Jett", contact: s.contact || null };
}

/** Quem recebe os avisos da plataforma (loja nova aguardando pagamento etc.). */
export async function platformNotifyEmails(): Promise<string[]> {
  const admins = await prisma.adminUser.findMany({ where: { active: true }, select: { email: true } });
  const env = (platformEnv("PLATFORM_ADMIN_EMAILS") ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return [...new Set([...admins.map((a) => a.email), ...env])];
}
