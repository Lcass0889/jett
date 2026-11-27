import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { requestAdminPasswordReset } from "@/server/admin/password-reset";

export const POST = publicRoute(async ({ req }) => requestAdminPasswordReset((await jsonBody(req)).email, clientIp(req)));
