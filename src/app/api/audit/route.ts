import { route } from "@/server/http";
import { listAudit } from "@/server/services/admin";

export const GET = route(async ({ req, session }) => {
  const sp = new URL(req.url).searchParams;
  return listAudit(session, { actorType: sp.get("origem") || undefined, q: sp.get("q") || undefined, page: Number(sp.get("page") ?? 1) || 1 });
});
