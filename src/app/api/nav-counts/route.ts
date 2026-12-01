import { route } from "@/server/http";
import { navCounts } from "@/server/services/nav-counts";

export const GET = route(async ({ session }) => navCounts(session));
