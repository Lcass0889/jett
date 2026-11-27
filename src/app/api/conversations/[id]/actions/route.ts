import { z } from "zod";
import { route, body } from "@/server/http";
import { agentAction } from "@/server/services/conversations";

const schema = z.object({
  action: z.enum(["assumir", "devolver", "encerrar", "responder", "vincular", "cadastrar"]),
  content: z.string().max(4000).optional(),
  customerId: z.string().optional(),
});

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, schema);
  await agentAction(session, params.id, i.action, { content: i.content, customerId: i.customerId });
  return { ok: true };
});
