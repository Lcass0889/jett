import { z } from "zod";
import { route, body } from "@/server/http";
import { setQuoteState } from "@/server/services/sales";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { state } = await body(req, z.object({ state: z.enum(["ACEITO", "RECUSADO", "EXPIRADO", "ENVIADO"]) }));
  await setQuoteState(session, params.id, state);
  return { ok: true };
});
