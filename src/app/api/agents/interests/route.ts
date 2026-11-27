import { z } from "zod";
import { route, body } from "@/server/http";
import { setInterestState } from "@/server/agents/insights";

export const POST = route(async ({ req, session }) => {
  const i = await body(req, z.object({ messageId: z.string(), state: z.enum(["ABERTA", "VENDIDA", "NAO_CONVERTEU"]) }));
  await setInterestState(session, i.messageId, i.state);
  return { ok: true };
});
