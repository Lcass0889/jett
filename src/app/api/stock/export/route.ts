import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/http";
import { exportStockCsv } from "@/server/services/inventory-queries";
import { stockFiltersFromParams } from "@/server/services/inventory-params";

/** Exportação CSV filtrada (mesmos filtros da tabela). Somente gestor/administrador. */
export async function GET(req: Request) {
  try {
    const session = await requireSession();
    const sp = new URL(req.url).searchParams;
    const f = stockFiltersFromParams(Object.fromEntries(sp.entries()));
    const csv = await exportStockCsv(session, f);
    const name = `estoque-${f.view === "lote" ? "lotes" : "skus"}-${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
