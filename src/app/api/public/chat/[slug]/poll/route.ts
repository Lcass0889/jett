import { publicRoute, jsonBody } from "@/server/http";
import { getPublicConversation } from "@/server/services/public-chat";

// POST para o token não aparecer em URLs/logs de acesso
export const POST = publicRoute<{ slug: string }>(async ({ req, params }) => {
  const b = await jsonBody(req);
  return getPublicConversation(params.slug, String(b.token ?? ""));
});
