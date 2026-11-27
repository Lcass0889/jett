import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { verifySignup } from "@/server/services/signup";
import { createSession } from "@/server/auth/session";

/** Código certo: cria a loja e já entra no sistema. */
export const POST = publicRoute(async ({ req }) => {
  const b = await jsonBody(req);
  const r = await verifySignup(b.id, b.code, clientIp(req));
  await createSession(r.userId, r.orgId);
  return { ok: true };
});
