import { route } from "@/server/http";
import { listApprovals } from "@/server/services/approvals";

export const GET = route(async ({ req, session }) => {
  const state = new URL(req.url).searchParams.get("state") ?? undefined;
  return listApprovals(session, state || undefined);
});
