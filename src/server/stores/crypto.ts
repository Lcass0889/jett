import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Cifra as credenciais das lojas (tokens, chaves de API) com AES-256-GCM.
 * Chave: STORE_CREDENTIALS_KEY (qualquer texto longo; usamos o SHA-256 dele). Obrigatória em produção.
 * Fora de produção, sem a variável, deriva de SESSION_SECRET para o ambiente local funcionar.
 * Formato guardado: "v1:<iv base64>:<tag base64>:<dados base64>".
 */
function key(): Buffer {
  const k = process.env.STORE_CREDENTIALS_KEY;
  if (k && k.length >= 32) return createHash("sha256").update(k).digest();
  if (process.env.NODE_ENV === "production") throw new Error("STORE_CREDENTIALS_KEY ausente ou curta demais (mín. 32 caracteres).");
  return createHash("sha256").update(`store:${process.env.SESSION_SECRET ?? "dev-local"}`).digest();
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function unseal(sealed: string): string {
  const [v, iv, tag, data] = sealed.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Credencial em formato desconhecido.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}

export const sealJson = (o: unknown) => seal(JSON.stringify(o));
export const unsealJson = <T>(s: string) => JSON.parse(unseal(s)) as T;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
/** "•••• abcd" — mostra só o final para a equipe reconhecer a chave usada. */
export const hint = (v: string | undefined | null) => (v && v.length > 8 ? `•••• ${v.slice(-4)}` : v ? "••••" : null);
