import { z } from "zod";
import { route, body } from "@/server/http";
import { changeOwnPassword } from "@/server/services/accounts";
import { PASSWORD_MAX, PASSWORD_MAX_MSG } from "@/server/auth/password";

export const POST = route(
  async ({ req, session }) => {
    const b = await body(req, z.object({ current: z.string().min(1, "Informe a senha atual").max(PASSWORD_MAX, PASSWORD_MAX_MSG), next: z.string().min(1, "Crie a nova senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG) }));
    await changeOwnPassword(session, b.current, b.next);
    return { ok: true };
  },
  { allowPendingPasswordChange: true, allowLocked: true, blockDemo: true },
);
