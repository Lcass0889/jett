import { route, body } from "@/server/http";
import { transferInput, transferStock } from "@/server/services/inventory";

export const POST = route(async ({ req, session }) => transferStock(session, await body(req, transferInput)));
