import { z } from "zod";
import { route, body } from "@/server/http";
import { setTicketStatus } from "@/server/services/crm";
import { TICKET_STATUS } from "@/lib/constants";

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const { status, resolution } = await body(req, z.object({ status: z.enum(TICKET_STATUS), resolution: z.string().max(1000).optional() }));
  await setTicketStatus(session, params.id, status, resolution || undefined);
  return { ok: true };
});
