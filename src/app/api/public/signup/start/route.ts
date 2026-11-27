import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { startSignup } from "@/server/services/signup";

export const POST = publicRoute(async ({ req }) => startSignup(await jsonBody(req), clientIp(req)));
