import { z } from "zod";
import { route, body } from "@/server/http";
import { anonymizeCustomer } from "@/server/services/privacy";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { confirmName } = await body(req, z.object({ confirmName: z.string().max(200) }));
  return anonymizeCustomer(session, params.id, confirmName);
});
