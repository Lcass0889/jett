/**
 * Importação CSV do Inventário Inteligente: produtos, compras (uma linha por item) e saldos legados.
 * Fluxo em duas etapas: prévia (persistida em ImportBatch com validação por linha e duplicatas)
 * e confirmação (importa somente linhas válidas, revalidando contra o banco; idempotente).
 * Nunca sobrescreve dados existentes; saldos sem custo/data entram como legado (N/D, sem inventar).
 */
import { z } from "zod";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { AppError, badRequest, notFound } from "../errors";
import { normalize } from "@/lib/ai-intents";
import { parseBRL } from "@/lib/money";
import { isDateKey, keyToDate, type DateKey } from "@/lib/dates";
import { addLot, createProduct, createSupplier } from "./inventory";
import { createPurchase } from "./purchases";
import { recomputeProductsSafe } from "./intelligence";

export type ImportKind = "produtos" | "compras" | "saldos";
export const IMPORT_KINDS: Record<ImportKind, { label: string; columns: { name: string; required: boolean; help: string }[]; example: string }> = {
  produtos: {
    label: "Produtos",
    columns: [
      { name: "sku", required: true, help: "Único por organização; existente não é sobrescrito." },
      { name: "nome", required: true, help: "Nome do produto/serviço." },
      { name: "categoria", required: false, help: "Padrão: Geral." },
      { name: "preco", required: true, help: "Preço de venda (ex.: 129,90)." },
      { name: "controla_estoque", required: false, help: "sim/não (padrão: sim)." },
      { name: "estoque_minimo", required: false, help: "Inteiro ≥ 0." },
      { name: "nome_base", required: false, help: "Agrupa variantes (ex.: Tênis Run Pro)." },
      { name: "variante", required: false, help: "Ex.: 42, M." },
      { name: "descricao", required: false, help: "Texto livre." },
    ],
    example:
      "sku;nome;categoria;preco;controla_estoque;estoque_minimo;nome_base;variante\nMEIA-PRO-M;Meia Pro – M;Vestuário;29,90;sim;5;Meia Pro;M\nMEIA-PRO-M;Meia Pro – M (duplicada);Vestuário;29,90;sim;5;Meia Pro;M\nRUN-PRO-42;Tênis Run Pro – 42;Calçados;299,90;sim;5;;\nGARRAFA-1L;;Acessórios;abc;sim;2;;",
  },
  compras: {
    label: "Compras (uma linha por item)",
    columns: [
      { name: "referencia", required: true, help: "Documento da compra; agrupa itens. Referência existente é rejeitada." },
      { name: "fornecedor", required: true, help: "Nome; criado se não existir." },
      { name: "deposito", required: true, help: "Nome de um depósito cadastrado." },
      { name: "data_pedido", required: true, help: "AAAA-MM-DD ou DD/MM/AAAA." },
      { name: "data_recebimento", required: false, help: "Vazio = pedido ainda não recebido (sem lote)." },
      { name: "sku", required: true, help: "Produto existente com controle de estoque." },
      { name: "quantidade", required: true, help: "Inteiro > 0." },
      { name: "custo_unitario", required: true, help: "Custo de aquisição adotado (não presume impostos/frete)." },
    ],
    example:
      "referencia;fornecedor;deposito;data_pedido;data_recebimento;sku;quantidade;custo_unitario\nNF-2001;Passo Firme Calçados;Depósito Central;01/10/2026;05/10/2026;RUN-PRO-41;6;160,00\nNF-2001;Passo Firme Calçados;Depósito Central;01/10/2026;05/10/2026;TERM-750;12;28,00\nNF-2002;Nova Malharia;Loja Centro;2026-10-02;;DRY-M;10;35,00\nNF-2002;Nova Malharia;Loja Centro;2026-10-02;;DRY-M;10;35,00\nNF-1001;Malharia Aurora;Depósito Central;2026-08-01;2026-08-05;DRY-M;10;35,00\nNF-2003;Nova Malharia;Depósito X;2026-10-02;;SHORT-P;0;45,00",
  },
  saldos: {
    label: "Saldos legados",
    columns: [
      { name: "sku", required: true, help: "Produto existente com controle de estoque." },
      { name: "deposito", required: true, help: "Nome de um depósito cadastrado." },
      { name: "quantidade", required: true, help: "Inteiro > 0." },
      { name: "custo_unitario", required: false, help: "Vazio = custo desconhecido (N/D, sem inventar)." },
      { name: "data_recebimento", required: false, help: "Vazio = idade desconhecida (N/D)." },
    ],
    example: "sku;deposito;quantidade;custo_unitario;data_recebimento\nTERM-750;Loja Centro;6;;\nSHORT-P;Depósito Central;4;45,00;2026-07-10\nSHORT-P;Depósito Central;4;45,00;2026-07-10\nXYZ-999;Depósito Central;3;;",
  },
};

const MAX_ROWS = 5000;

export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function parseDate(v: string): DateKey | null {
  const t = v.trim();
  if (!t) return null;
  if (isDateKey(t)) return t;
  const m = (t as string).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) {
    const k = `${m[3]}-${m[2]}-${m[1]}`;
    return isDateKey(k) ? k : null;
  }
  return null;
}

const hdr = (h: string) => normalize(h).replace(/\s+/g, "_").replace(/-/g, "_");
const yes = (v: string) => ["sim", "s", "true", "1"].includes(normalize(v));

export type ImportRow = { line: number; values: Record<string, string>; errors: string[]; warnings: string[] };
export type ImportPreview = { kind: ImportKind; headers: string[]; missingColumns: string[]; rows: ImportRow[]; valid: number; invalid: number };

/** Valida linhas contra o banco da organização (somente SKUs/referências presentes no arquivo são consultados). */
async function validate(orgId: string, kind: ImportKind, headers: string[], rawRows: Record<string, string>[], lineOffset = 2): Promise<ImportPreview> {
  const spec = IMPORT_KINDS[kind];
  const missingColumns = spec.columns.filter((c) => c.required && !headers.includes(c.name)).map((c) => c.name);
  const rows: ImportRow[] = rawRows.map((values, i) => ({ line: i + lineOffset, values, errors: [], warnings: [] }));
  const skus = [...new Set(rows.map((r) => (r.values.sku ?? "").toUpperCase()).filter(Boolean))];
  const [products, warehouses, suppliers] = await Promise.all([
    prisma.product.findMany({ where: { organizationId: orgId, sku: { in: skus } }, select: { id: true, sku: true, tracksStock: true } }),
    prisma.warehouse.findMany({ where: { organizationId: orgId } }),
    prisma.supplier.findMany({ where: { organizationId: orgId }, select: { name: true } }),
  ]);
  const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
  const whByName = new Map(warehouses.map((w) => [normalize(w.name), w]));
  const supplierNames = new Set(suppliers.map((s) => normalize(s.name)));
  const refs = [...new Set(rows.map((r) => r.values.referencia).filter(Boolean))];
  const existingRefs = kind === "compras" && refs.length ? new Set((await prisma.purchase.findMany({ where: { organizationId: orgId, reference: { in: refs } }, select: { reference: true } })).map((p) => p.reference)) : new Set<string | null>();
  const legacy =
    kind === "saldos" && products.length
      ? new Set((await prisma.inventoryLot.findMany({ where: { organizationId: orgId, sourceType: "LEGACY", productId: { in: products.map((p) => p.id) } }, select: { productId: true, warehouseId: true } })).map((l) => `${l.productId}|${l.warehouseId}`))
      : new Set<string>();

  const seen = new Map<string, number>();
  const dupKey = (r: ImportRow, key: string) => {
    const prev = seen.get(key);
    if (prev != null) r.errors.push(`Duplicada da linha ${prev} no arquivo.`);
    else seen.set(key, r.line);
  };
  const req = (r: ImportRow, col: string, label = col) => {
    if (!r.values[col]) r.errors.push(`Campo obrigatório vazio: ${label}.`);
  };
  const int = (r: ImportRow, col: string, min: number, label: string) => {
    const v = r.values[col];
    if (v && (!/^-?\d+$/.test(v) || Number(v) < min)) r.errors.push(`${label} inválido(a): “${v}” (inteiro ≥ ${min}).`);
  };
  const money = (r: ImportRow, col: string, label: string) => {
    const v = r.values[col];
    if (!v) return;
    const c = parseBRL(v);
    if (c == null || c < 0) r.errors.push(`${label} inválido: “${v}”.`);
  };
  const date = (r: ImportRow, col: string, label: string) => {
    const v = r.values[col];
    if (v && !parseDate(v)) r.errors.push(`${label} inválida: “${v}” (use AAAA-MM-DD ou DD/MM/AAAA).`);
  };

  for (const r of rows) {
    if (missingColumns.length) r.errors.push(`Colunas obrigatórias ausentes: ${missingColumns.join(", ")}.`);
    const v = r.values;
    if (kind === "produtos") {
      req(r, "sku");
      req(r, "nome");
      req(r, "preco", "preço");
      const sku = (v.sku ?? "").toUpperCase();
      if (sku && !/^[A-Z0-9._\-/]+$/.test(sku)) r.errors.push("SKU com caracteres inválidos.");
      if (sku && bySku.has(sku)) r.errors.push(`SKU ${sku} já existe — não será sobrescrito.`);
      if (sku) dupKey(r, sku);
      money(r, "preco", "Preço");
      int(r, "estoque_minimo", 0, "Estoque mínimo");
      if (v.controla_estoque && !["sim", "nao", "s", "n", "true", "false", "1", "0"].includes(normalize(v.controla_estoque))) r.errors.push("controla_estoque deve ser sim ou não.");
      if (v.nome && v.nome.length > 160) r.errors.push("Nome muito longo (máx. 160).");
    } else if (kind === "compras") {
      ["referencia", "fornecedor", "deposito", "data_pedido", "sku", "quantidade", "custo_unitario"].forEach((c) => req(r, c));
      if (v.referencia && existingRefs.has(v.referencia)) r.errors.push(`Referência ${v.referencia} já cadastrada — não será duplicada.`);
      if (v.deposito && !whByName.has(normalize(v.deposito))) r.errors.push(`Depósito “${v.deposito}” não cadastrado.`);
      const p = v.sku ? bySku.get(v.sku.toUpperCase()) : undefined;
      if (v.sku && !p) r.errors.push(`SKU ${v.sku} não encontrado.`);
      else if (p && !p.tracksStock) r.errors.push(`${p.sku} não controla estoque.`);
      date(r, "data_pedido", "Data do pedido");
      date(r, "data_recebimento", "Data de recebimento");
      const od = parseDate(v.data_pedido ?? "");
      const rd = parseDate(v.data_recebimento ?? "");
      if (od && rd && rd < od) r.errors.push("Recebimento anterior ao pedido.");
      int(r, "quantidade", 1, "Quantidade");
      money(r, "custo_unitario", "Custo unitário");
      if (v.fornecedor && !supplierNames.has(normalize(v.fornecedor))) r.warnings.push(`Fornecedor “${v.fornecedor}” será cadastrado.`);
      if (!v.data_recebimento) r.warnings.push("Sem data de recebimento: entra como pedido não recebido (sem lote).");
      r.warnings.push("Sem parcelas no arquivo: situação do fornecedor ficará “Sem dados”.");
      if (v.referencia && v.sku) dupKey(r, `${v.referencia}|${v.sku.toUpperCase()}`);
    } else {
      ["sku", "deposito", "quantidade"].forEach((c) => req(r, c));
      const p = v.sku ? bySku.get(v.sku.toUpperCase()) : undefined;
      if (v.sku && !p) r.errors.push(`SKU ${v.sku} não encontrado.`);
      else if (p && !p.tracksStock) r.errors.push(`${p.sku} não controla estoque.`);
      const wh = v.deposito ? whByName.get(normalize(v.deposito)) : undefined;
      if (v.deposito && !wh) r.errors.push(`Depósito “${v.deposito}” não cadastrado.`);
      int(r, "quantidade", 1, "Quantidade");
      money(r, "custo_unitario", "Custo unitário");
      date(r, "data_recebimento", "Data de recebimento");
      if (p && wh && legacy.has(`${p.id}|${wh.id}`)) r.errors.push("Já existe saldo legado deste SKU neste depósito — não duplicado.");
      if (!v.custo_unitario) r.warnings.push("Custo desconhecido: capital e recuperação ficarão N/D.");
      if (!v.data_recebimento) r.warnings.push("Data desconhecida: idade ficará N/D.");
      if (v.sku && v.deposito) dupKey(r, `${v.sku.toUpperCase()}|${normalize(v.deposito)}`);
    }
  }
  if (kind === "compras") {
    // qualquer linha com erro bloqueia a referência inteira (evita compra parcial)
    const badRefs = new Set(rows.filter((r) => r.errors.length && r.values.referencia).map((r) => r.values.referencia));
    for (const r of rows) if (!r.errors.length && badRefs.has(r.values.referencia)) r.errors.push("Outra linha desta referência tem erro — compra não importada parcialmente.");
    const head = new Map<string, string>();
    for (const r of rows) {
      if (r.errors.length) continue;
      const k = `${normalize(r.values.fornecedor)}|${normalize(r.values.deposito)}|${r.values.data_pedido}|${r.values.data_recebimento}`;
      const prev = head.get(r.values.referencia);
      if (prev && prev !== k) r.errors.push("Fornecedor/depósito/datas divergentes das outras linhas da mesma referência.");
      else head.set(r.values.referencia, k);
    }
  }
  const valid = rows.filter((r) => !r.errors.length).length;
  return { kind, headers, missingColumns, rows, valid, invalid: rows.length - valid };
}

export const previewInput = z.object({
  kind: z.enum(["produtos", "compras", "saldos"]),
  text: z.string().min(1, "Arquivo vazio").max(2_000_000, "Arquivo muito grande (máx. 2 MB)"),
  fileName: z.string().max(200).optional(),
});

/** Etapa 1: prévia persistida (status PREVIA). Nada é gravado nos dados de negócio. */
export async function previewImport(ctx: Ctx, raw: z.input<typeof previewInput>) {
  assertCan(ctx, "inventory:write", "Importação exige perfil de gestor ou administrador.");
  const i = previewInput.parse(raw);
  const table = parseCsv(i.text);
  if (table.length < 2) throw badRequest("O arquivo precisa ter cabeçalho e ao menos uma linha.");
  if (table.length - 1 > MAX_ROWS) throw badRequest(`Máximo de ${MAX_ROWS} linhas por importação (lotes maiores: divida o arquivo).`);
  const headers = table[0].map(hdr);
  const rawRows = table.slice(1).map((cells) => Object.fromEntries(headers.map((h, idx) => [h, (cells[idx] ?? "").trim()])));
  const pv = await validate(ctx.orgId, i.kind, headers, rawRows);
  const batch = await prisma.importBatch.create({
    data: {
      organizationId: ctx.orgId,
      kind: i.kind,
      fileName: i.fileName || "colado.csv",
      status: "PREVIA",
      totalRows: pv.rows.length,
      validRows: pv.valid,
      errorRows: pv.invalid,
      report: JSON.stringify(pv.rows.map((r) => ({ line: r.line, errors: r.errors, warnings: r.warnings }))),
      payload: JSON.stringify({ headers, rows: rawRows }),
      createdById: ctx.userId,
    },
  });
  await audit(prisma, ctx, "importacao.previa", "ImportBatch", batch.id, { tipo: i.kind, linhas: pv.rows.length, validas: pv.valid });
  return { batchId: batch.id, ...pv };
}

/**
 * Etapa 2: importa somente as linhas válidas, revalidando contra o estado atual do banco.
 * A transição PREVIA→PROCESSANDO é condicional: confirmar duas vezes não importa de novo.
 */
export async function commitImport(ctx: Ctx, batchId: string) {
  assertCan(ctx, "inventory:write", "Importação exige perfil de gestor ou administrador.");
  const batch = await prisma.importBatch.findFirst({ where: { id: batchId, organizationId: ctx.orgId } });
  if (!batch) throw notFound("Importação");
  const claim = await prisma.importBatch.updateMany({ where: { id: batch.id, status: "PREVIA" }, data: { status: "PROCESSANDO" } });
  if (claim.count !== 1) return { imported: 0, rejected: 0, already: true, status: batch.status };
  const kind = batch.kind as ImportKind;
  const { headers, rows: rawRows } = JSON.parse(batch.payload) as { headers: string[]; rows: Record<string, string>[] };
  try {
    const pv = await validate(ctx.orgId, kind, headers, rawRows);
    const ok = pv.rows.filter((r) => !r.errors.length);
    const affected = new Set<string>();
    if (kind === "produtos") {
      for (const r of ok) {
        const v = r.values;
        const tracks = !v.controla_estoque || yes(v.controla_estoque);
        const p = await createProduct(ctx, {
          sku: v.sku,
          name: v.nome,
          baseName: v.nome_base || null,
          variant: v.variante || null,
          category: v.categoria || "Geral",
          description: v.descricao || "",
          priceCents: parseBRL(v.preco)!,
          tracksStock: tracks,
          minQuantity: tracks ? Number(v.estoque_minimo || 0) : 0,
        });
        affected.add(p.id);
      }
    } else if (kind === "compras") {
      const groups = new Map<string, ImportRow[]>();
      for (const r of ok) groups.set(r.values.referencia, [...(groups.get(r.values.referencia) ?? []), r]);
      const warehouses = await prisma.warehouse.findMany({ where: { organizationId: ctx.orgId } });
      const whByName = new Map(warehouses.map((w) => [normalize(w.name), w]));
      const skus = [...new Set(ok.map((r) => r.values.sku.toUpperCase()))];
      const products = await prisma.product.findMany({ where: { organizationId: ctx.orgId, sku: { in: skus } }, select: { id: true, sku: true } });
      const bySku = new Map(products.map((p) => [p.sku, p.id]));
      for (const [ref, rows] of groups) {
        const v = rows[0].values;
        const supplier =
          (await prisma.supplier.findMany({ where: { organizationId: ctx.orgId } })).find((s) => normalize(s.name) === normalize(v.fornecedor)) ?? (await createSupplier(ctx, { name: v.fornecedor }));
        await createPurchase(ctx, {
          supplierId: supplier.id,
          warehouseId: whByName.get(normalize(v.deposito))!.id,
          reference: ref,
          orderedAt: parseDate(v.data_pedido)!,
          receivedAt: parseDate(v.data_recebimento ?? ""),
          notes: `Importado de CSV (${batch.fileName})`,
          items: rows.map((r) => ({ productId: bySku.get(r.values.sku.toUpperCase())!, quantity: Number(r.values.quantidade), unitCostCents: parseBRL(r.values.custo_unitario)! })),
          installments: [],
          payments: [],
        });
        rows.forEach((r) => affected.add(bySku.get(r.values.sku.toUpperCase())!));
      }
    } else {
      const warehouses = await prisma.warehouse.findMany({ where: { organizationId: ctx.orgId } });
      const whByName = new Map(warehouses.map((w) => [normalize(w.name), w]));
      const products = await prisma.product.findMany({ where: { organizationId: ctx.orgId, sku: { in: ok.map((r) => r.values.sku.toUpperCase()) } }, select: { id: true, sku: true } });
      const bySku = new Map(products.map((p) => [p.sku, p.id]));
      await prisma.$transaction(async (tx) => {
        for (const r of ok) {
          const v = r.values;
          const cost = v.custo_unitario ? parseBRL(v.custo_unitario) : null;
          const d = parseDate(v.data_recebimento ?? "");
          const known = cost != null && d != null;
          const productId = bySku.get(v.sku.toUpperCase())!;
          await addLot(tx, ctx, {
            productId,
            warehouseId: whByName.get(normalize(v.deposito))!.id,
            quantity: Number(v.quantidade),
            unitCostCents: cost,
            receivedAt: d ? keyToDate(d) : null,
            sourceType: known ? "IMPORT" : "LEGACY",
            sourceRef: `import:${batch.id}`,
            reason: known ? "Saldo importado (CSV) com custo e data" : "Saldo legado importado (CSV) — dados não identificados mantidos como N/D",
            movementType: known ? "IMPORT" : "LEGACY",
            eventKey: `import:${batch.id}:${r.line}`,
          });
          affected.add(productId);
        }
      });
    }
    const rejected = pv.rows.length - ok.length;
    await prisma.importBatch.update({
      where: { id: batch.id },
      data: { status: "IMPORTADO", committedAt: new Date(), validRows: ok.length, errorRows: rejected, report: JSON.stringify(pv.rows.map((r) => ({ line: r.line, errors: r.errors, warnings: r.warnings }))) },
    });
    await audit(prisma, ctx, "importacao.csv", "ImportBatch", batch.id, { tipo: kind, importadas: ok.length, rejeitadas: rejected });
    if (affected.size) await recomputeProductsSafe(ctx.orgId, [...affected]);
    return { imported: ok.length, rejected, already: false, status: "IMPORTADO" };
  } catch (e) {
    await prisma.importBatch.update({ where: { id: batch.id }, data: { status: "FALHOU" } });
    await audit(prisma, ctx, "importacao.falhou", "ImportBatch", batch.id, { motivo: e instanceof AppError ? e.message : "erro interno" });
    throw e instanceof AppError ? e : new AppError(500, "Falha ao importar. Nenhuma referência parcial foi gravada; revise e gere nova prévia.");
  }
}

export async function listImportBatches(ctx: Ctx) {
  assertCan(ctx, "inventory:costs");
  return prisma.importBatch.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, kind: true, fileName: true, status: true, totalRows: true, validRows: true, errorRows: true, createdAt: true, committedAt: true } });
}
