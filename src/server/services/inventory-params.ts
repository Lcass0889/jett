import type { StockFilters } from "./inventory-queries";

/** Converte parâmetros de URL (aba Estoque parado / Giro / exportação) em filtros do banco. */
export function stockFiltersFromParams(sp: Record<string, string | undefined>, defaults: Partial<StockFilters> = {}): StockFilters {
  const filtro = sp.filtro ?? (defaults.onlyStagnant ? "PARADOS" : "TODOS");
  const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);
  return {
    view: sp.por === "lote" ? "lote" : "sku",
    q: sp.q || undefined,
    warehouseId: sp.deposito || undefined,
    category: sp.categoria || undefined,
    supplierId: sp.fornecedor || undefined,
    flag: filtro && filtro !== "PARADOS" && filtro !== "TODOS" ? filtro : undefined,
    onlyStagnant: filtro === "PARADOS",
    minAge: num(sp.idade),
    dueBefore: sp.venc && /^\d{4}-\d{2}-\d{2}$/.test(sp.venc) ? sp.venc : undefined,
    sort: sp.ordem || defaults.sort,
    dir: sp.dir === "asc" ? "asc" : sp.dir === "desc" ? "desc" : defaults.dir,
    page: num(sp.pagina) ?? 1,
    pageSize: defaults.pageSize ?? 15,
  };
}
