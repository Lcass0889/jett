import { z } from "zod";
import { route, body } from "@/server/http";
import { assertCan } from "@/server/context";
import { postCustomerMessage } from "@/server/services/conversations";

/** Mensagem simulada do cliente (demonstração local). A organização vem da sessão; conversas de outra organização retornam 404. */
export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  assertCan(session, "conversations:write");
  const { content } = await body(req, z.object({ content: z.string().trim().min(1, "Mensagem vazia").max(2000) }));
  return postCustomerMessage(session.orgId, params.id, content);
});
