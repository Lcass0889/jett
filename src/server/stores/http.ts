import { createHmac, timingSafeEqual } from "node:crypto";

/** Erro de comunicação com a plataforma da loja. `message` é mostrada à equipe (sem dados sensíveis). */
export class StoreApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    /** true quando a credencial deixou de valer (401/403): a conexão vai para "ERRO" e pede reconexão. */
    readonly authFailed = false,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = Number(process.env.STORE_HTTP_TIMEOUT_MS ?? 12_000);

/**
 * fetch com tempo-limite, JSON e erros amigáveis. Não registra corpo nem cabeçalhos (podem ter credenciais).
 * `platform` aparece nas mensagens de erro ("A Nuvemshop recusou...").
 */
export async function storeFetch<T = unknown>(
  platform: string,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown; form?: Record<string, string>; raw?: boolean } = {},
): Promise<{ data: T; headers: Headers; status: number }> {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": "Jett (integracao de loja)", ...(init.headers ?? {}) };
  let body: string | undefined;
  if (init.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(init.form).toString();
  } else if (init.body !== undefined) {
    headers["Content-Type"] ??= "application/json";
    body = typeof init.body === "string" ? init.body : JSON.stringify(init.body);
  }
  let res: Response;
  try {
    res = await fetch(url, { method: init.method ?? (body ? "POST" : "GET"), headers, body, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "follow" });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new StoreApiError(timeout ? `${platform} demorou demais para responder. Tentaremos de novo.` : `Não foi possível falar com ${platform}. Tentaremos de novo.`);
  }
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new StoreApiError(`${platform} recusou o acesso do Jett. Conecte a loja de novo.`, res.status, true);
    if (res.status === 404) throw new StoreApiError(`${platform} não encontrou o item pedido.`, 404);
    if (res.status === 429) throw new StoreApiError(`${platform} pediu para esperar (muitas chamadas). Tentaremos de novo.`, 429);
    throw new StoreApiError(`${platform} respondeu com erro ${res.status}.${res.status >= 500 ? " Tentaremos de novo." : ""}`, res.status);
  }
  if (init.raw) return { data: text as T, headers: res.headers, status: res.status };
  let data: T;
  try {
    data = (text ? JSON.parse(text) : null) as T;
  } catch {
    throw new StoreApiError(`${platform} devolveu uma resposta inesperada.`, res.status);
  }
  return { data, headers: res.headers, status: res.status };
}

/** "12.90" | 12.9 | "12,90" → 1290 centavos. Valores inválidos viram 0. */
export function toCents(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100);
  if (typeof v === "string") {
    const s = v.trim().replace(/\s/g, "");
    const norm = /,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    const n = Number(norm);
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  }
  return 0;
}

/** Centavos → "12.90" (formato decimal que as APIs esperam). */
export const fromCents = (c: number) => (c / 100).toFixed(2);

/** Compara dois textos em tempo constante (assinaturas de webhook). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const hmacHex = (secret: string, data: string) => createHmac("sha256", secret).update(data, "utf8").digest("hex");
export const hmacBase64 = (secret: string, data: string) => createHmac("sha256", secret).update(data, "utf8").digest("base64");

/** Lê um campo de texto de um objeto qualquer sem quebrar. */
export const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

/** Nomes multilíngues ({ pt: "...", es: "..." }) ou texto simples → texto. */
export function localized(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return str(o.pt) ?? str(o["pt-BR"]) ?? str(o.es) ?? str(o.en) ?? str(Object.values(o)[0]);
  }
  return null;
}

/** Remove HTML simples de descrições. */
export const stripHtml = (s: string | null | undefined) => (s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000);

/** Limpa o endereço digitado: sem protocolo, sem barra final, minúsculo. */
export const cleanStoreUrl = (v: string) => v.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
