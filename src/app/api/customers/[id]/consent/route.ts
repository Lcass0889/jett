import { z } from "zod";
import { route, body } from "@/server/http";
import { setMarketingConsent } from "@/server/services/crm";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { allowed } = await body(req, z.object({ allowed: z.boolean() }));
  await setMarketingConsent(session, params.id, allowed);
  return { ok: true };
});
