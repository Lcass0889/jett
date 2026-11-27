import { route } from "@/server/http";
import { confirmOrder } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ session, params }) => {
  const r = await confirmOrder(session, params.id);
  return { status: r.order.status, already: r.already, number: r.order.number };
});
