import { z } from "zod";
import { route, body } from "@/server/http";
import { respondToStaff } from "@/server/ai/orchestrator";

export const POST = route(async ({ req, session }) => {
  const i = await body(req, z.object({ message: z.string().trim().min(1).max(1000), customerId: z.string().nullable().optional(), productId: z.string().nullable().optional() }));
  return respondToStaff(session, i.message, { customerId: i.customerId ?? null, productId: i.productId ?? null });
});
