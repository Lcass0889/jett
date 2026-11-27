/**
 * Motor determinístico do Inventário Inteligente (função pura, sem I/O).
 * Usado pelo backend (snapshots LotMetric/ProductMetric) e pelo mockup no navegador.
 *
 * Premissas documentadas em docs/FORMULAS.md:
 * - FIFO por depósito (lotes legados sem data primeiro; depois data de recebimento).
 * - Rateio proporcional de parcelas não vinculadas por custo dos itens (maior resto, conserva centavos).
 * - Projeções lineares sob ritmo constante — estimativas, não garantias.
 */
import { allocateProportional } from "./money";
import { addDays, daysBetween, type DateKey } from "./dates";

export type EngineSettings = {
  salesWindowDays: number;
  stagnantAgeDays: number;
  noSaleDays: number;
  excessCoverageDays: number;
  highValueLotCents: number;
  dueSoonDays: number;
};

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  salesWindowDays: 30,
  stagnantAgeDays: 90,
  noSaleDays: 30,
  excessCoverageDays: 180,
  highValueLotCents: 200_000,
  dueSoonDays: 15,
};

export type EngineProduct = {
  id: string;
  sku: string;
  name: string;
  category: string;
  active: boolean;
  tracksStock: boolean;
  minQuantity: number;
  priceCents: number;
};

export type EngineLot = {
  id: string;
  productId: string;
  warehouseId: string;
  warehouseName: string;
  receivedAt: DateKey | null;
  createdAt: DateKey;
  quantityReceived: number;
  quantityRemaining: number; // saldo atual (hoje)
  quantityTransferredOut: number;
  unitCostCents: number | null;
  sourceType: string;
  purchaseId: string | null;
  purchaseItemId: string | null;
  supplierId: string | null;
  supplierName: string | null;
};

export type EnginePurchase = {
  id: string;
  items: { id: string; quantity: number; unitCostCents: number }[];
  installments: {
    id: string;
    purchaseItemId: string | null;
    dueDate: DateKey;
    amountCents: number;
    payments: { paidAt: DateKey; amountCents: number }[];
  }[];
};

export type EngineAllocation = {
  lotId: string;
  orderId: string;
  quantity: number;
  returnedQuantity: number;
  netRevenueCents: number;
  returnedRevenueCents: number;
  unitCostCents: number | null;
  soldAt: DateKey;
  reversed: boolean;
};

export type EngineOrderFinance = {
  /** total líquido do pedido (após descontos e devoluções registradas) */
  netTotalCents: number;
  /** recebimentos efetivos líquidos (com reversões registradas) até a data de referência */
  receivedCents: number;
  tracking: "TRACKED" | "UNKNOWN";
};

export type EngineMovement = { lotId: string; date: DateKey; delta: number };

export type EngineInput = {
  ref: DateKey;
  settings: EngineSettings;
  products: EngineProduct[];
  lots: EngineLot[];
  purchases: EnginePurchase[];
  allocations: EngineAllocation[];
  orders: Map<string, EngineOrderFinance>;
  /** movimentações de lotes com data > início da janela (para reconstruir saldos diários e saldos na data de referência) */
  movements: EngineMovement[];
};

export type LotMetricRow = {
  lotId: string;
  productId: string;
  sku: string;
  productName: string;
  category: string;
  warehouseId: string;
  warehouseName: string;
  supplierId: string | null;
  supplierName: string | null;
  purchaseId: string | null;
  sourceType: string;
  receivedAt: DateKey | null;
  ageDays: number | null;
  quantityRemaining: number;
  quantityReceived: number;
  unitCostCents: number | null;
  capitalCents: number | null;
  originalCostCents: number | null;
  paidFractionBp: number | null;
  paidCapitalCents: number | null;
  supplierStatus: string;
  outstandingCents: number | null;
  overdueCents: number | null;
  nextDueDate: DateKey | null;
  soldQuantity: number;
  commercialCents: number;
  commercialBp: number | null;
  financialCents: number | null;
  financialBp: number | null;
  financialStatus: string;
  depletionDays: number | null;
  depletionDate: DateKey | null;
  dueRisk: string;
  cashRisk: string;
  cashRiskNote: string;
  flags: string[];
  priorityGroup: number | null;
  priorityReason: string | null;
  missingFields: string[];
};

export type ProductMetricRow = {
  productId: string;
  warehouseKey: string; // id do depósito ou "ALL"
  sku: string;
  productName: string;
  category: string;
  active: boolean;
  supplierNames: string;
  balance: number;
  capitalCents: number;
  unknownCostUnits: number;
  lotsCount: number;
  oldestAgeDays: number | null;
  avgAgeDays: number | null;
  unknownAgeUnits: number;
  lastSaleAt: DateKey | null;
  daysWithoutSale: number | null;
  neverSold: boolean;
  unitsSoldWindow: number;
  velocity: number;
  coverageDays: number | null;
  depletionDate: DateKey | null;
  turnover: number | null;
  cogsWindowCents: number;
  historyComplete: boolean;
  nextDueDate: DateKey | null;
  supplierStatus: string;
  outstandingCents: number;
  paidCapitalCents: number;
  commercialBp: number | null;
  financialStatus: string;
  stagnantCapitalCents: number;
  riskLevel: "ALTO" | "MEDIO" | "BAIXO" | "ND";
  riskReasons: string;
  flags: string[];
  priorityGroup: number | null;
};

const fmt = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type ItemFinance = {
  costCents: number;
  dueCents: number; // parcelas atribuídas ao item
  paidCents: number; // pagamentos até a referência atribuídos ao item
  overdueCents: number;
  nextDueDate: DateKey | null;
  schedule: { dueDate: DateKey; amountCents: number }[]; // parcelas atribuídas (para risco de caixa)
  status: string;
  quantity: number;
};

/** Situação financeira por item de compra (rateio determinístico de parcelas não vinculadas). */
export function computePurchaseItemFinance(p: EnginePurchase, ref: DateKey): Map<string, ItemFinance> {
  const out = new Map<string, ItemFinance>();
  const costs = p.items.map((i) => i.quantity * i.unitCostCents);
  const purchaseTotal = costs.reduce((a, b) => a + b, 0);
  const instTotal = p.installments.reduce((a, i) => a + i.amountCents, 0);
  const divergent = p.installments.length > 0 && instTotal !== purchaseTotal;
  p.items.forEach((it, idx) =>
    out.set(it.id, { costCents: costs[idx], dueCents: 0, paidCents: 0, overdueCents: 0, nextDueDate: null, schedule: [], status: "DESCONHECIDO", quantity: it.quantity }),
  );
  if (p.installments.length === 0) return out; // sem parcelas registradas: situação desconhecida
  for (const ins of p.installments) {
    const paid = ins.payments.filter((x) => x.paidAt <= ref).reduce((a, x) => a + x.amountCents, 0);
    let amounts: number[];
    let paids: number[];
    if (ins.purchaseItemId && out.has(ins.purchaseItemId)) {
      amounts = p.items.map((i) => (i.id === ins.purchaseItemId ? ins.amountCents : 0));
      paids = p.items.map((i) => (i.id === ins.purchaseItemId ? paid : 0));
    } else {
      amounts = allocateProportional(ins.amountCents, costs);
      paids = allocateProportional(paid, costs);
    }
    p.items.forEach((it, idx) => {
      const f = out.get(it.id)!;
      if (amounts[idx] === 0 && paids[idx] === 0) return;
      f.dueCents += amounts[idx];
      f.paidCents += paids[idx];
      f.schedule.push({ dueDate: ins.dueDate, amountCents: amounts[idx] });
      const open = amounts[idx] - paids[idx];
      if (open > 0) {
        if (ins.dueDate < ref) f.overdueCents += open;
        if (!f.nextDueDate || ins.dueDate < f.nextDueDate) f.nextDueDate = ins.dueDate;
      }
    });
  }
  for (const f of out.values()) {
    if (divergent) {
      f.status = "DIVERGENTE";
      continue;
    }
    const open = f.dueCents - f.paidCents;
    if (f.dueCents === 0) f.status = "DESCONHECIDO";
    else if (open <= 0) f.status = "PAGO";
    else if (f.overdueCents > 0) f.status = "VENCIDO";
    else if (f.paidCents > 0) f.status = "PARCIAL";
    else f.status = "A_VENCER";
  }
  return out;
}

const STATUS_SEVERITY: Record<string, number> = { VENCIDO: 6, DIVERGENTE: 5, PARCIAL: 4, A_VENCER: 3, DESCONHECIDO: 2, PAGO: 1, NAO_APLICAVEL: 0 };

function fifoKey(l: EngineLot) {
  // legado sem data primeiro; depois data de recebimento; depois criação
  return `${l.receivedAt ? "1" + l.receivedAt : "0"}|${l.createdAt}|${l.id}`;
}

/** Calcula indicadores por lote e por SKU (geral e por depósito). */
export function computeStockMetrics(input: EngineInput): { lots: LotMetricRow[]; products: ProductMetricRow[] } {
  const { ref, settings } = input;
  const W = settings.salesWindowDays;
  const windowStart = addDays(ref, -W + 1); // janela inclusiva [ref−W+1, ref]

  const productById = new Map(input.products.map((p) => [p.id, p]));
  const itemFinance = new Map<string, ItemFinance>();
  for (const p of input.purchases) for (const [k, v] of computePurchaseItemFinance(p, ref)) itemFinance.set(k, v);

  // movimentos após a referência (para obter saldo na data de referência) e na janela (saldos diários)
  const movByLot = new Map<string, EngineMovement[]>();
  for (const m of input.movements) {
    const arr = movByLot.get(m.lotId) ?? [];
    arr.push(m);
    movByLot.set(m.lotId, arr);
  }

  // vendas válidas por lote (até a referência)
  const allocByLot = new Map<string, EngineAllocation[]>();
  for (const a of input.allocations) {
    if (a.reversed || a.soldAt > ref) continue;
    const arr = allocByLot.get(a.lotId) ?? [];
    arr.push(a);
    allocByLot.set(a.lotId, arr);
  }

  // lotes existentes na referência
  const lots = input.lots
    .filter((l) => !l.receivedAt || l.receivedAt <= ref)
    .map((l) => {
      const after = (movByLot.get(l.id) ?? []).filter((m) => m.date > ref).reduce((a, m) => a + m.delta, 0);
      return { ...l, remainingAtRef: Math.max(0, l.quantityRemaining - after) };
    });

  // --------- agregados por produto × escopo (depósito e ALL)
  type Scope = { productId: string; key: string; lots: typeof lots };
  const scopes = new Map<string, Scope>();
  const addScope = (productId: string, key: string, l: (typeof lots)[number]) => {
    const id = `${productId}|${key}`;
    let s = scopes.get(id);
    if (!s) scopes.set(id, (s = { productId, key, lots: [] }));
    s.lots.push(l);
  };
  for (const l of lots) {
    addScope(l.productId, l.warehouseId, l);
    addScope(l.productId, "ALL", l);
  }
  for (const p of input.products) if (p.tracksStock && !scopes.has(`${p.id}|ALL`)) scopes.set(`${p.id}|ALL`, { productId: p.id, key: "ALL", lots: [] });

  type ScopeSales = { unitsWindow: number; lastSale: DateKey | null; cogs: number; cogsUnknown: boolean; firstRecord: DateKey | null };
  const scopeSales = new Map<string, ScopeSales>();
  for (const [id, s] of scopes) {
    let unitsWindow = 0;
    let lastSale: DateKey | null = null;
    let cogs = 0;
    let cogsUnknown = false;
    let firstRecord: DateKey | null = null;
    for (const l of s.lots) {
      if (l.receivedAt && (!firstRecord || l.receivedAt < firstRecord)) firstRecord = l.receivedAt;
      for (const a of allocByLot.get(l.id) ?? []) {
        const units = a.quantity - a.returnedQuantity;
        if (units <= 0) continue;
        if (!lastSale || a.soldAt > lastSale) lastSale = a.soldAt;
        if (a.soldAt >= windowStart) {
          unitsWindow += units;
          if (a.unitCostCents == null) cogsUnknown = true;
          else cogs += units * a.unitCostCents;
        }
        if (!firstRecord || a.soldAt < firstRecord) firstRecord = a.soldAt;
      }
    }
    scopeSales.set(id, { unitsWindow, lastSale, cogs, cogsUnknown, firstRecord });
  }

  // --------- métricas por lote
  const lotRows: LotMetricRow[] = [];
  const lotsByProductWh = new Map<string, typeof lots>();
  for (const l of lots) {
    const k = `${l.productId}|${l.warehouseId}`;
    const arr = lotsByProductWh.get(k) ?? [];
    arr.push(l);
    lotsByProductWh.set(k, arr);
  }
  for (const arr of lotsByProductWh.values()) arr.sort((a, b) => fifoKey(a).localeCompare(fifoKey(b)));

  const scopeDaysWithoutSale = (productId: string, key: string) => {
    const ss = scopeSales.get(`${productId}|${key}`)!;
    if (ss.lastSale) return { days: daysBetween(ss.lastSale, ref), never: false };
    if (ss.firstRecord) return { days: daysBetween(ss.firstRecord, ref), never: true };
    return { days: null as number | null, never: true };
  };

  for (const arr of lotsByProductWh.values()) {
    let ahead = 0;
    for (const l of arr) {
      const product = productById.get(l.productId);
      if (!product) continue;
      const remaining = l.remainingAtRef;
      const ss = scopeSales.get(`${l.productId}|${l.warehouseId}`)!;
      if (remaining <= 0) continue;

      const ageDays = l.receivedAt ? daysBetween(l.receivedAt, ref) : null;
      const capital = l.unitCostCents != null ? remaining * l.unitCostCents : null;
      const originalQty = Math.max(0, l.quantityReceived - l.quantityTransferredOut);
      const originalCost = l.unitCostCents != null ? originalQty * l.unitCostCents : null;
      const missing: string[] = [];
      if (l.unitCostCents == null) missing.push("custo unitário");
      if (!l.receivedAt) missing.push("data de recebimento");

      // fornecedor
      let supplierStatus = "NAO_APLICAVEL";
      let paidFractionBp: number | null = null;
      let paidCapital: number | null = null;
      let outstanding: number | null = null;
      let overdue: number | null = null;
      let nextDue: DateKey | null = null;
      let schedule: { dueDate: DateKey; amountCents: number }[] = [];
      const fin = l.purchaseItemId ? itemFinance.get(l.purchaseItemId) : undefined;
      if (fin) {
        supplierStatus = fin.status;
        const share = fin.quantity > 0 ? originalQty / fin.quantity : 0;
        if (fin.status === "DIVERGENTE") missing.push("conciliação das parcelas com o custo da compra");
        else if (fin.status === "DESCONHECIDO") missing.push("parcelas/pagamentos do fornecedor");
        else {
          const frac = fin.costCents > 0 ? Math.min(1, Math.max(0, fin.paidCents / fin.costCents)) : 0;
          paidFractionBp = Math.round(frac * 10000);
          paidCapital = capital != null ? Math.round(capital * frac) : null;
          outstanding = Math.round((fin.dueCents - fin.paidCents) * share);
          overdue = Math.round(fin.overdueCents * share);
          nextDue = fin.nextDueDate;
          schedule = fin.schedule.map((s) => ({ dueDate: s.dueDate, amountCents: Math.round(s.amountCents * share) }));
        }
      } else if (l.sourceType === "LEGACY" || l.sourceType === "IMPORT") {
        supplierStatus = "DESCONHECIDO";
        missing.push("compra/fornecedor");
      }

      // vendas e recuperação
      let sold = 0;
      let commercial = 0;
      let financial = 0;
      let financialUnknown = false;
      for (const a of allocByLot.get(l.id) ?? []) {
        const units = a.quantity - a.returnedQuantity;
        const net = a.netRevenueCents - a.returnedRevenueCents;
        sold += Math.max(0, units);
        commercial += net;
        const o = input.orders.get(a.orderId);
        if (!o || o.tracking === "UNKNOWN") financialUnknown = true;
        else if (o.netTotalCents > 0) financial += Math.round(net * Math.min(1, Math.max(0, o.receivedCents / o.netTotalCents)));
      }
      const commercialBp = originalCost ? Math.round((commercial / originalCost) * 10000) : null;
      let financialStatus = "ND";
      let financialCents: number | null = null;
      let financialBp: number | null = null;
      if (originalCost == null || originalCost === 0) financialStatus = "ND";
      else if (financialUnknown) financialStatus = "NAO_MENSURADO";
      else {
        financialCents = financial;
        financialBp = Math.round((financial / originalCost) * 10000);
        financialStatus = financial >= originalCost ? "RECUPERADO" : financial > 0 ? "PARCIAL" : "NAO_RECUPERADO";
      }

      // previsão FIFO: considera saldo dos lotes anteriores no mesmo depósito
      const units = ss.unitsWindow;
      let depletionDays: number | null = null;
      if (units > 0) depletionDays = Math.ceil(((ahead + remaining) * W) / units);
      ahead += remaining;
      const depletionDate = depletionDays != null ? addDays(ref, depletionDays) : null;

      let dueRisk = "SEM_PARCELA";
      if (outstanding != null && outstanding > 0) {
        if ((overdue ?? 0) > 0) dueRisk = "VENCIDO";
        else if (depletionDate == null) dueRisk = "SEM_PREVISAO";
        else if (nextDue && depletionDate > nextDue) dueRisk = "GIRO_APOS_VENCIMENTO";
        else dueRisk = "OK";
      }

      // risco de caixa até cada vencimento em aberto (hipóteses explícitas)
      let cashRisk = "NAO_APLICAVEL";
      let cashRiskNote = "";
      if (outstanding != null && outstanding > 0) {
        if (financialStatus === "NAO_MENSURADO" || financialCents == null || units === 0) {
          cashRisk = "INDETERMINADO";
          cashRiskNote = units === 0 ? "Sem vendas na janela para projetar recebimentos." : "Recebimentos de clientes não mensurados.";
        } else {
          const avgPrice = sold > 0 ? commercial / sold : product.priceCents;
          let deficit = false;
          const dues = [...schedule].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
          let cumDue = 0;
          for (const d of dues) {
            cumDue += d.amountCents;
            if (d.dueDate < ref) continue;
            const days = daysBetween(ref, d.dueDate);
            const projUnits = Math.min(remaining, Math.floor((units * days) / W));
            const available = financialCents + projUnits * avgPrice;
            if (available < cumDue) deficit = true;
          }
          cashRisk = deficit ? "DEFICIT_PROJETADO" : "COBERTO_PROJETADO";
          cashRiskNote = `Hipóteses: preço médio ${fmt(Math.round(avgPrice))}/un., ritmo de ${units} un./${W} dias e recebimento à vista. Não considera saldo de caixa nem outras obrigações.`;
        }
      }

      // classificações não exclusivas
      const dws = scopeDaysWithoutSale(l.productId, l.warehouseId);
      const flags: string[] = [];
      const byAge = ageDays != null && ageDays > settings.stagnantAgeDays;
      const byNoSale = dws.days != null && dws.days >= settings.noSaleDays;
      if (byAge) flags.push("PARADO_IDADE");
      if (byNoSale) flags.push("PARADO_SEM_VENDA");
      const stagnant = byAge || byNoSale;
      if (stagnant && supplierStatus === "PAGO") flags.push("PAGO_PARADO");
      if (byAge && capital != null && capital >= settings.highValueLotCents) flags.push("ANTIGO_ALTO_VALOR");
      if (dueRisk === "GIRO_APOS_VENCIMENTO" || dueRisk === "SEM_PREVISAO") flags.push("GIRO_APOS_VENCIMENTO");
      if ((overdue ?? 0) > 0) flags.push("PARCELA_VENCIDA");
      const coverage = units > 0 ? (ahead * W) / units : null; // cobertura acumulada até este lote (FIFO)
      if (coverage != null && coverage > settings.excessCoverageDays) flags.push("EXCESSO_COBERTURA");
      if (missing.length) flags.push("DADOS_FALTANTES");

      // fila de prioridades (primeiro critério atendido)
      let priorityGroup: number | null = null;
      let reason: string | null = null;
      const dueSoon = nextDue != null && daysBetween(ref, nextDue) <= settings.dueSoonDays;
      if (flags.includes("PAGO_PARADO")) {
        priorityGroup = 1;
        reason = `Pago ao fornecedor e parado: ${remaining} un., ${capital != null ? fmt(capital) : "custo N/D"} a custo; ${byAge ? `lote com ${ageDays} dias` : ""}${byAge && byNoSale ? "; " : ""}${byNoSale ? `${dws.days} dias ${dws.never ? "sem vendas registradas" : "sem vender"}` : ""}.`;
      } else if (flags.includes("ANTIGO_ALTO_VALOR")) {
        priorityGroup = 2;
        reason = `Lote com ${ageDays} dias e ${fmt(capital!)} a custo (limite de alto valor: ${fmt(settings.highValueLotCents)}).`;
      } else if ((dueRisk === "GIRO_APOS_VENCIMENTO" || dueRisk === "SEM_PREVISAO" || dueRisk === "VENCIDO") && ((overdue ?? 0) > 0 || dueSoon)) {
        priorityGroup = 3;
        reason =
          dueRisk === "VENCIDO"
            ? `Parcela vencida com ${fmt(overdue ?? 0)} em aberto e ${remaining} un. em estoque.`
            : depletionDays == null
              ? `Sem previsão de giro e parcela em ${nextDue ? daysBetween(ref, nextDue) : "?"} dias (${fmt(outstanding ?? 0)} em aberto).`
              : `Esgotamento estimado em ${depletionDays} dias, após o vencimento em ${daysBetween(ref, nextDue!)} dias (${fmt(outstanding ?? 0)} em aberto).`;
      } else if (flags.includes("EXCESSO_COBERTURA")) {
        priorityGroup = 4;
        reason = `Cobertura estimada de ${Math.round(coverage!)} dias (limite ${settings.excessCoverageDays}).`;
      } else if (flags.includes("DADOS_FALTANTES")) {
        priorityGroup = 5;
        reason = `Faltam dados: ${missing.join(", ")}.`;
      }

      lotRows.push({
        lotId: l.id,
        productId: l.productId,
        sku: product.sku,
        productName: product.name,
        category: product.category,
        warehouseId: l.warehouseId,
        warehouseName: l.warehouseName,
        supplierId: l.supplierId,
        supplierName: l.supplierName,
        purchaseId: l.purchaseId,
        sourceType: l.sourceType,
        receivedAt: l.receivedAt,
        ageDays,
        quantityRemaining: remaining,
        quantityReceived: l.quantityReceived,
        unitCostCents: l.unitCostCents,
        capitalCents: capital,
        originalCostCents: originalCost,
        paidFractionBp,
        paidCapitalCents: paidCapital,
        supplierStatus,
        outstandingCents: outstanding,
        overdueCents: overdue,
        nextDueDate: nextDue,
        soldQuantity: sold,
        commercialCents: commercial,
        commercialBp,
        financialCents,
        financialBp,
        financialStatus,
        depletionDays,
        depletionDate,
        dueRisk,
        cashRisk,
        cashRiskNote,
        flags,
        priorityGroup,
        priorityReason: reason,
        missingFields: missing,
      });
    }
  }

  // soma dos saldos diários (unidades) de cada lote na janela — calculada uma vez por lote (O(W + m))
  const windowDays = Array.from({ length: W }, (_, d) => addDays(windowStart, d));
  const dailyCache = new Map<string, number>();
  const dailyUnitsSum = (l: (typeof lots)[number]) => {
    const hit = dailyCache.get(l.id);
    if (hit !== undefined) return hit;
    const movs = (movByLot.get(l.id) ?? []).filter((m) => m.date <= ref && m.date > windowStart).sort((a, b) => (a.date < b.date ? 1 : -1));
    // percorre os dias do fim para o início acumulando as movimentações posteriores a cada dia
    let later = 0;
    let mi = 0;
    let total = 0;
    for (let d = W - 1; d >= 0; d--) {
      const day = windowDays[d];
      while (mi < movs.length && movs[mi].date > day) later += movs[mi++].delta;
      if (l.receivedAt && l.receivedAt > day) continue;
      total += Math.max(0, l.remainingAtRef - later);
    }
    dailyCache.set(l.id, total);
    return total;
  };

  // --------- métricas por SKU × escopo
  const lotRowById = new Map(lotRows.map((r) => [r.lotId, r]));
  const productRows: ProductMetricRow[] = [];
  for (const s of scopes.values()) {
    const product = productById.get(s.productId);
    if (!product || !product.tracksStock) continue;
    const ss = scopeSales.get(`${s.productId}|${s.key}`) ?? { unitsWindow: 0, lastSale: null, cogs: 0, cogsUnknown: false, firstRecord: null };
    const rows = s.lots.map((l) => lotRowById.get(l.id)).filter(Boolean) as LotMetricRow[];
    const balance = rows.reduce((a, r) => a + r.quantityRemaining, 0);
    let capital = 0;
    let unknownCostUnits = 0;
    let ageWeighted = 0;
    let ageUnits = 0;
    let unknownAgeUnits = 0;
    let oldest: number | null = null;
    let outstanding = 0;
    let paidCapital = 0;
    let stagnantCapital = 0;
    let commercial = 0;
    let originalCost = 0;
    let nextDue: DateKey | null = null;
    let worst = "NAO_APLICAVEL";
    let finUnknown = false;
    let finAll = true;
    let finSum = 0;
    const flags = new Set<string>();
    let pg: number | null = null;
    const suppliers = new Set<string>();
    const countedItems = new Set<string>();
    for (const r of rows) {
      if (r.capitalCents != null) capital += r.capitalCents;
      else unknownCostUnits += r.quantityRemaining;
      if (r.ageDays != null) {
        ageWeighted += r.ageDays * r.quantityRemaining;
        ageUnits += r.quantityRemaining;
        oldest = oldest == null ? r.ageDays : Math.max(oldest, r.ageDays);
      } else unknownAgeUnits += r.quantityRemaining;
      if (r.supplierName) suppliers.add(r.supplierName);
      paidCapital += r.paidCapitalCents ?? 0;
      if (r.flags.includes("PARADO_IDADE") || r.flags.includes("PARADO_SEM_VENDA")) stagnantCapital += r.capitalCents ?? 0;
      commercial += r.commercialCents;
      originalCost += r.originalCostCents ?? 0;
      if (r.financialStatus === "NAO_MENSURADO") finUnknown = true;
      if (r.financialCents == null) finAll = false;
      else finSum += r.financialCents;
      if ((STATUS_SEVERITY[r.supplierStatus] ?? 0) > (STATUS_SEVERITY[worst] ?? 0)) worst = r.supplierStatus;
      const key = r.lotId;
      if (!countedItems.has(key + "|" + r.lotId)) {
        countedItems.add(key + "|" + r.lotId);
        outstanding += r.outstandingCents ?? 0;
      }
      if (r.nextDueDate && (!nextDue || r.nextDueDate < nextDue)) nextDue = r.nextDueDate;
      r.flags.forEach((f) => flags.add(f));
      if (r.priorityGroup != null) pg = pg == null ? r.priorityGroup : Math.min(pg, r.priorityGroup);
    }
    const W2 = W;
    const units = ss.unitsWindow;
    const velocity = units / W2;
    const coverage = balance === 0 ? 0 : units > 0 ? (balance * W2) / units : null;
    const depletionDays = balance === 0 ? 0 : units > 0 ? Math.ceil((balance * W2) / units) : null;
    const dws = ss.lastSale ? { days: daysBetween(ss.lastSale, ref), never: false } : ss.firstRecord ? { days: daysBetween(ss.firstRecord, ref), never: true } : { days: null, never: true };
    const historyComplete = !!ss.firstRecord && ss.firstRecord <= windowStart && unknownAgeUnits === 0 && s.lots.every((l) => l.receivedAt);
    if (!historyComplete) flags.add("HISTORICO_INCOMPLETO");
    if (product.active && balance <= product.minQuantity && s.key === "ALL") flags.add("ESTOQUE_BAIXO");
    if (balance === 0 && units > 0) flags.add("RUPTURA");

    // giro: CMV da janela / estoque médio a custo (saldos diários reconstruídos)
    let turnover: number | null = null;
    const costKnown = s.lots.every((l) => l.unitCostCents != null || l.remainingAtRef === 0);
    if (!ss.cogsUnknown && costKnown && units > 0) {
      let sumDaily = 0;
      for (const l of s.lots) {
        if (l.unitCostCents == null) continue;
        sumDaily += dailyUnitsSum(l) * l.unitCostCents;
      }
      const avgInv = sumDaily / W2;
      turnover = avgInv > 0 ? ss.cogs / avgInv : null;
    }

    if (units > 0 && product.active && balance <= Math.max(product.minQuantity, Math.ceil(velocity * 15)) && s.key === "ALL") {
      flags.add("REPOSICAO");
      if (pg == null) pg = 6;
    }
    const reasons: string[] = [];
    if (flags.has("PAGO_PARADO")) reasons.push("pago e parado");
    if (flags.has("ANTIGO_ALTO_VALOR")) reasons.push("lote antigo de alto valor");
    if (flags.has("PARCELA_VENCIDA")) reasons.push("parcela vencida");
    if (flags.has("GIRO_APOS_VENCIMENTO")) reasons.push("giro após vencimento ou sem previsão");
    if (flags.has("EXCESSO_COBERTURA")) reasons.push("excesso de cobertura");
    if (flags.has("DADOS_FALTANTES")) reasons.push("dados faltantes");
    if (flags.has("PARADO_IDADE") || flags.has("PARADO_SEM_VENDA")) reasons.push("estoque parado");
    if (flags.has("REPOSICAO")) reasons.push("reposição de item com giro");
    const riskLevel: ProductMetricRow["riskLevel"] =
      rows.length === 0 && units === 0 ? "ND" : pg != null && pg <= 3 ? "ALTO" : (pg != null && pg <= 5) || stagnantCapital > 0 ? "MEDIO" : "BAIXO";

    productRows.push({
      productId: s.productId,
      warehouseKey: s.key,
      sku: product.sku,
      productName: product.name,
      category: product.category,
      active: product.active,
      supplierNames: [...suppliers].join(", "),
      balance,
      capitalCents: capital,
      unknownCostUnits,
      lotsCount: rows.length,
      oldestAgeDays: oldest,
      avgAgeDays: ageUnits > 0 ? Math.round((ageWeighted / ageUnits) * 10) / 10 : null,
      unknownAgeUnits,
      lastSaleAt: ss.lastSale,
      daysWithoutSale: dws.days,
      neverSold: !ss.lastSale,
      unitsSoldWindow: units,
      velocity,
      coverageDays: coverage,
      depletionDate: depletionDays != null ? addDays(ref, depletionDays) : null,
      turnover,
      cogsWindowCents: ss.cogs,
      historyComplete,
      nextDueDate: nextDue,
      supplierStatus: rows.length ? worst : "NAO_APLICAVEL",
      outstandingCents: outstanding,
      paidCapitalCents: paidCapital,
      commercialBp: originalCost > 0 ? Math.round((commercial / originalCost) * 10000) : null,
      financialStatus: originalCost === 0 ? "ND" : finUnknown ? "NAO_MENSURADO" : !finAll ? "ND" : finSum >= originalCost ? "RECUPERADO" : finSum > 0 ? "PARCIAL" : "NAO_RECUPERADO",
      stagnantCapitalCents: stagnantCapital,
      riskLevel,
      riskReasons: reasons.join("; "),
      flags: [...flags],
      priorityGroup: pg,
    });
  }
  return { lots: lotRows, products: productRows };
}

// ---------------------------------------------------------------- agregações para cards e gráficos

export type InstallmentOpen = { id: string; purchaseId: string; supplierName: string; dueDate: DateKey; amountCents: number; paidCents: number; reference?: string | null };

/** Cards do inventário — somas deduplicadas por lote; um lote pode estar em várias categorias. */
export function computeInventoryCards(lots: LotMetricRow[], installments: InstallmentOpen[], products: ProductMetricRow[], ref: DateKey) {
  let capitalTotal = 0;
  let unknownCostLots = 0;
  let unknownCostUnits = 0;
  let stagnantCapital = 0;
  let paidStagnantCapital = 0;
  let stagnantLots = 0;
  for (const l of lots) {
    if (l.capitalCents == null) {
      unknownCostLots++;
      unknownCostUnits += l.quantityRemaining;
    } else capitalTotal += l.capitalCents;
    const stagnant = l.flags.includes("PARADO_IDADE") || l.flags.includes("PARADO_SEM_VENDA");
    if (stagnant) {
      stagnantLots++;
      stagnantCapital += l.capitalCents ?? 0;
      paidStagnantCapital += l.paidCapitalCents ?? 0;
    }
  }
  let dueOpen = 0;
  let overdueOpen = 0;
  for (const i of installments) {
    const open = i.amountCents - i.paidCents;
    if (open <= 0) continue;
    if (i.dueDate < ref) overdueOpen += open;
    else dueOpen += open;
  }
  const riskSkus = new Set(lots.filter((l) => l.flags.includes("GIRO_APOS_VENCIMENTO") || l.flags.includes("PARCELA_VENCIDA")).map((l) => l.productId)).size;
  return {
    capitalTotal,
    unknownCostLots,
    unknownCostUnits,
    stagnantCapital,
    stagnantLots,
    paidStagnantCapital,
    dueOpen,
    overdueOpen,
    riskSkus,
    lowTurnSkus: products.filter((p) => p.warehouseKey === "ALL" && p.balance > 0 && (p.flags.includes("PARADO_SEM_VENDA") || p.flags.includes("PARADO_IDADE"))).length,
  };
}

export const AGING_BUCKETS = ["0–30", "31–60", "61–90", "> 90", "Sem data"] as const;
export function agingBuckets(lots: LotMetricRow[]) {
  const b = AGING_BUCKETS.map((label) => ({ label, units: 0, valueCents: 0, unknownCostUnits: 0 }));
  for (const l of lots) {
    const idx = l.ageDays == null ? 4 : l.ageDays <= 30 ? 0 : l.ageDays <= 60 ? 1 : l.ageDays <= 90 ? 2 : 3;
    b[idx].units += l.quantityRemaining;
    if (l.capitalCents == null) b[idx].unknownCostUnits += l.quantityRemaining;
    else b[idx].valueCents += l.capitalCents;
  }
  return b;
}
