import { z } from "zod";
import { route, body } from "@/server/http";
import { setMemberRole } from "@/server/services/admin";
import { setMemberActive } from "@/server/services/accounts";
import { ROLES } from "@/lib/constants";

export const PUT = route<{ id: string }>(async ({ req, session, params }) => {
  const b = await body(req, z.object({ role: z.enum(ROLES).optional(), active: z.boolean().optional() }));
  if (b.role) await setMemberRole(session, params.id, b.role);
  if (b.active !== undefined) await setMemberActive(session, params.id, b.active);
  return { ok: true };
}, { blockDemo: true });
