import { z } from "zod";
import { route, body } from "@/server/http";
import { updateFulfillment } from "@/server/services/crm";
import { FULFILLMENT } from "@/lib/constants";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { to, note } = await body(req, z.object({ to: z.enum(FULFILLMENT), note: z.string().max(300).optional() }));
  const r = await updateFulfillment(session, params.id, to, note || undefined);
  return { status: r.order.fulfillmentStatus, already: r.already };
});
