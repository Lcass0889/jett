import { z } from "zod";
import { route, body } from "@/server/http";
import { createOpportunity } from "@/server/services/sales";

export const POST = route(async ({ req, session }) => {
  const b = await body(req, z.object({ customerId: z.string().min(1, "Selecione o cliente"), title: z.string().max(160), estimatedValueCents: z.number().int().min(0) }));
  const o = await createOpportunity(session, b);
  return { id: o.id };
});
