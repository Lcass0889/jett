import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { createPublicPrivacyRequest } from "@/server/services/privacy";

export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => createPublicPrivacyRequest(params.slug, await jsonBody(req), clientIp(req)));
