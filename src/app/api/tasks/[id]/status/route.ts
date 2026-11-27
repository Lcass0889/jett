import { z } from "zod";
import { route, body } from "@/server/http";
import { setTaskStatus } from "@/server/services/crm";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { status } = await body(req, z.object({ status: z.enum(["ABERTA", "CONCLUIDA", "CANCELADA"]) }));
  await setTaskStatus(session, params.id, status);
  return { ok: true };
});
