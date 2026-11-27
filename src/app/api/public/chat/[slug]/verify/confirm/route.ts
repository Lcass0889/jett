import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { confirmVerificationCode } from "@/server/services/public-chat";

export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => {
  const b = await jsonBody(req);
  return confirmVerificationCode(params.slug, String(b.token ?? ""), b.code, clientIp(req));
});
