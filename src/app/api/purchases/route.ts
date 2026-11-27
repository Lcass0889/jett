import { route, body } from "@/server/http";
import { createPurchase, purchaseInput } from "@/server/services/purchases";

export const POST = route(async ({ req, session }) => createPurchase(session, await body(req, purchaseInput)));
