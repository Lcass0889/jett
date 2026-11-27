import { route, body } from "@/server/http";
import { campaignInput, saveCampaign } from "@/server/services/mailx";

export const POST = route(async ({ req, session }) => {
  const c = await saveCampaign(session, null, await body(req, campaignInput));
  return { id: c.id };
});
