import { z } from "zod";
import { route, body } from "@/server/http";
import { updateEmail } from "@/server/services/mailx";

export const PATCH = route<{ id: string }>(async ({ req, session, params }) => {
  const d = await updateEmail(session, params.id, await body(req, z.object({ subject: z.string(), body: z.string() })));
  return { id: d.id, state: d.state, version: d.version };
});
