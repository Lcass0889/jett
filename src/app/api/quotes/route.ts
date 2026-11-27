import { route, body } from "@/server/http";
import { createQuote, quoteInput } from "@/server/services/sales";

export const POST = route(async ({ req, session }) => {
  const q = await createQuote(session, await body(req, quoteInput));
  return { id: q.id, number: q.number };
});
