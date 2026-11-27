import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { postPublicMessage } from "@/server/services/public-chat";

export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => {
  const b = await jsonBody(req);
  return postPublicMessage(params.slug, String(b.token ?? ""), b.content, clientIp(req));
});
