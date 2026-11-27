import { route, body } from "@/server/http";
import { createTask, taskInput } from "@/server/services/crm";

export const POST = route(async ({ req, session }) => {
  const t = await createTask(session, await body(req, taskInput));
  return { id: t.id };
});
