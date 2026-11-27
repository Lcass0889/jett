import { route } from "@/server/http";
import { sendEmail } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ session, params }) => {
  const r = await sendEmail(session, params.id);
  return { state: r.draft.state, already: r.already, dispatch: r.dispatch };
});
