import { z } from "zod";
import { route, body } from "@/server/http";
import { reviewApproval } from "@/server/services/approvals";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { approve, note } = await body(req, z.object({ approve: z.boolean(), note: z.string().max(2000).optional() }));
  return reviewApproval(session, params.id, approve, note || undefined);
});
