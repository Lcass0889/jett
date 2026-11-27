import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { resetAdminPassword } from "@/server/admin/password-reset";

export const POST = publicRoute(async ({ req }) => {
  const b = await jsonBody(req);
  return resetAdminPassword(b.token, b.password, clientIp(req));
});
