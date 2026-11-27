import { z } from "zod";
import { route, body } from "@/server/http";
import { reviewAiMessage } from "@/server/services/conversations";

/** Equipe avalia uma resposta da IA: sem texto = adequada; com texto diferente = correção (como deveria ter sido). */
const schema = z.object({ suggested: z.string().max(2000).nullable().optional() });

export const POST = route<{ id: string; msgId: string }>(async ({ req, session, params }) => {
  const i = await body(req, schema);
  return reviewAiMessage(session, params.id, params.msgId, i.suggested ?? null);
});
