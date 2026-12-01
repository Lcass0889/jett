/**
 * Link de descadastro assinado (HMAC): identifica organização + cliente sem expor IDs adivinháveis e sem login.
 * Formato: <customerId>.<assinatura>. A assinatura depende de SESSION_SECRET.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { platformEnv } from "@/server/platform/env";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET ausente ou curto.");
    return "dev-only-insecure-secret-change-me-0000000000";
  }
  return s;
}

const sign = (orgId: string, customerId: string) => createHmac("sha256", secret()).update(`descadastro:${orgId}:${customerId}`).digest("base64url").slice(0, 32);

export function unsubscribeToken(orgId: string, customerId: string) {
  return `${customerId}.${sign(orgId, customerId)}`;
}

export function unsubscribeUrl(orgId: string, customerId: string) {
  const base = (platformEnv("APP_URL") || "http://localhost:3000").replace(/\/$/, "");
  return `${base}/descadastro/${unsubscribeToken(orgId, customerId)}`;
}

/** Confere o token contra a organização do cliente. Retorna o customerId válido ou null. */
export function verifyUnsubscribeToken(token: string, orgIdOf: (customerId: string) => string | null): string | null {
  const [customerId, sig] = token.split(".");
  if (!customerId || !sig || customerId.length > 40) return null;
  const orgId = orgIdOf(customerId);
  if (!orgId) return null;
  const expected = Buffer.from(sign(orgId, customerId));
  const got = Buffer.from(sig);
  return expected.length === got.length && timingSafeEqual(expected, got) ? customerId : null;
}
