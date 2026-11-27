import { route, body } from "@/server/http";
import { createEmail, emailInput } from "@/server/services/mailx";

export const POST = route(async ({ req, session }) => {
  const d = await createEmail(session, await body(req, emailInput));
  return { id: d.id };
});
