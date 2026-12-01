import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Cifra as credenciais das lojas (tokens, chaves de API) com AES-256-GCM.
 * Chave: STORE_CREDENTIALS_KEY (texto de 32+ caracteres; usamos o SHA-256 dele), opcional.
 * Sem ela, a chave deriva de SESSION_SECRET (que fica só na hospedagem, nunca no banco).
 * Para abrir, tenta as duas: pôr ou tirar a STORE_CREDENTIALS_KEY depois não tranca o que já foi salvo.
 * Formato guardado: "v1:<iv base64>:<tag base64>:<dados base64>".
 */
function keys(): Buffer[] {
  const out: Buffer[] = [];
  const k = process.env.STORE_CREDENTIALS_KEY;
  if (k && k.trim().length >= 32) out.push(createHash("sha256").update(k).digest());
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) out.push(createHash("sha256").update(`store:${s}`).digest());
  if (!out.length) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET ausente ou curto (mín. 32 caracteres).");
    out.push(createHash("sha256").update(`store:${s ?? "dev-local"}`).digest());
  }
  return out;
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keys()[0], iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function unseal(sealed: string): string {
  const [v, iv, tag, data] = sealed.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Credencial em formato desconhecido.");
  let last: unknown;
  for (const k of keys()) {
    try {
      const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
      d.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("Credencial não abre com os segredos atuais.");
}

export const sealJson = (o: unknown) => seal(JSON.stringify(o));
export const unsealJson = <T>(s: string) => JSON.parse(unseal(s)) as T;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
/** "•••• abcd" — mostra só o final para a equipe reconhecer a chave usada. */
export const hint = (v: string | undefined | null) => (v && v.length > 8 ? `•••• ${v.slice(-4)}` : v ? "••••" : null);
