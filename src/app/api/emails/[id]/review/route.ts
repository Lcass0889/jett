import { z } from "zod";
import { route, body } from "@/server/http";
import { reviewEmail, sendIfAutomation } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const i = await body(req, z.object({ approve: z.boolean(), reason: z.string().max(300).optional(), expectedVersion: z.number().int().positive().optional() }));
  let d = await reviewEmail(session, params.id, i.approve, i.reason || undefined, i.expectedVersion);
  // mensagem de automação aprovada sai na hora
  if (i.approve) d = (await sendIfAutomation(session, params.id))?.draft ?? d;
  return { id: d.id, state: d.state, approvedVersion: d.approvedVersion };
});
