import { route } from "@/server/http";
import { getConversation } from "@/server/services/conversations";

export const GET = route<{ id: string }>(async ({ session, params }) => getConversation(session, params.id));
