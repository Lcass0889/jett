import { publicRoute, jsonBody } from "@/server/http";
import { clientIp } from "@/server/rate-limit";
import { startPublicConversation } from "@/server/services/public-chat";

export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => startPublicConversation(params.slug, await jsonBody(req), clientIp(req)));
