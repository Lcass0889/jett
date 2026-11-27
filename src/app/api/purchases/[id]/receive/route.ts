import { z } from "zod";
import { route, body } from "@/server/http";
import { receivePurchase } from "@/server/services/purchases";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { receivedAt } = await body(req, z.object({ receivedAt: z.string() }));
  return receivePurchase(session, params.id, receivedAt);
});
