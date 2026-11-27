import { route } from "@/server/http";
import { convertQuote } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ session, params }) => {
  const r = await convertQuote(session, params.id);
  return { orderId: r.order.id, number: r.order.number, already: r.already };
});
