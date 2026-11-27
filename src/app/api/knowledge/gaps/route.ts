import { route } from "@/server/http";
import { listKnowledgeGaps } from "@/server/services/conversations";

/** Perguntas de clientes que a IA não soube responder (abertas). */
export const GET = route(async ({ session }) => listKnowledgeGaps(session));
