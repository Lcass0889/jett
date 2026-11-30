import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/http";
import { inventorySnapshotCsv } from "@/server/services/smart-stock";
import { getReferenceDate } from "@/server/services/settings";

/** Inventário para o contador: quantidade e custo de cada produto (em 31/12, o inventário de fim de ano). */
export async function GET() {
  try {
    const session = await requireSession();
    const csv = await inventorySnapshotCsv(session);
    const ref = await getReferenceDate(session.orgId);
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="inventario-${ref}.csv"`, "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
