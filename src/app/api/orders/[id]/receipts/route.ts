import { route, body } from "@/server/http";
import { receiptInput, registerReceipt } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const r = await registerReceipt(session, params.id, await body(req, receiptInput));
  return { duplicated: r.duplicated };
});
