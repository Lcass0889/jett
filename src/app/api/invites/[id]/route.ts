import { z } from "zod";
import { route, body } from "@/server/http";
import { cancelInvite, resendInvite } from "@/server/services/invites";

export const POST = route<{ id: string }>(
  async ({ req, session, params }) => {
    const b = await body(req, z.object({ action: z.enum(["reenviar", "cancelar"]) }));
    return { message: b.action === "reenviar" ? await resendInvite(session, params.id) : await cancelInvite(session, params.id) };
  },
  { blockDemo: true },
);
