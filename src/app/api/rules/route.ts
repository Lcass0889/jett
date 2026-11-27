import { z } from "zod";
import { route, body } from "@/server/http";
import { assertCan } from "@/server/context";
import { getRules, setRule } from "@/server/services/settings";

export const GET = route(async ({ session }) => getRules(session.orgId));

/** Alteração de regras da IA: somente ADMIN (verificado no servidor a partir da sessão). */
async function save({ req, session }: { req: Request; session: Parameters<typeof assertCan>[0] }) {
  assertCan(session, "rules:write", "Somente administradores podem alterar regras da IA e políticas comerciais.");
  const { values } = await body(req, z.object({ values: z.record(z.string().max(80), z.string().max(500)) }));
  const current = await getRules(session.orgId);
  let changed = 0;
  for (const [k, v] of Object.entries(values)) {
    if (current[k] === v) continue;
    await setRule(session, k, v);
    changed++;
  }
  return { changed };
}

export const PUT = route(save);
export const POST = route(save);
