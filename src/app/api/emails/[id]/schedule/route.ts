import { z } from "zod";
import { route, body } from "@/server/http";
import { scheduleEmail } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { at } = await body(req, z.object({ at: z.string().min(1) }));
  const d = await scheduleEmail(session, params.id, new Date(at));
  return { id: d.id, state: d.state, scheduledAt: d.scheduledAt };
});
