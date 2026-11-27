import { route, body } from "@/server/http";
import { registerReturn, returnInput } from "@/server/services/crm";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const b = await body(req, returnInput.omit({ orderId: true }));
  const r = await registerReturn(session, { ...b, orderId: params.id });
  return { id: r.id, restocked: r.restocked, revenueCents: r.revenueCents };
});
