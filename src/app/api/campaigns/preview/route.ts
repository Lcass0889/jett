import { z } from "zod";
import { route, body } from "@/server/http";
import { previewRecipients } from "@/server/services/mailx";
import { segmentSchema } from "@/server/services/segments";

export const POST = route(async ({ req, session }) => {
  const { segment } = await body(req, z.object({ segment: segmentSchema }));
  const r = await previewRecipients(session, segmentSchema.parse(segment));
  return {
    eligible: r.eligible.map((c) => ({ id: c.id, name: c.name, email: c.email })),
    blocked: r.blocked.map((b) => ({ id: b.customer.id, name: b.customer.name, email: b.customer.email, reason: b.reason })),
  };
});
