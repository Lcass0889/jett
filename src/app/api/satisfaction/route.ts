import { z } from "zod";
import { route, body } from "@/server/http";
import { addSatisfaction } from "@/server/services/crm";

export const POST = route(async ({ req, session }) => {
  const b = await body(req, z.object({ orderId: z.string().min(1), score: z.number().int().min(1).max(5), comment: z.string().max(1000).optional(), source: z.enum(["MANUAL", "SIMULADO"]) }));
  const s = await addSatisfaction(session, b);
  return { id: s.id };
});
