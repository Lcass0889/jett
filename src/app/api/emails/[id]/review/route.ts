import { z } from "zod";
import { route, body } from "@/server/http";
import { reviewEmail } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, z.object({ approve: z.boolean(), reason: z.string().max(300).optional(), expectedVersion: z.number().int().positive().optional() }));
  const d = await reviewEmail(session, params.id, i.approve, i.reason || undefined, i.expectedVersion);
  return { id: d.id, state: d.state, approvedVersion: d.approvedVersion };
});
