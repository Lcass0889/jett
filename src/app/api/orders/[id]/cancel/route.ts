import { z } from "zod";
import { route, body } from "@/server/http";
import { cancelOrder } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { reason } = await body(req, z.object({ reason: z.string().trim().min(3, "Informe o motivo do cancelamento").max(300) }));
  const r = await cancelOrder(session, params.id, reason);
  return { status: r.order.status, already: r.already };
});
