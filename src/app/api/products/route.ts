import { route, body } from "@/server/http";
import { createProduct, productInput, searchProductsLite } from "@/server/services/inventory";

/** Busca leve de produtos (seletores). Nunca retorna custos. */
export const GET = route(async ({ req, session }) => {
  const sp = new URL(req.url).searchParams;
  return searchProductsLite(session, sp.get("q") ?? "", { stockOnly: sp.get("estoque") === "1", activeOnly: sp.get("inativos") !== "1", take: Number(sp.get("limite") ?? 20) || 20 });
});

export const POST = route(async ({ req, session }) => createProduct(session, await body(req, productInput)));
