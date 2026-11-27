import { route } from "@/server/http";
import { processScheduled } from "@/server/services/mailx";
import { assertCan } from "@/server/context";

export const POST = route(async ({ session }) => {
  assertCan(session, "mail:write");
  const results = await processScheduled(session);
  return { processed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok) };
});
