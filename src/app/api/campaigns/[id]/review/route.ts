import { z } from "zod";
import { route, body } from "@/server/http";
import { reviewCampaign } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, z.object({ approve: z.boolean(), reason: z.string().max(300).optional() }));
  await reviewCampaign(session, params.id, i.approve, i.reason || undefined);
  return { ok: true };
});
