import { z } from "zod";
import { route, body } from "@/server/http";
import { changeOwnPassword } from "@/server/services/accounts";

export const POST = route(
  async ({ req, session }) => {
    const b = await body(req, z.object({ current: z.string().min(1, "Informe a senha atual").max(200), next: z.string().min(1).max(200) }));
    await changeOwnPassword(session, b.current, b.next);
    return { ok: true };
  },
  { allowPendingPasswordChange: true, allowLocked: true, blockDemo: true },
);
