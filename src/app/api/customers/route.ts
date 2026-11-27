import { route, body } from "@/server/http";
import { customerInput, saveCustomer } from "@/server/services/crm";

export const POST = route(async ({ req, session }) => {
  const c = await saveCustomer(session, null, await body(req, customerInput));
  return { id: c.id };
});
