import { route, body } from "@/server/http";
import { campaignInput, saveCampaign } from "@/server/services/mailx";

export const PATCH = route<{ id: string }>(async ({ req, session, params }) => {
  const c = await saveCampaign(session, params.id, await body(req, campaignInput));
  return { id: c.id, state: c.state, version: c.version };
});
