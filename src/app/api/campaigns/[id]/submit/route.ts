import { route } from "@/server/http";
import { submitCampaign } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ session, params }) => {
  await submitCampaign(session, params.id);
  return { ok: true };
});
