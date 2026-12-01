import { route, jsonBody } from "@/server/http";
import { resetMemberPassword } from "@/server/services/accounts";
import { emailMemberReset } from "@/server/services/invites";

/** Padrão: link por e-mail (a pessoa cria a senha). "temporaria": senha temporária para entregar em mãos. */
export const POST = route<{ id: string }>(
  async ({ req, session, params }) => {
    const b = await jsonBody(req).catch(() => ({}) as Record<string, unknown>);
    if (b?.mode === "temporaria") return resetMemberPassword(session, params.id);
    return { message: await emailMemberReset(session, params.id) };
  },
  { blockDemo: true },
);
