import { route } from "@/server/http";
import { sendCampaign } from "@/server/services/mailx";

export const POST = route<{ id: string }>(async ({ session, params }) => sendCampaign(session, params.id));
