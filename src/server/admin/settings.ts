/**
 * Configurações da plataforma editáveis no painel /admin (sem mexer nas variáveis da hospedagem).
 * Cada valor vem do banco; se estiver vazio, usa a variável de ambiente correspondente.
 */
import { z } from "zod";
import { prisma } from "../db";
import { platformEnv } from "@/server/platform/env";
import { badRequest } from "../errors";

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
  pixKey: z.string().trim().max(600, "Esse texto é longo demais para uma chave Pix."),
  pixHolder: z.string().trim().max(120, "O nome do titular pode ter no máximo 120 caracteres."),
  contact: z.string().trim().max(160, "O contato pode ter no máximo 160 caracteres."),
});

/** Lê os campos TLV (2 dígitos de id + 2 de tamanho + valor) de um código Pix "copia e cola". */
function tlv(s: string): Map<string, string> | null {
  const out = new Map<string, string>();
  let i = 0;
  while (i < s.length) {
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(s.slice(i + 2, i + 4)) || i + 4 + len > s.length) return null;
    out.set(id, s.slice(i + 4, i + 4 + len));
    i += 4 + len;
  }
  return out;
}

/**
 * Aceita a chave Pix como o banco entrega: a própria chave (CPF, CNPJ, e-mail, telefone ou chave aleatória)
 * ou o código "Pix Copia e Cola" — desse código o painel tira a chave e o nome do titular.
 */
export function readPixKey(raw: string): { key: string; holder?: string } {
  const v = raw.trim();
  if (!v) return { key: "" };
  if (/^000201/.test(v) && /br\.gov\.bcb\.pix/i.test(v)) {
    const top = tlv(v);
    if (!top) throw badRequest("Não consegui ler esse código Pix Copia e Cola. Copie de novo no app do banco ou cole só a chave.");
    for (let id = 26; id <= 51; id++) {
      const acc = top.get(String(id));
      const sub = acc ? tlv(acc) : null;
      if (!sub || !/^br\.gov\.bcb\.pix$/i.test(sub.get("00") ?? "")) continue;
      const key = sub.get("01");
      if (!key) throw badRequest("Esse código Pix é de uma cobrança única e não tem a chave. Cole a sua chave Pix (no app do banco, em Pix › Minhas chaves).");
      return { key: key.trim(), holder: top.get("59")?.trim() || undefined };
    }
    throw badRequest("Não achei a chave dentro desse código Pix. Cole só a chave (no app do banco, em Pix › Minhas chaves).");
  }
  if (v.length > 77) throw badRequest("Isso não parece uma chave Pix (ela tem no máximo 77 caracteres). Cole a chave ou o código Pix Copia e Cola.");
  return { key: v };
}

export async function savePlatformSettings(by: string, raw: unknown) {
  const parsed = settingsInput.safeParse(raw);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? "Confira os campos.");
  const i = { ...parsed.data };
  const pix = readPixKey(i.pixKey);
  i.pixKey = pix.key;
  const fromCode = pix.key !== parsed.data.pixKey;
  if (pix.holder && !i.pixHolder) i.pixHolder = pix.holder.slice(0, 120);
  for (const [name, value] of Object.entries(i) as [SettingName, string][]) {
    const key = SETTING_KEYS[name].key;
    await prisma.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: by }, update: { value, updatedBy: by } });
  }
  return fromCode ? `Salvo. Do código Pix Copia e Cola tirei a chave ${pix.key}${pix.holder && !parsed.data.pixHolder ? ` e o titular ${i.pixHolder}` : ""}.` : "Configurações salvas.";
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
