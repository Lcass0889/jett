import { z } from "zod";
import { route, body } from "@/server/http";
import { closeKnowledgeGap } from "@/server/services/conversations";

const schema = z.object({ status: z.enum(["RESOLVIDA", "IGNORADA"]) });

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, schema);
  await closeKnowledgeGap(session, params.id, i.status);
  return { ok: true };
});
