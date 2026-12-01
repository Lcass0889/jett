import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { acceptInvite } from "@/server/services/invites";

export const POST = publicRoute(async ({ req }) => {
  const b = await jsonBody(req);
  return acceptInvite(b.token, b.password, clientIp(req));
});
