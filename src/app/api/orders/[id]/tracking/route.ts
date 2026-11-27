import { z } from "zod";
import { route, body } from "@/server/http";
import { setReceiptTracking } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { tracking } = await body(req, z.object({ tracking: z.enum(["TRACKED", "UNKNOWN"]) }));
  await setReceiptTracking(session, params.id, tracking);
  return { ok: true };
});
