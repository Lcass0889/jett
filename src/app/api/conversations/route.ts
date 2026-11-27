import { route, body } from "@/server/http";
import { createConversation, listConversations, newConversationInput } from "@/server/services/conversations";

export const GET = route(async ({ req, session }) => {
  const sp = new URL(req.url).searchParams;
  return listConversations(session, { tab: sp.get("tab") ?? "todos", q: sp.get("q") ?? undefined });
});

export const POST = route(async ({ req, session }) => createConversation(session, await body(req, newConversationInput)));
