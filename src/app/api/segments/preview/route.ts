import { route, body } from "@/server/http";
import { previewRecipients } from "@/server/services/mailx";
import { segmentSchema, type Segment } from "@/server/services/segments";

export const POST = route(async ({ req, session }) => {
  const seg = await body(req, segmentSchema);
  const r = await previewRecipients(session, seg as Segment);
  const lite = (c: { id: string; name: string; email: string | null; marketingAllowed: boolean }) => ({ id: c.id, name: c.name, email: c.email, marketingAllowed: c.marketingAllowed });
  return { eligible: r.eligible.map(lite), blocked: r.blocked.map((b) => ({ customer: lite(b.customer), reason: b.reason })) };
});
