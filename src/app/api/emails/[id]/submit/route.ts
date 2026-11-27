import { route } from "@/server/http";
import { submitEmail } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ session, params }) => {
  const d = await submitEmail(session, params.id);
  return { id: d.id, state: d.state };
});
