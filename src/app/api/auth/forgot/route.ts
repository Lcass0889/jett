import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { requestPasswordReset } from "@/server/services/password-reset";

export const POST = publicRoute(async ({ req }) => requestPasswordReset((await jsonBody(req)).email, clientIp(req)));
