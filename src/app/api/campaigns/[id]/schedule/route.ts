import { z } from "zod";
import { route, body } from "@/server/http";
import { scheduleCampaign } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { at } = await body(req, z.object({ at: z.string().min(1) }));
  await scheduleCampaign(session, params.id, new Date(at));
  return { ok: true };
});
