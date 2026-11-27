import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { resetPassword } from "@/server/services/password-reset";

export const POST = publicRoute(async ({ req }) => {
  const b = await jsonBody(req);
  return resetPassword(b.token, b.password, clientIp(req));
});
