import { route, body } from "@/server/http";
import { customerInput, getCustomerProfile, saveCustomer } from "@/server/services/crm";

export const GET = route<{ id: string }>(async ({ session, params }) => getCustomerProfile(session, params.id));

export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  const c = await saveCustomer(session, params.id, await body(req, customerInput));
  return { id: c.id };
});
