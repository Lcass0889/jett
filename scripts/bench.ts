/**
 * Medição de desempenho do Inventário Inteligente sobre o seed de estresse (60.000 SKUs).
 * Uso: npm run db:stress && npm run bench (banco local jett_stress)
 */
import os from "node:os";
import { prisma } from "../src/server/db";
import type { Ctx } from "../src/server/context";
import { listStock, exportStockCsv, lotMetricsPriority } from "../src/server/services/inventory-queries";
import { inventoryOverview } from "../src/server/services/dashboard";
import { listProducts, countLowStock } from "../src/server/services/inventory";
import { ensureMetricsFresh, recomputeProducts } from "../src/server/services/intelligence";

async function time<T>(label: string, fn: () => Promise<T>, runs = 3) {
  const ms: number[] = [];
  let last: T | undefined;
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    last = await fn();
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  const row = { label, mediana_ms: Math.round(ms[Math.floor(ms.length / 2)]), max_ms: Math.round(ms[ms.length - 1]) };
  console.log(`${label.padEnd(62)} mediana ${String(row.mediana_ms).padStart(6)} ms   máx ${String(row.max_ms).padStart(6)} ms`);
  return { row, last: last! };
}

async function main() {
  const org = await prisma.organization.findUnique({ where: { slug: "estresse-60k" } });
  if (!org) throw new Error("Rode antes: DATABASE_URL=... npm run db:stress");
  const user = await prisma.user.findUniqueOrThrow({ where: { email: "estresse@xiters.local" } });
  const ctx: Ctx = { orgId: org.id, userId: user.id, role: "ADMIN", actorType: "USER", tz: org.timezone };
  const counts = {
    skus: await prisma.product.count({ where: { organizationId: org.id } }),
    lotes: await prisma.inventoryLot.count({ where: { organizationId: org.id } }),
    vendas: await prisma.order.count({ where: { organizationId: org.id } }),
    snapshotsLote: await prisma.lotMetric.count({ where: { organizationId: org.id } }),
  };
  console.log(`Ambiente: ${os.cpus()[0]?.model} · ${os.cpus().length} CPUs · ${Math.round(os.totalmem() / 2 ** 30)} GB RAM · Node ${process.version} · PostgreSQL (Prisma 7)`);
  console.log("Volume:", counts);
  await ensureMetricsFresh(org.id);
  const rows = [];
  rows.push((await time("Primeira página SKU (ordenada por capital)", () => listStock(ctx, { view: "sku", page: 1 }))).row);
  rows.push((await time("Primeira página por lote (ordenada por capital)", () => listStock(ctx, { view: "lote", page: 1 }))).row);
  const wh = await prisma.warehouse.findFirstOrThrow({ where: { organizationId: org.id, isDefault: true } });
  rows.push((await time("Filtro depósito + pago e parado (SKU)", () => listStock(ctx, { view: "sku", warehouseId: wh.id, flag: "PAGO_PARADO" }))).row);
  rows.push((await time("Filtro idade ≥ 180 dias + categoria (lote)", () => listStock(ctx, { view: "lote", minAge: 180, category: "Categoria 05" }))).row);
  rows.push((await time("Filtro vencimento até +30 dias (lote)", () => listStock(ctx, { view: "lote", dueBefore: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), sort: "vencimento", dir: "asc" }))).row);
  rows.push((await time("Busca textual por SKU (STR-0345)", () => listStock(ctx, { view: "sku", q: "STR-0345" }))).row);
  rows.push((await time("Página 1.000 (paginação profunda, SKU)", () => listStock(ctx, { view: "sku", page: 1000 }))).row);
  rows.push((await time("Cards + envelhecimento + vencimentos (visão geral)", () => inventoryOverview(ctx, {}))).row);
  rows.push((await time("Fila de prioridades (top 50)", () => lotMetricsPriority(ctx))).row);
  rows.push((await time("Lista de produtos (cadastro) página 1", () => listProducts(ctx, { page: 1 }))).row);
  rows.push((await time("Contagem de estoque baixo", () => countLowStock(org.id))).row);
  const csv = await time("Exportação CSV filtrada (pago e parado, lote)", () => exportStockCsv(ctx, { view: "lote", flag: "PAGO_PARADO" }), 1);
  rows.push(csv.row);
  console.log(`  linhas exportadas: ${csv.last.split("\n").length - 1}`);
  const one = await prisma.product.findFirstOrThrow({ where: { organizationId: org.id }, select: { id: true } });
  rows.push((await time("Recálculo incremental de 1 SKU (após venda)", () => recomputeProducts(org.id, [one.id]))).row);
  const full = await time("Recálculo completo (60k SKUs, mudança de data/parâmetros)", () => ensureMetricsFresh(org.id, true), 1);
  rows.push(full.row);
  console.log(JSON.stringify({ counts, rows }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
