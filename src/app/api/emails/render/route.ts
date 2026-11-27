import { z } from "zod";
import { route, body } from "@/server/http";
import { renderEmailTemplate } from "@/server/services/mailx";
import { EMAIL_TYPES } from "@/lib/constants";

export const POST = route(async ({ req, session }) =>
  renderEmailTemplate(session, await body(req, z.object({ customerId: z.string().min(1, "Selecione o cliente"), orderId: z.string().nullable().optional(), type: z.enum(EMAIL_TYPES) }))),
);
