import { z } from "zod";
import { route, body } from "@/server/http";
import { getLabConversation, postLabMessage } from "@/server/agents/lab";

export const GET = route<{ id: string }>(async ({ session, params }) => getLabConversation(session, params.id));

/** Mensagem "do cliente" no laboratório; o horário pode ser simulado (dentro/fora) só aqui. */
export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, z.object({ content: z.string().trim().min(1, "Mensagem vazia").max(1000), simulate: z.enum(["AGORA", "DENTRO", "FORA"]).default("AGORA") }));
  return postLabMessage(session, params.id, i.content, i.simulate);
});
