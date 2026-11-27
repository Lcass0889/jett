import { route, body } from "@/server/http";
import { productBalances, productUpdateInput, updateProduct } from "@/server/services/inventory";

export const GET = route<{ id: string }>(async ({ session, params }) => productBalances(session, params.id));
export const PATCH = route<{ id: string }>(async ({ req, session, params }) => updateProduct(session, params.id, await body(req, productUpdateInput)));
