import { z } from "zod";
import { route, body } from "@/server/http";
import { moveOpportunity } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { stage } = await body(req, z.object({ stage: z.string() }));
  await moveOpportunity(session, params.id, stage);
  return { ok: true };
});
