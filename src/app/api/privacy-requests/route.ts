import { route } from "@/server/http";
import { listPrivacyRequests } from "@/server/services/privacy";

export const GET = route(async ({ session }) => listPrivacyRequests(session));
