import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { requestVerificationCode } from "@/server/services/public-chat";

export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => {
  const b = await jsonBody(req);
  return requestVerificationCode(params.slug, String(b.token ?? ""), clientIp(req));
});
