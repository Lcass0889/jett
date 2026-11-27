import { route, body } from "@/server/http";
import { knowledgeInput, listKnowledge, saveKnowledge } from "@/server/services/admin";

export const GET = route(async ({ session }) => listKnowledge(session));
export const POST = route(async ({ req, session }) => saveKnowledge(session, null, await body(req, knowledgeInput)));
