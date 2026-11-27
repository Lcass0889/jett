import { z } from "zod";
import { route, body } from "@/server/http";
import { createAndConfirmOrder, orderInput } from "@/server/services/sales";

/** Cria pedido; com confirm=true, cria e confirma atomicamente (falha → nada gravado). */
export const POST = route(async ({ req, session }) => {
  const b = await body(req, orderInput.extend({ confirm: z.boolean().default(false), receiveNow: z.boolean().default(false) }));
  const { confirm, receiveNow, ...input } = b;
  const r = await createAndConfirmOrder(session, input, { confirm: !!confirm, receiveNow: !!receiveNow });
  return { id: r.order.id, number: r.order.number, status: r.order.status, approvalId: r.approvalId, confirmed: r.confirmed };
});
