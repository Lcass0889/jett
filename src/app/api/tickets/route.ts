import { route, body } from "@/server/http";
import { createTicket, ticketInput } from "@/server/services/crm";

export const POST = route(async ({ req, session }) => {
  const t = await createTicket(session, await body(req, ticketInput));
  return { id: t.id, number: t.number };
});
