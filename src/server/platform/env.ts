import "server-only";
/**
 * Configuração da plataforma editável no painel /admin, no lugar das variáveis da hospedagem.
 * Cada item tem o mesmo nome da variável de ambiente que substitui: o valor salvo no painel vale primeiro;
 * vazio, vale a variável da Vercel (reserva). Senhas e chaves ficam cifradas no banco (AES-256-GCM)
 * e nunca voltam para a tela (só "•••• abcd").
 *
 * Leitura síncrona (`platformEnv`) para não mudar quem usa: o valor vem de um cache de 30 s, carregado por
 * `loadPlatformEnv()` na entrada de cada requisição (rotas, páginas, agendador, avisos das lojas).
 */
import { prisma } from "../db";
import { keyHint, sealSecret, unsealSecret } from "../ai/platform-config";

export type EnvDef = { label: string; secret?: boolean; hint?: string };

export const PLATFORM_ENV = {
  APP_URL: { label: "Endereço do site", hint: "Ex.: https://jett-lovat.vercel.app (usado nos links dos e-mails)" },
  MAIL_MODE: { label: "Envio de e-mail" },
  SMTP_HOST: { label: "Servidor SMTP" },
  SMTP_PORT: { label: "Porta" },
  SMTP_SECURE: { label: "Conexão segura (SSL)" },
  SMTP_USER: { label: "Usuário" },
  SMTP_PASS: { label: "Senha (ou senha de app)", secret: true },
  MAIL_FROM: { label: "Remetente" },
  AI_DAILY_LIMIT: { label: "Limite diário de respostas da IA por loja" },
  PLATFORM_ADMIN_EMAILS: { label: "E-mails extras para avisos da plataforma" },
  SHOPIFY_API_KEY: { label: "Shopify: Client ID" },
  SHOPIFY_API_SECRET: { label: "Shopify: Client secret", secret: true },
  NUVEMSHOP_APP_ID: { label: "Nuvemshop: ID do aplicativo" },
  NUVEMSHOP_CLIENT_SECRET: { label: "Nuvemshop: Client secret", secret: true },
  NUVEMSHOP_CHAT_SCRIPT_ID: { label: "Nuvemshop: ID do script do chat" },
  TRAY_CONSUMER_KEY: { label: "Tray: Consumer key" },
  TRAY_CONSUMER_SECRET: { label: "Tray: Consumer secret", secret: true },
  TRAY_WEBHOOK_TOKEN: { label: "Tray: token das notificações", secret: true },
  LOJA_INTEGRADA_APP_KEY: { label: "Loja Integrada: chave de aplicação", secret: true },
  CRON_PANEL_SECRET: { label: "Senha do agendador (gerada pelo painel)", secret: true },
} as const satisfies Record<string, EnvDef>;
export type PlatformEnvName = keyof typeof PLATFORM_ENV;
export const isPlatformEnvName = (n: string): n is PlatformEnvName => n in PLATFORM_ENV;

const dbKey = (n: PlatformEnvName) => `env.${n}`;
const TTL_MS = 30_000;
type Entry = { value: string; updatedAt: Date; updatedBy: string | null; unreadable: boolean };
let cache: { at: number; values: Map<PlatformEnvName, Entry> } | null = null;

/** Recarrega do banco se o cache tiver mais de 30 s (ou se `force`). Nunca derruba a requisição. */
export async function loadPlatformEnv(force = false) {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return;
  try {
    const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: "env." } } });
    const values = new Map<PlatformEnvName, Entry>();
    for (const r of rows) {
      const name = r.key.slice(4);
      if (!isPlatformEnvName(name) || !r.value) continue;
      const def: EnvDef = PLATFORM_ENV[name];
      const plain = def.secret ? unsealSecret(r.value) : r.value;
      values.set(name, { value: plain ?? "", updatedAt: r.updatedAt, updatedBy: r.updatedBy, unreadable: def.secret === true && plain === null });
    }
    cache = { at: Date.now(), values };
  } catch (e) {
    console.error("[plataforma] configuração do painel não carregada (usando as variáveis da hospedagem)", e);
  }
}

export function clearPlatformEnvCache() {
  cache = null;
}

/** Valor em uso: o do painel; sem ele, a variável da hospedagem. */
export function platformEnv(name: PlatformEnvName): string | undefined {
  const v = cache?.values.get(name)?.value?.trim();
  if (v) return v;
  const env = process.env[name]?.trim();
  return env || undefined;
}

/** De onde vem o valor em uso (para a tela). */
export function platformEnvSource(name: PlatformEnvName): "painel" | "servidor" | null {
  if (cache?.values.get(name)?.value?.trim()) return "painel";
  return process.env[name]?.trim() ? "servidor" : null;
}

/** O que a tela pode ver de cada item: valor (não secreto) ou só o final (secreto). */
export function platformEnvView(name: PlatformEnvName) {
  const def: EnvDef = PLATFORM_ENV[name];
  const e = cache?.values.get(name);
  const value = platformEnv(name);
  return {
    name,
    label: def.label,
    secret: !!def.secret,
    source: platformEnvSource(name),
    value: def.secret ? null : (value ?? ""),
    hint: def.secret && value ? keyHint(value) : null,
    unreadable: e?.unreadable ?? false,
    savedAt: e?.updatedAt.toISOString() ?? null,
    savedBy: e?.updatedBy ?? null,
  };
}
export type PlatformEnvView = ReturnType<typeof platformEnvView>;

/**
 * Salva itens: string = novo valor; "" num campo secreto = manter o atual; null = apagar (volta para a variável
 * da hospedagem, se houver). Recarrega o cache desta instância na hora.
 */
export async function savePlatformEnv(by: string, values: Partial<Record<PlatformEnvName, string | null>>) {
  for (const [name, raw] of Object.entries(values) as [PlatformEnvName, string | null | undefined][]) {
    if (raw === undefined) continue;
    const def: EnvDef = PLATFORM_ENV[name];
    const key = dbKey(name);
    if (raw === null) {
      await prisma.platformSetting.deleteMany({ where: { key } });
      continue;
    }
    const v = raw.trim();
    if (def.secret && !v) continue; // campo secreto em branco: mantém o que está salvo
    if (!v) {
      await prisma.platformSetting.deleteMany({ where: { key } });
      continue;
    }
    const stored = def.secret ? sealSecret(v) : v;
    await prisma.platformSetting.upsert({ where: { key }, create: { key, value: stored, updatedBy: by }, update: { value: stored, updatedBy: by } });
  }
  await loadPlatformEnv(true);
}
