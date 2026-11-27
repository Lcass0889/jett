/**
 * Helpers do Inventário inteligente no mockup: status de estoque, exportação CSV
 * e importação CSV com prévia, validação por linha e detecção de duplicatas.
 * A importação nunca sobrescreve dados existentes; saldos sem custo/data entram como legado (N/D).
 */
import { normalize } from "@/lib/ai-intents";
import { parseBRL } from "@/lib/money";
import { isDateKey, type DateKey } from "@/lib/dates";
import type { MProduct, MockState } from "./types";
import { addLot, assertCan, audit, createPurchase, MockError, uid } from "./logic";

export type MockStockStatus = "EM_ESTOQUE" | "ESTOQUE_BAIXO" | "SEM_ESTOQUE" | "NAO_SE_APLICA";
export const MOCK_STOCK_STATUS_LABEL: Record<MockStockStatus, string> = {
  EM_ESTOQUE: "Em estoque",
  ESTOQUE_BAIXO: "Estoque baixo",
  SEM_ESTOQUE: "Sem estoque",
  NAO_SE_APLICA: "Não se aplica",
};
export function mockStockStatus(p: Pick<MProduct, "tracksStock" | "quantity" | "minQuantity">): MockStockStatus {
  if (!p.tracksStock) return "NAO_SE_APLICA";
  if (p.quantity <= 0) return "SEM_ESTOQUE";
  if (p.quantity <= p.minQuantity) return "ESTOQUE_BAIXO";
  return "EM_ESTOQUE";
}

/** Saldo por depósito a partir dos lotes (reconcilia com o saldo do produto). */
export function balancesByWarehouse(s: MockState, productId: string) {
  return s.warehouses.map((w) => ({
    warehouseId: w.id,
    name: w.name,
    quantity: s.lots.filter((l) => l.productId === productId && l.warehouseId === w.id).reduce((a, l) => a + l.quantityRemaining, 0),
  }));
}

export function createSupplierMock(s: MockState, name: string) {
  assertCan(s, "inventory:write");
  const n = name.trim();
  if (n.length < 2) throw new MockError("Informe o nome do fornecedor.");
  const existing = s.suppliers.find((x) => normalize(x.name) === normalize(n));
  if (existing) return existing;
  const sup = { id: uid("sup"), name: n };
  s.suppliers.push(sup);
  audit(s, "fornecedor.criar", `Fornecedor ${n}`, "cadastro rápido");
  return sup;
}

// ------------------------------------------------------------------ CSV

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

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
}

/** Baixa o CSV. Retorna false na demonstração publicada, onde a página não pode salvar arquivos. */
export function downloadCsv(filename: string, csv: string): boolean {
  if ((window as unknown as { __XITERS_SPA__?: boolean }).__XITERS_SPA__) return false;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function parseDate(v: string): DateKey | null {
  const t: string = v.trim();
  if (!t) return null;
  if (isDateKey(t)) return t;
  const m = (t as string).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) {
    const k = `${m[3]}-${m[2]}-${m[1]}`;
    return isDateKey(k) ? k : null;
  }
  return null;
}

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
    example: "sku;nome;categoria;preco;controla_estoque;estoque_minimo;nome_base;variante\nMEIA-PRO-M;Meia Pro – M;Vestuário;29,90;sim;5;Meia Pro;M\nMEIA-PRO-M;Meia Pro – M (duplicada);Vestuário;29,90;sim;5;Meia Pro;M\nRUN-PRO-42;Tênis Run Pro – 42;Calçados;299,90;sim;5;;\nGARRAFA-1L;;Acessórios;abc;sim;2;;",
  },
  compras: {
    label: "Compras (uma linha por item)",
    columns: [
      { name: "referencia", required: true, help: "Documento da compra; agrupa itens. Referência existente é rejeitada." },
      { name: "fornecedor", required: true, help: "Nome; criado se não existir." },
      { name: "deposito", required: true, help: "Nome de um depósito cadastrado." },
      { name: "data_pedido", required: true, help: "AAAA-MM-DD ou DD/MM/AAAA." },
      { name: "data_recebimento", required: false, help: "Vazio = pedido ainda não recebido." },
      { name: "sku", required: true, help: "Produto existente com controle de estoque." },
      { name: "quantidade", required: true, help: "Inteiro > 0." },
      { name: "custo_unitario", required: true, help: "Custo de aquisição adotado (não presume impostos/frete)." },
    ],
    example: "referencia;fornecedor;deposito;data_pedido;data_recebimento;sku;quantidade;custo_unitario\nNF-2001;Passo Firme Calçados;Depósito Central;01/10/2026;05/10/2026;RUN-PRO-41;6;160,00\nNF-2001;Passo Firme Calçados;Depósito Central;01/10/2026;05/10/2026;TERM-750;12;28,00\nNF-2002;Nova Malharia;Loja Centro;2026-10-02;;DRY-M;10;35,00\nNF-2002;Nova Malharia;Loja Centro;2026-10-02;;DRY-M;10;35,00\nNF-1001;Malharia Aurora;Depósito Central;2026-08-01;2026-08-05;DRY-M;10;35,00\nNF-2003;Nova Malharia;Depósito X;2026-10-02;;SHORT-P;0;45,00",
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

export type ImportRow = {
  line: number;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
};

export type ImportPreview = { kind: ImportKind; headers: string[]; missingColumns: string[]; rows: ImportRow[]; valid: number; invalid: number };

const hdr = (h: string) => normalize(h).replace(/\s+/g, "_").replace(/-/g, "_");

export function previewImport(s: MockState, kind: ImportKind, text: string): ImportPreview {
  const table = parseCsv(text);
  if (!table.length) return { kind, headers: [], missingColumns: [], rows: [], valid: 0, invalid: 0 };
  const headers = table[0].map(hdr);
  const spec = IMPORT_KINDS[kind];
  const missingColumns = spec.columns.filter((c) => c.required && !headers.includes(c.name)).map((c) => c.name);
  const rows: ImportRow[] = table.slice(1).map((cells, i) => {
    const values: Record<string, string> = {};
    headers.forEach((h, idx) => (values[h] = (cells[idx] ?? "").trim()));
    return { line: i + 2, values, errors: [], warnings: [] };
  });
  const bySku = new Map(s.products.map((p) => [p.sku.toUpperCase(), p]));
  const whByName = new Map(s.warehouses.map((w) => [normalize(w.name), w]));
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
    if (!v) return;
    if (!/^-?\d+$/.test(v) || Number(v) < min) r.errors.push(`${label} inválido(a): “${v}” (inteiro ≥ ${min}).`);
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
    } else if (kind === "compras") {
      ["referencia", "fornecedor", "deposito", "data_pedido", "sku", "quantidade", "custo_unitario"].forEach((c) => req(r, c));
      if (v.referencia && s.purchases.some((p) => p.reference === v.referencia)) r.errors.push(`Referência ${v.referencia} já cadastrada — não será duplicada.`);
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
      if (v.fornecedor && !s.suppliers.some((x) => normalize(x.name) === normalize(v.fornecedor))) r.warnings.push(`Fornecedor “${v.fornecedor}” será cadastrado.`);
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
      if (p && wh && s.lots.some((l) => l.productId === p.id && l.warehouseId === wh.id && l.sourceType === "LEGACY"))
        r.errors.push("Já existe saldo legado deste SKU neste depósito — não duplicado.");
      if (!v.custo_unitario) r.warnings.push("Custo desconhecido: capital e recuperação ficarão N/D.");
      if (!v.data_recebimento) r.warnings.push("Data desconhecida: idade ficará N/D.");
      if (v.sku && v.deposito) dupKey(r, `${v.sku.toUpperCase()}|${normalize(v.deposito)}|${v.quantidade}|${v.custo_unitario}|${v.data_recebimento}`);
    }
  }
  // compras: se qualquer linha de uma referência tem erro, a compra inteira fica bloqueada (evita compra parcial)
  if (kind === "compras") {
    const badRefs = new Set(rows.filter((r) => r.errors.length && r.values.referencia).map((r) => r.values.referencia));
    for (const r of rows) if (!r.errors.length && badRefs.has(r.values.referencia)) r.errors.push("Outra linha desta referência tem erro — compra não importada parcialmente.");
    // cabeçalho consistente por referência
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

/** Grava somente as linhas válidas (revalidando sobre o estado atual). */
export function commitImport(s: MockState, preview: ImportPreview) {
  assertCan(s, "inventory:write", "Importação exige perfil de gestor ou administrador.");
  const fresh = previewImport(
    s,
    preview.kind,
    [preview.headers.join(";"), ...preview.rows.map((r) => preview.headers.map((h) => `"${(r.values[h] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n"),
  );
  const ok = fresh.rows.filter((r) => !r.errors.length);
  if (!ok.length) throw new MockError("Nenhuma linha válida para importar.");
  const whByName = new Map(s.warehouses.map((w) => [normalize(w.name), w]));
  if (preview.kind === "produtos") {
    for (const r of ok) {
      const v = r.values;
      const tracks = !v.controla_estoque || ["sim", "s", "true", "1"].includes(normalize(v.controla_estoque));
      const p: MProduct = {
        id: uid("prd"),
        sku: v.sku.toUpperCase(),
        name: v.nome,
        baseName: v.nome_base || null,
        variant: v.variante || null,
        category: v.categoria || "Geral",
        description: v.descricao || "",
        priceCents: parseBRL(v.preco)!,
        tracksStock: tracks,
        quantity: 0,
        minQuantity: tracks ? Number(v.estoque_minimo || 0) : 0,
        active: true,
      };
      s.products.push(p);
    }
  } else if (preview.kind === "compras") {
    const groups = new Map<string, ImportRow[]>();
    for (const r of ok) groups.set(r.values.referencia, [...(groups.get(r.values.referencia) ?? []), r]);
    for (const [ref, rows] of groups) {
      const v = rows[0].values;
      const sup = createSupplierMock(s, v.fornecedor);
      createPurchase(s, {
        supplierId: sup.id,
        warehouseId: whByName.get(normalize(v.deposito))!.id,
        reference: ref,
        orderedAt: parseDate(v.data_pedido)!,
        receivedAt: parseDate(v.data_recebimento ?? ""),
        items: rows.map((r) => ({ productId: s.products.find((p) => p.sku === r.values.sku.toUpperCase())!.id, quantity: Number(r.values.quantidade), unitCostCents: parseBRL(r.values.custo_unitario)! })),
        installments: [],
        payments: [],
      });
    }
  } else {
    for (const r of ok) {
      const v = r.values;
      const cost = v.custo_unitario ? parseBRL(v.custo_unitario) : null;
      const date = parseDate(v.data_recebimento ?? "");
      const known = cost != null && date != null;
      addLot(s, {
        productId: s.products.find((p) => p.sku === v.sku.toUpperCase())!.id,
        warehouseId: whByName.get(normalize(v.deposito))!.id,
        quantity: Number(v.quantidade),
        unitCostCents: cost,
        receivedAt: date,
        sourceType: known ? "IMPORT" : "LEGACY",
        reason: known ? "Saldo importado (CSV) com custo e data" : "Saldo legado importado (CSV) — dados não identificados mantidos como N/D",
        movementType: known ? "IMPORT" : "LEGACY",
      });
    }
  }
  audit(s, "importacao.csv", `Importação ${IMPORT_KINDS[preview.kind].label}`, `${ok.length} linha(s) importada(s), ${fresh.rows.length - ok.length} rejeitada(s)`);
  return { imported: ok.length, rejected: fresh.rows.length - ok.length };
}
