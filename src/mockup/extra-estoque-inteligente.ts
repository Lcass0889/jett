/**
 * Estoque inteligente da demonstração: avisa o lojista ANTES de o produto acabar e quando um produto empaca.
 *
 * Para cada produto com controle de estoque:
 * - Velocidade de venda dos últimos 30 dias, corrigida pelos dias em que o produto ficou sem estoque
 *   (sem estoque não há venda, e a média sem correção sairia baixa demais).
 * - Prazo do fornecedor: mediana entre pedido e recebimento nas compras anteriores; sem histórico, o prazo padrão.
 * - Ponto de compra = venda por dia × (prazo do fornecedor + folga de segurança). Abaixo dele, "Comprar agora".
 * - Quantidade sugerida = o que cobre prazo + folga + o período de compra escolhido, menos o saldo e o que já está a caminho.
 * - Produto com pouca venda para prever usa o estoque mínimo cadastrado.
 * - Empacado: sem vender há X dias (ou lote antigo) com dinheiro parado, com ações sugeridas.
 * - Curva ABC pela receita de 90 dias: os produtos A ganham folga maior, porque faltar custa mais.
 *
 * O Jett nunca fala com fornecedor (nem rascunho, nem anotação para ele): só ajuda o lojista a ver e decidir.
 * Quando o lojista conta que já fez o pedido, isso fica só no Jett, para o aviso parar até a data prevista.
 * Promoção (preço para o cliente) passa por Aprovações.
 * O estado fica em `state.smartStock`, criado sob demanda.
 */
import type { MProduct, MockState } from "./types";
import { B } from "./base";
import { MockError, adjustStock, assertCan, audit, confirmOrder, createOrder, notify, nowIso, requestApproval, today } from "./logic";
import { inventory } from "./selectors";
import { formatBRL } from "@/lib/money";
import { addDays, dateKey, daysBetween } from "@/lib/dates";
import type { ProductMetricRow } from "@/lib/stock-engine";

const fail = (msg: string): never => {
  throw new MockError(msg);
};

// ------------------------------------------------------------------ estado e ajustes

export type SmartSettings = {
  /** Folga de segurança em dias além do prazo do fornecedor. */
  safetyDays: number;
  /** Comprar para quantos dias de venda (o intervalo até a próxima compra). */
  buyForDays: number;
  /** Prazo usado quando o fornecedor ainda não tem compra recebida no Jett. */
  defaultLeadDays: number;
};
export type MSmartOrder = { qty: number; at: string; eta: string; by: string };
export type MSmartPromo = { productId: string; fromCents: number; toCents: number; startedAt: string; endsOn: string; by: string };
export type FeedbackReason = "NAO_VENDO_MAIS" | "ENCOMENDA" | "EPOCA_FRACA" | "SALDO_ERRADO" | "CONTA_ERRADA";
export type MSmartFeedback = { productId: string; reason: FeedbackReason; at: string; by: string };
export type MSmartStock = {
  settings: SmartSettings;
  /** Último dia em que alguém conferiu (contou) o produto. */
  counted?: Record<string, string>;
  /** Aviso imediato já mandado neste episódio (produto → situação avisada). Volta a avisar só se piorar ou depois de resolvido. */
  notified?: Record<string, SmartStatus>;
  /** "Isso está errado": guardado para a equipe Jett medir quais avisos irritam. */
  feedback?: MSmartFeedback[];
  /** Dia em que a loja começou a usar o estoque inteligente: os primeiros 14 dias são de aprendizado. */
  startedOn?: string | null;
  /** Produto: adiado até esta data (inclusive). */
  snoozed: Record<string, string>;
  /** Produtos que a equipe pediu para não avisar mais. */
  muted: string[];
  /** Reposição pedida pelo Jett e ainda não recebida. */
  ordered: Record<string, MSmartOrder>;
  promos: MSmartPromo[];
};

export const SMART_DEFAULTS: SmartSettings = { safetyDays: 7, buyForDays: 30, defaultLeadDays: 7 };

type WithSmart = MockState & { smartStock?: MSmartStock };
const blank = (): MSmartStock => ({ settings: { ...SMART_DEFAULTS }, snoozed: {}, muted: [], ordered: {}, promos: [] });

export function readSmart(s: MockState): MSmartStock {
  return (s as WithSmart).smartStock ?? EMPTY;
}
const EMPTY = blank();

/** Antes de qualquer mudança: o cálculo guardado deste estado deixa de valer (a mudança acontece na mesma cópia). */
function ensure(s: MockState): MSmartStock {
  cache.delete(s);
  const w = s as WithSmart;
  if (!w.smartStock) w.smartStock = blank();
  expirePromos(s, w.smartStock);
  return w.smartStock;
}

/** Promoção que passou da data de fim: o preço original volta (se ninguém mudou o preço no meio). */
function expirePromos(s: MockState, st: MSmartStock) {
  const ref = today(s);
  for (const pr of st.promos.filter((x) => x.endsOn < ref)) {
    const p = s.products.find((x) => x.id === pr.productId);
    if (p && p.priceCents === pr.toCents) p.priceCents = pr.fromCents;
    if (p) storeLog(s, `Promoção de ${p.name} terminou: preço de volta a ${formatBRL(pr.fromCents)} na loja.`);
  }
  st.promos = st.promos.filter((x) => x.endsOn >= ref);
}

// ------------------------------------------------------------------ cálculo

export type SmartStatus = "CONFERIR" | "ACABOU" | "COMPRAR_AGORA" | "COMPRAR_SEMANA" | "A_CAMINHO" | "OK" | "EMPACADO" | "EXCESSO" | "POUCA_VENDA";
export type Confidence = "ALTA" | "MEDIA" | "BAIXA";
export type Abc = "A" | "B" | "C" | "-";

export const STATUS_INFO: Record<SmartStatus, { label: string; tone: "danger" | "warning" | "info" | "success" | "neutral" }> = {
  CONFERIR: { label: "Saldo para conferir", tone: "warning" },
  ACABOU: { label: "Acabou", tone: "danger" },
  COMPRAR_AGORA: { label: "Comprar agora", tone: "danger" },
  COMPRAR_SEMANA: { label: "Comprar esta semana", tone: "warning" },
  A_CAMINHO: { label: "Reposição a caminho", tone: "info" },
  OK: { label: "Em dia", tone: "success" },
  EMPACADO: { label: "Empacado", tone: "warning" },
  EXCESSO: { label: "Estoque demais", tone: "info" },
  POUCA_VENDA: { label: "Pouca venda para prever", tone: "neutral" },
};

export type StuckAction = "PROMOCAO" | "KIT" | "CLIENTES" | "VITRINE";

export type SmartRow = {
  product: MProduct;
  metric: ProductMetricRow | null;
  status: SmartStatus;
  abc: Abc;
  /** Unidades vendidas por dia (corrigida pelos dias sem estoque). */
  perDay: number;
  daysLeft: number | null;
  /** Faixa provável de dias até acabar (a venda varia; quanto menos vendas, maior a faixa). */
  daysRange: [number, number] | null;
  /** "acaba em 4 a 7 dias" (ou "hoje", "mais de 90 dias"). */
  rangeText: string | null;
  /** Poucas vendas para confiar na conta: mostra o padrão real em vez de média. */
  learning: boolean;
  salesInWindow: number;
  /** Padrão real de venda em uma frase ("vendeu 5 nos últimos 90 dias; a última há 12 dias"). */
  pattern: string;
  /** Intervalo médio entre dias com venda (null sem histórico suficiente). */
  avgGapDays: number | null;
  confidence: Confidence;
  confidenceWhy: string;
  countedOn: string | null;
  /** Aviso imediato só para o que não pode esperar o resumo do dia. */
  urgent: boolean;
  runOutOn: string | null;
  /** Último dia para pedir e a reposição chegar antes de acabar, com a folga (hoje, se já passou). */
  orderBy: string | null;
  leadDays: number;
  leadFromHistory: boolean;
  safetyDays: number;
  supplierId: string | null;
  supplierName: string | null;
  reorderPoint: number;
  suggestQty: number;
  unitCostCents: number | null;
  suggestCostCents: number | null;
  /** Venda perdida por dia enquanto estiver sem estoque (preço × venda por dia). */
  lostPerDayCents: number;
  outDays: number;
  lostSoFarCents: number;
  ordered: MSmartOrder | null;
  stuckCents: number;
  daysWithoutSale: number | null;
  neverSold: boolean;
  oldestAgeDays: number | null;
  /** Frase curta do motivo, para a lista e o e-mail. */
  why: string;
  actions: StuckAction[];
  snoozedUntil: string | null;
  muted: boolean;
  promo: MSmartPromo | null;
};

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
};

/** Prazo de entrega de cada fornecedor (mediana de pedido → recebimento). */
export function leadTimes(s: MockState) {
  const out = new Map<string, number>();
  for (const sup of s.suppliers) {
    const m = median(s.purchases.filter((p) => p.supplierId === sup.id && p.receivedAt).map((p) => Math.max(0, daysBetween(p.orderedAt, p.receivedAt!))));
    if (m != null) out.set(sup.id, Math.max(1, m));
  }
  return out;
}

/** Curva ABC pela receita líquida de 90 dias: A = 80% da receita, B = os 15% seguintes, C = o resto. */
function abcClasses(s: MockState): Map<string, Abc> {
  const ref = today(s);
  const tz = s.org.timezone;
  const from = addDays(ref, -89);
  const rev = new Map<string, number>();
  for (const o of s.orders) {
    if (o.status !== "CONFIRMED" || !o.confirmedAt) continue;
    const d = dateKey(new Date(o.confirmedAt), tz);
    if (d < from || d > ref) continue;
    for (const it of o.items) rev.set(it.productId, (rev.get(it.productId) ?? 0) + it.quantity * it.unitPriceCents);
  }
  const total = [...rev.values()].reduce((a, b) => a + b, 0);
  const out = new Map<string, Abc>();
  let acc = 0;
  for (const [id, v] of [...rev.entries()].sort((a, b) => b[1] - a[1])) {
    const before = acc / (total || 1);
    acc += v;
    out.set(id, before < 0.8 ? "A" : before < 0.95 ? "B" : "C");
  }
  return out;
}

/** Último dia em que o saldo do produto foi a zero (para contar os dias sem estoque). */
function zeroSince(s: MockState, productId: string): string | null {
  const tz = s.org.timezone;
  const out = s.movements.filter((m) => m.productId === productId && m.quantityDelta < 0).sort((a, b) => b.at.localeCompare(a.at))[0];
  return out ? dateKey(new Date(out.at), tz) : null;
}

const cache = new WeakMap<MockState, SmartRow[]>();

export function smartStock(s: MockState): SmartRow[] {
  let v = cache.get(s);
  if (!v) cache.set(s, (v = compute(s)));
  return v;
}

/** Dias (distintos) com venda de cada produto, do mais antigo ao mais recente. */
function saleDays(s: MockState): Map<string, string[]> {
  const ref = today(s);
  const tz = s.org.timezone;
  const out = new Map<string, Set<string>>();
  for (const o of s.orders) {
    if (o.status !== "CONFIRMED" || !o.confirmedAt) continue;
    const d = dateKey(new Date(o.confirmedAt), tz);
    if (d > ref) continue;
    for (const it of o.items) {
      let set = out.get(it.productId);
      if (!set) out.set(it.productId, (set = new Set()));
      set.add(d);
    }
  }
  return new Map([...out.entries()].map(([k, v]) => [k, [...v].sort()]));
}

const dayWord = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;
const brShort = (k: string) => k.split("-").reverse().join("/");

function rangeOf(min: number, max: number): string {
  const a = Math.max(0, Math.floor(min));
  const b = Math.max(a, Math.ceil(max));
  if (b <= 0) return "hoje";
  if (a > 90) return "em mais de 90 dias";
  if (b > 90) return `em ${a} dias ou mais`;
  if (a === b) return `em ${dayWord(a)}`;
  return `em ${a} a ${b} dias`;
}

function compute(s: MockState): SmartRow[] {
  const inv = inventory(s);
  const ref = inv.ref;
  const st = readSmart(s);
  const cfg = st.settings;
  const W = s.settings.inventory.salesWindowDays;
  const noSale = s.settings.inventory.noSaleDays;
  const leads = leadTimes(s);
  const abc = abcClasses(s);
  const days = saleDays(s);
  const metrics = new Map(inv.products.filter((p) => p.warehouseKey === "ALL").map((p) => [p.productId, p]));

  return s.products
    .filter((p) => p.active && p.tracksStock)
    .map((p): SmartRow => {
      const m = metrics.get(p.id) ?? null;
      const balance = m?.balance ?? p.quantity;
      const units = m?.unitsSoldWindow ?? 0;
      // último fornecedor e último custo deste produto (só para a conta interna; o Jett não fala com fornecedor)
      const lastBuy = [...s.purchases].filter((pu) => pu.items.some((i) => i.productId === p.id)).sort((a, b) => b.orderedAt.localeCompare(a.orderedAt))[0];
      const supplierId = lastBuy?.supplierId ?? null;
      const supplierName = s.suppliers.find((x) => x.id === supplierId)?.name ?? null;
      const unitCostCents = lastBuy?.items.find((i) => i.productId === p.id)?.unitCostCents ?? null;
      const leadFromHistory = !!supplierId && leads.has(supplierId);
      const leadDays = leadFromHistory ? leads.get(supplierId!)! : cfg.defaultLeadDays;
      const cls = abc.get(p.id) ?? "-";
      const safetyDays = cls === "A" ? Math.round(cfg.safetyDays * 1.5) : cfg.safetyDays;

      // dias sem estoque dentro da janela: sem estoque não há venda, então a média é corrigida
      let outDays = 0;
      if (balance <= 0) {
        const z = zeroSince(s, p.id);
        outDays = z ? Math.min(W - 1, Math.max(0, daysBetween(z, ref))) : 0;
      }
      const effDays = Math.max(W - outDays, 7);
      const perDay = units > 0 ? units / effDays : 0;
      const daysLeft = balance <= 0 ? 0 : perDay > 0 ? balance / perDay : null;
      const runOutOn = daysLeft != null ? addDays(ref, Math.floor(daysLeft)) : null;
      // faixa: a venda de um mês varia; com poucas vendas a faixa abre (aprox. 80% de chance de cair dentro)
      let daysRange: [number, number] | null = null;
      if (balance <= 0) daysRange = [0, 0];
      else if (units > 0) {
        const hi = (units + 1.28 * Math.sqrt(units)) / effDays;
        const lo = Math.max(units - 1.28 * Math.sqrt(units), 0.5) / effDays;
        daysRange = [balance / hi, balance / lo];
      }
      const rangeText = daysRange ? (balance <= 0 ? "já acabou" : `acaba ${rangeOf(daysRange[0], daysRange[1])}`) : null;

      // padrão real de venda
      const sd = days.get(p.id) ?? [];
      const last = sd[sd.length - 1] ?? null;
      const in90 = sd.filter((d) => d >= addDays(ref, -89)).length;
      const recent = sd.filter((d) => last && d >= addDays(last, -179));
      const avgGapDays = recent.length >= 4 ? daysBetween(recent[0], last!) / (recent.length - 1) : null;
      const dws = m?.daysWithoutSale ?? (last ? daysBetween(last, ref) : null);
      const learning = units < 8;
      const pattern = !sd.length
        ? "Nenhuma venda registrada ainda."
        : `${in90 ? `Vendeu em ${dayWord(in90)} nos últimos 90 dias` : "Nenhuma venda nos últimos 90 dias"}; a última venda foi ${daysBetween(last!, ref) === 0 ? "hoje" : `há ${dayWord(daysBetween(last!, ref))}`}.`;

      // confiança no saldo: produto que vendia com ritmo e parou de repente, com saldo, pode não estar na prateleira
      const countedOn = st.counted?.[p.id] ?? null;
      const countedAfterStop = !!countedOn && !!last && countedOn >= last;
      const silent = balance > 0 && avgGapDays != null && dws != null && dws > Math.max(3 * avgGapDays, 7) && !countedAfterStop;
      let confidence: Confidence;
      let confidenceWhy: string;
      if (balance < 0) {
        confidence = "BAIXA";
        confidenceWhy = "O saldo está negativo: alguma entrada ou saída não foi registrada.";
      } else if (silent) {
        confidence = "BAIXA";
        confidenceWhy = `Vendia a cada ${dayWord(Math.max(1, Math.round(avgGapDays!)))} e não vende há ${dayWord(dws!)}, mas o sistema mostra ${balance} un. Pode ter saído sem registro.`;
      } else if (countedOn && daysBetween(countedOn, ref) <= 30) {
        confidence = "ALTA";
        confidenceWhy = `Conferido em ${brShort(countedOn)}.`;
      } else {
        confidence = "MEDIA";
        confidenceWhy = countedOn ? `Conferido pela última vez em ${brShort(countedOn)}.` : "Nunca conferido no Jett: o número vem das vendas e entradas registradas.";
      }

      const orderedRaw = st.ordered[p.id] ?? null;
      const ordered = orderedRaw && orderedRaw.eta >= addDays(ref, -3) ? orderedRaw : null;
      const onOrder = ordered?.qty ?? 0;
      const fewSales = units < 3; // menos de 3 vendas em 30 dias: pouco para prever
      const reorderPoint = fewSales ? p.minQuantity : Math.ceil(perDay * (leadDays + safetyDays));
      const target = fewSales ? Math.max(p.minQuantity * 2, p.minQuantity + 1) : Math.ceil(perDay * (leadDays + safetyDays + cfg.buyForDays));
      const suggestQty = Math.max(0, target - balance - onOrder);

      const stuckCents = m?.stagnantCapitalCents ?? 0;
      // empacado pelo ritmo do próprio produto: o maior entre o limite da loja e 3 vezes o intervalo normal
      const stuckAfter = Math.max(noSale, avgGapDays != null ? Math.ceil(3 * avgGapDays) : 0);
      const stuck = balance > 0 && dws != null && dws >= stuckAfter;
      const excess = balance > 0 && m?.flags.includes("EXCESSO_COBERTURA");
      const lostPerDayCents = Math.round(perDay * p.priceCents);

      let status: SmartStatus;
      if (confidence === "BAIXA") status = "CONFERIR";
      else if (balance <= 0 && (units > 0 || p.minQuantity > 0)) status = ordered ? "A_CAMINHO" : "ACABOU";
      else if (stuck) status = "EMPACADO";
      else if (balance <= reorderPoint && (units > 0 || p.minQuantity > 0)) status = ordered ? "A_CAMINHO" : "COMPRAR_AGORA";
      else if (!fewSales && daysLeft != null && daysLeft <= leadDays + safetyDays + 7) status = ordered ? "A_CAMINHO" : "COMPRAR_SEMANA";
      else if (excess) status = "EXCESSO";
      else if (fewSales && units === 0 && dws == null) status = "POUCA_VENDA";
      else status = "OK";

      const willMiss = daysLeft != null && daysLeft < leadDays;
      // urgente: acabou algo que vende, ou vai faltar mesmo comprando hoje
      const urgent = (status === "ACABOU" && perDay > 0) || (status === "COMPRAR_AGORA" && !fewSales && willMiss);

      let why = "";
      if (status === "CONFERIR") why = `${confidenceWhy} Antes de comprar ou fazer promoção, confira na loja.`;
      else if (status === "ACABOU") why = perDay > 0 ? `Acabou há ${dayWord(outDays)}. Vendia ${perDay.toFixed(1).replace(".", ",")} por dia: cerca de ${formatBRL(lostPerDayCents)} por dia sem vender.` : `Acabou. O mínimo cadastrado é ${p.minQuantity}.`;
      else if (status === "COMPRAR_AGORA")
        why = fewSales
          ? `Restam ${balance} un., no mínimo cadastrado (${p.minQuantity}).`
          : willMiss
            ? `Restam ${balance} un. e ${rangeText}. Suas compras deste produto levam ${dayWord(leadDays)} para chegar: mesmo comprando hoje, pode faltar alguns dias.`
            : `Restam ${balance} un. e ${rangeText}. Suas compras levam ${dayWord(leadDays)} para chegar e a folga é de ${dayWord(safetyDays)}: comprando agora, chega antes de faltar.`;
      else if (status === "COMPRAR_SEMANA") why = `Restam ${balance} un. e ${rangeText}. Ainda dá tempo, mas vale comprar nos próximos dias (as compras levam ${dayWord(leadDays)} para chegar).`;
      else if (status === "A_CAMINHO") why = `Você marcou que já comprou ${ordered!.qty} un.; previsão de chegada ${brShort(ordered!.eta)}.`;
      else if (status === "EMPACADO")
        why = `${m?.neverSold ? `Nunca vendeu desde que entrou, há ${dayWord(dws!)}` : `Sem vender há ${dayWord(dws!)}${avgGapDays != null ? ` (antes vendia a cada ${dayWord(Math.max(1, Math.round(avgGapDays)))})` : ""}`}: ${balance} un.${stuckCents ? `, ${formatBRL(stuckCents)} parados a custo` : ""}.${countedAfterStop ? ` Conferido na loja em ${brShort(countedOn!)}.` : ""}`;
      else if (status === "EXCESSO") why = `Com a venda atual, o saldo de ${balance} un. ${rangeText ?? "dura muito tempo"}.`;
      else if (status === "POUCA_VENDA") why = "Ainda sem vendas registradas para calcular a previsão. Usa o estoque mínimo.";
      else why = rangeText ? `Restam ${balance} un. e ${rangeText}.` : "Sem venda recente, mas sem dinheiro parado.";

      const actions: StuckAction[] = status === "EMPACADO" || status === "EXCESSO" ? ["PROMOCAO", "KIT", "CLIENTES", "VITRINE"] : [];
      const snoozedUntil = st.snoozed[p.id] && st.snoozed[p.id] >= ref ? st.snoozed[p.id] : null;
      return {
        product: p,
        metric: m,
        status,
        abc: cls,
        perDay,
        daysLeft,
        daysRange,
        rangeText,
        learning,
        salesInWindow: units,
        pattern,
        avgGapDays,
        confidence,
        confidenceWhy,
        countedOn,
        urgent,
        runOutOn,
        orderBy: runOutOn ? (addDays(runOutOn, -(leadDays + safetyDays)) < ref ? ref : addDays(runOutOn, -(leadDays + safetyDays))) : null,
        leadDays,
        leadFromHistory,
        safetyDays,
        supplierId,
        supplierName,
        reorderPoint,
        suggestQty,
        unitCostCents,
        suggestCostCents: unitCostCents != null ? unitCostCents * suggestQty : null,
        lostPerDayCents,
        outDays,
        lostSoFarCents: status === "ACABOU" ? lostPerDayCents * outDays : 0,
        ordered,
        stuckCents,
        daysWithoutSale: dws,
        neverSold: !!m?.neverSold,
        oldestAgeDays: m?.oldestAgeDays ?? null,
        why,
        actions,
        snoozedUntil,
        muted: st.muted.includes(p.id),
        promo: st.promos.find((x) => x.productId === p.id) ?? null,
      };
    });
}

/** O que precisa de atenção agora (sem os adiados e os silenciados), na ordem do aviso. */
export function smartAlerts(s: MockState) {
  const rows = smartStock(s).filter((r) => !r.snoozedUntil && !r.muted);
  const by = (st: SmartStatus) => rows.filter((r) => r.status === st);
  const urgency = (a: SmartRow, b: SmartRow) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || b.lostPerDayCents - a.lostPerDayCents;
  const out = by("ACABOU").sort((a, b) => b.lostPerDayCents - a.lostPerDayCents);
  const now = by("COMPRAR_AGORA").sort(urgency);
  const week = by("COMPRAR_SEMANA").sort(urgency);
  const stuck = by("EMPACADO").sort((a, b) => b.stuckCents - a.stuckCents || (b.daysWithoutSale ?? 0) - (a.daysWithoutSale ?? 0));
  const excess = by("EXCESSO");
  const check = by("CONFERIR").sort((a, b) => (b.metric?.capitalCents ?? 0) - (a.metric?.capitalCents ?? 0));
  const notified = readSmart(s).notified ?? {};
  const urgent = rows.filter((r) => r.urgent);
  return {
    check,
    urgent,
    /** Urgentes que ainda não foram avisados neste episódio: são as "novidades". */
    fresh: urgent.filter((r) => notified[r.product.id] !== r.status),
    healthy: rows.filter((r) => r.status === "OK").length,
    out,
    now,
    week,
    stuck,
    excess,
    coming: by("A_CAMINHO"),
    quiet: smartStock(s).filter((r) => r.snoozedUntil || r.muted),
    lostPerDayCents: out.reduce((t, r) => t + r.lostPerDayCents, 0),
    stuckCents: stuck.reduce((t, r) => t + r.stuckCents, 0),
    buyCents: [...out, ...now].reduce((t, r) => t + (r.suggestCostCents ?? 0), 0),
    count: check.length + out.length + now.length + week.length + stuck.length,
  };
}

// ------------------------------------------------------------------ ações sugeridas para o empacado

export const STUCK_ACTION_INFO: Record<StuckAction, { label: string; hint: string }> = {
  PROMOCAO: { label: "Fazer promoção", hint: "Baixa o preço por um tempo, na loja virtual também. Vai para Aprovações antes de mudar." },
  KIT: { label: "Montar kit", hint: "Junta com um produto que vende bem, para o parado sair junto." },
  CLIENTES: { label: "Oferecer a quem compra parecido", hint: "Mensagem para clientes que compraram da mesma categoria e aceitaram receber novidades." },
  VITRINE: { label: "Mudar o destaque", hint: "Pôr na vitrine, na entrada da loja ou no topo da loja virtual, com foto melhor." },
};

/** Preço da promoção terminado em ,90 (sem passar do desconto escolhido). */
export function promoPrice(priceCents: number, pct: number) {
  const raw = Math.round((priceCents * (100 - pct)) / 100);
  const base = Math.floor(raw / 100) * 100 + 90;
  const v = base <= raw ? base : base - 100;
  return v > 0 ? v : raw;
}

/** Desconto sugerido pelo tempo parado: quanto mais tempo, maior. A pessoa pode mudar antes de aprovar. */
export function suggestedMarkdownPct(r: SmartRow) {
  const d = r.daysWithoutSale ?? r.oldestAgeDays ?? 0;
  return d >= 120 ? 30 : d >= 90 ? 20 : d >= 60 ? 15 : 10;
}

/** Produto que vende bem na mesma categoria (para o kit). */
export function kitPartner(s: MockState, r: SmartRow) {
  const rows = smartStock(s).filter((x) => x.product.id !== r.product.id && x.perDay > 0 && x.product.quantity > 0);
  const best = [...rows].sort((a, b) => b.perDay - a.perDay);
  // da mesma categoria só se vender de verdade (pelo menos 2 por semana); senão, o mais vendido da loja
  return best.find((x) => x.product.category === r.product.category && x.perDay >= 0.3) ?? best[0] ?? null;
}

/** Clientes que compraram da mesma categoria e aceitaram receber novidades. */
export function similarBuyers(s: MockState, r: SmartRow) {
  const cat = new Set(s.products.filter((p) => p.category === r.product.category).map((p) => p.id));
  const ids = new Set(s.orders.filter((o) => o.status === "CONFIRMED" && o.customerId && o.items.some((i) => cat.has(i.productId) && i.productId !== r.product.id)).map((o) => o.customerId!));
  return s.customers.filter((c) => ids.has(c.id) && c.email && c.marketingAllowed);
}

// ------------------------------------------------------------------ ações

const storeName = (s: MockState) => s.settings.company.displayName || s.org.name;
const brDate = (k: string) => k.split("-").reverse().join("/");
const userName = (s: MockState) => s.users.find((u) => u.id === s.currentUserId)?.name ?? "Equipe";

function row(s: MockState, productId: string) {
  return smartStock(s).find((r) => r.product.id === productId) ?? fail("Produto não encontrado no estoque.");
}

/** "Já comprei": registro só do lojista, dentro do Jett, para o aviso parar até a chegada prevista. Ninguém de fora recebe nada. */
export function markOrdered(s: MockState, productId: string, qty: number, etaDays: number) {
  assertCan(s, "inventory:write", "Somente gestor ou administrador registra compra.");
  if (!Number.isInteger(qty) || qty <= 0) fail("Informe uma quantidade maior que zero.");
  if (!Number.isInteger(etaDays) || etaDays < 0 || etaDays > 120) fail("Informe em quantos dias a compra deve chegar.");
  const r = row(s, productId);
  const eta = addDays(today(s), etaDays);
  ensure(s).ordered[r.product.id] = { qty, at: nowIso(), eta, by: userName(s) };
  audit(s, "estoque.compra_marcada", r.product.name, `${qty} un., chegada prevista ${brDate(eta)}`);
  return `Anotado: ${qty} un. a caminho. O aviso volta se não chegar até ${brDate(addDays(eta, 3))}.`;
}

/** Recebeu (ou desistiu): tira o "a caminho". */
export function clearRestock(s: MockState, productId: string) {
  assertCan(s, "inventory:write");
  delete ensure(s).ordered[productId];
}

/** Promoção: sempre passa por Aprovações; só depois o preço muda (na loja virtual também, se estiver ligada). */
export function proposePromo(s: MockState, productId: string, pct: number, days: number) {
  assertCan(s, "inventory:write", "Somente gestor ou administrador propõe promoção.");
  if (!(pct >= 5 && pct <= 60)) fail("O desconto da promoção deve ficar entre 5% e 60%.");
  const r = row(s, productId);
  const p = r.product;
  if (r.promo) fail("Este produto já está em promoção.");
  if (s.approvals.some((a) => a.actionType === "PROMOCAO_ESTOQUE" && a.state === "PENDENTE" && a.payload.productId === p.id)) fail("Já existe uma promoção deste produto esperando aprovação.");
  const toCents = promoPrice(p.priceCents, pct);
  const below = r.unitCostCents != null && toCents < r.unitCostCents;
  const endsOn = addDays(today(s), days);
  requestApproval(s, {
    actionType: "PROMOCAO_ESTOQUE",
    summary: `Promoção de ${p.name}: de ${formatBRL(p.priceCents)} por ${formatBRL(toCents)} (${pct}%) até ${brDate(endsOn)}`,
    payload: { productId: p.id, fromCents: p.priceCents, toCents, endsOn, pct },
    reason: `Estoque inteligente: ${r.why}${below ? ` Atenção: o preço da promoção fica abaixo do custo (${formatBRL(r.unitCostCents!)}).` : ""}`,
    requestedByType: "USER",
  });
  audit(s, "estoque.promocao_proposta", p.name, `${pct}% por ${days} dias`);
  return "Promoção enviada para Aprovações. O preço só muda depois de aprovado.";
}

/** Chamado por reviewApproval quando a promoção é aprovada. */
export function applyPromo(s: MockState, payload: Record<string, unknown>) {
  const p = s.products.find((x) => x.id === payload.productId) ?? fail("Produto não encontrado.");
  const fromCents = Number(payload.fromCents);
  const toCents = Number(payload.toCents);
  if (p.priceCents !== fromCents) fail(`O preço mudou desde o pedido (agora ${formatBRL(p.priceCents)}). Peça a promoção de novo.`);
  const st = ensure(s);
  st.promos = st.promos.filter((x) => x.productId !== p.id);
  st.promos.push({ productId: p.id, fromCents, toCents, startedAt: nowIso(), endsOn: String(payload.endsOn), by: userName(s) });
  p.priceCents = toCents;
  storeLog(s, `Preço de ${p.name} atualizado na loja: ${formatBRL(toCents)} (promoção até ${brDate(String(payload.endsOn))}).`);
  return `Promoção ligada: ${p.name} por ${formatBRL(toCents)} até ${brDate(String(payload.endsOn))}. Depois disso, volta para ${formatBRL(fromCents)}.`;
}

/** Encerra a promoção e devolve o preço original (o Jett faz isso sozinho na data de fim). */
export function endPromo(s: MockState, productId: string) {
  assertCan(s, "inventory:write");
  const st = ensure(s);
  const promo = st.promos.find((x) => x.productId === productId) ?? fail("Promoção não encontrada.");
  const p = s.products.find((x) => x.id === productId);
  if (p && p.priceCents === promo.toCents) p.priceCents = promo.fromCents;
  st.promos = st.promos.filter((x) => x.productId !== productId);
  if (p) storeLog(s, `Promoção de ${p.name} encerrada: preço de volta a ${formatBRL(promo.fromCents)} na loja.`);
  audit(s, "estoque.promocao_fim", p?.name ?? productId, "Preço original de volta");
}

/** Oferta para clientes que compram parecido: rascunho de e-mail em Aprovações, só para quem aceitou novidades. */
export function offerToBuyers(s: MockState, productId: string) {
  assertCan(s, "inventory:write");
  const r = row(s, productId);
  const people = similarBuyers(s, r);
  if (!people.length) fail("Nenhum cliente que compra dessa categoria aceitou receber novidades.");
  requestApproval(s, {
    actionType: "OFERTA_PARADO",
    summary: `Oferecer ${r.product.name} a ${people.length} cliente${people.length === 1 ? "" : "s"} que compra${people.length === 1 ? "" : "m"} ${r.product.category}`,
    payload: { productId, customers: people.map((c) => c.id), text: `Olá! Chegou para você o ${r.product.name}, que combina com o que você costuma comprar na ${storeName(s)}. Se quiser saber mais, é só responder.` },
    reason: `Estoque inteligente: ${r.why} Só vai para quem aceitou receber novidades.`,
    requestedByType: "USER",
  });
  return `Mensagem para ${people.length} cliente${people.length === 1 ? "" : "s"} em Aprovações.`;
}

export function snooze(s: MockState, productId: string, days: number) {
  ensure(s).snoozed[productId] = addDays(today(s), days);
  const p = s.products.find((x) => x.id === productId);
  audit(s, "estoque.adiar_aviso", p?.name ?? productId, `${days} dias`);
}

export function setMuted(s: MockState, productId: string, muted: boolean) {
  assertCan(s, "settings:write", "Somente gestor ou administrador silencia avisos.");
  const st = ensure(s);
  st.muted = muted ? [...new Set([...st.muted, productId])] : st.muted.filter((x) => x !== productId);
  delete st.snoozed[productId];
}

export function setSmartSettings(s: MockState, next: Partial<SmartSettings>) {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera o estoque inteligente.");
  const st = ensure(s);
  st.settings = { ...st.settings, ...next };
  audit(s, "estoque.ajustes", "Estoque inteligente", `folga ${st.settings.safetyDays} dias; comprar para ${st.settings.buyForDays} dias; prazo padrão ${st.settings.defaultLeadDays} dias`);
}

function storeLog(s: MockState, detail: string) {
  const l = s.storeLink;
  if (!l || !l.options.catalog) return;
  l.log.unshift({ id: `slg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: nowIso(), kind: "CATALOGO", ok: true, detail, href: `${B}/inventario?tab=avisos` });
  if (l.log.length > 120) l.log.length = 120;
}

/** Modo aprendizado: nos primeiros 14 dias da loja no estoque inteligente, nada de aviso imediato; só o resumo do dia. */
export function learningUntil(s: MockState): string | null {
  const start = readSmart(s).startedOn;
  if (!start) return null;
  const until = addDays(start, 14);
  return until > today(s) ? until : null;
}

export function setLearningStart(s: MockState, on: string | null) {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera o estoque inteligente.");
  ensure(s).startedOn = on;
}

/** Depósito com mais unidades deste produto (para baixar) ou o primeiro (para entrar). */
function warehouseFor(s: MockState, productId: string, out: boolean) {
  if (!out) return s.warehouses[0]?.id ?? fail("Nenhum depósito cadastrado.");
  const by = new Map<string, number>();
  for (const l of s.lots) if (l.productId === productId && l.quantityRemaining > 0) by.set(l.warehouseId, (by.get(l.warehouseId) ?? 0) + l.quantityRemaining);
  return [...by.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fail("Este produto não tem saldo em nenhum depósito.");
}

export const COUNT_REASONS = ["Venda sem registro (WhatsApp, Instagram, balcão)", "Perda ou furto", "Avaria", "Uso na loja ou brinde", "Troca com cliente", "Entrada sem registro", "Erro de contagem anterior"] as const;

/**
 * Contagem às cegas: a pessoa diz quantos tem na prateleira, sem ver o número do sistema.
 * A diferença vira ajuste com motivo e o produto fica "conferido hoje".
 */
export function countProduct(s: MockState, productId: string, counted: number, reason: string) {
  assertCan(s, "inventory:write", "Somente gestor ou administrador ajusta o estoque.");
  if (!Number.isInteger(counted) || counted < 0) fail("Informe quantas unidades você contou (0 ou mais).");
  const p = s.products.find((x) => x.id === productId) ?? fail("Produto não encontrado.");
  const st = ensure(s);
  const before = p.quantity;
  let delta = counted - before;
  const why = `Contagem: ${reason || "diferença na conferência"}`;
  if (delta > 0) adjustStock(s, { productId, warehouseId: warehouseFor(s, productId, false), delta, reason: why, unitCostCents: null });
  while (delta < 0) {
    const w = warehouseFor(s, productId, true);
    const inW = s.lots.filter((l) => l.productId === productId && l.warehouseId === w).reduce((t, l) => t + l.quantityRemaining, 0);
    const take = Math.min(-delta, inW);
    adjustStock(s, { productId, warehouseId: w, delta: -take, reason: why });
    delta += take;
  }
  st.counted = { ...(st.counted ?? {}), [productId]: today(s) };
  audit(s, "estoque.contagem", p.name, `Contado: ${counted} un. (o sistema tinha ${before})${counted !== before && reason ? ` — ${reason}` : ""}`);
  return counted === before ? `Conferido: ${counted} un., igual ao sistema. O produto agora tem confiança alta.` : `Conferido: ${counted} un. (o sistema tinha ${before}). Saldo corrigido${reason ? ` com o motivo “${reason}”` : ""}.`;
}

export const OUT_KINDS = {
  WHATSAPP: { label: "Venda no WhatsApp", sale: true, channel: "WHATSAPP" },
  INSTAGRAM: { label: "Venda no Instagram", sale: true, channel: "OUTROS" },
  BALCAO: { label: "Venda no balcão", sale: true, channel: "LOJA_FISICA" },
  PERDA: { label: "Perda ou furto", sale: false, channel: null },
  AVARIA: { label: "Avaria", sale: false, channel: null },
  USO: { label: "Uso na loja ou brinde", sale: false, channel: null },
  TROCA: { label: "Troca com cliente", sale: false, channel: null },
} as const;
export type OutKind = keyof typeof OUT_KINDS;

/** "Vendi 1": registra em segundos a venda que não passou pela loja virtual, ou a saída sem venda com motivo. */
export function quickOut(s: MockState, productId: string, qty: number, kind: OutKind) {
  if (!Number.isInteger(qty) || qty <= 0) fail("Informe a quantidade.");
  const k = OUT_KINDS[kind] ?? fail("Escolha o que aconteceu.");
  const p = s.products.find((x) => x.id === productId) ?? fail("Produto não encontrado.");
  if (qty > p.quantity) fail(`O sistema mostra só ${p.quantity} un. de ${p.name}. Se tem mais na prateleira, faça uma contagem antes.`);
  ensure(s);
  if (k.sale) {
    const { order } = createOrder(s, { customerId: null, channel: k.channel!, warehouseId: warehouseFor(s, productId, true), paymentMethod: "OUTRO", receiptTracking: "UNKNOWN", items: [{ productId, quantity: qty }], discountPct: 0 });
    confirmOrder(s, order.id);
    return `${k.label}: ${qty} un. de ${p.name} registrada (venda #${order.number}).`;
  }
  let left = qty;
  while (left > 0) {
    const w = warehouseFor(s, productId, true);
    const inW = s.lots.filter((l) => l.productId === productId && l.warehouseId === w).reduce((t, l) => t + l.quantityRemaining, 0);
    const take = Math.min(left, inW);
    adjustStock(s, { productId, warehouseId: w, delta: -take, reason: `Saída sem venda: ${k.label.toLowerCase()}` });
    left -= take;
  }
  return `${k.label}: ${qty} un. de ${p.name} baixada${qty === 1 ? "" : "s"} do estoque.`;
}

export const FEEDBACK_INFO: Record<FeedbackReason, { label: string; effect: string }> = {
  NAO_VENDO_MAIS: { label: "Não vendo mais este produto", effect: "Não avisa mais sobre ele." },
  ENCOMENDA: { label: "Vendo só por encomenda", effect: "Não avisa mais sobre ele; a falta é normal." },
  EPOCA_FRACA: { label: "É época fraca, volta depois", effect: "Fica quieto por 30 dias." },
  SALDO_ERRADO: { label: "O número do estoque está errado", effect: "Abre a contagem para corrigir." },
  CONTA_ERRADA: { label: "A conta não faz sentido", effect: "Fica quieto por 7 dias e a equipe Jett revisa." },
};

/** "Isso está errado": muda o comportamento na hora e fica registrado para a equipe Jett calibrar os avisos. */
export function markWrong(s: MockState, productId: string, reason: FeedbackReason) {
  const st = ensure(s);
  const p = s.products.find((x) => x.id === productId) ?? fail("Produto não encontrado.");
  st.feedback = [{ productId, reason, at: nowIso(), by: userName(s) }, ...(st.feedback ?? [])].slice(0, 200);
  if (reason === "NAO_VENDO_MAIS" || reason === "ENCOMENDA") st.muted = [...new Set([...st.muted, productId])];
  if (reason === "EPOCA_FRACA") st.snoozed[productId] = addDays(today(s), 30);
  if (reason === "CONTA_ERRADA") st.snoozed[productId] = addDays(today(s), 7);
  audit(s, "estoque.aviso_errado", p.name, FEEDBACK_INFO[reason].label);
  return `Anotado: ${FEEDBACK_INFO[reason].effect} Dá para desfazer em “Adiados e silenciados”.`;
}

/** Inventário para o contador: quantidade e custo por produto numa data (31/12 no fechamento do ano). */
export function inventorySnapshot(s: MockState) {
  const inv = inventory(s);
  return inv.products
    .filter((r) => r.warehouseKey === "ALL" && r.balance > 0)
    .map((r) => {
      const p = s.products.find((x) => x.id === r.productId);
      const known = r.balance - r.unknownCostUnits;
      return { sku: r.sku, name: r.productName, variant: p?.variant ?? "", quantity: r.balance, unitCostCents: known > 0 ? Math.round(r.capitalCents / known) : null, totalCents: r.capitalCents, unknownCostUnits: r.unknownCostUnits };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ------------------------------------------------------------------ aviso para a equipe (usado pela Central de automações)

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export type StockNotice = { subject: string; lines: { text: string; tone: "danger" | "warning" | "info"; href: string }[] };

const lineFor = (r: SmartRow) => ({
  text: r.status === "ACABOU" ? `${r.product.name} acabou. ${r.perDay > 0 ? `Perde cerca de ${formatBRL(r.lostPerDayCents)} por dia. ` : ""}Sugestão de compra: ${r.suggestQty} un.` : `${r.product.name}: ${lower(r.why)} Sugestão de compra: ${r.suggestQty} un.`,
  tone: "danger" as const,
  href: `${B}/inventario?tab=avisos&p=${r.product.id}`,
});

/**
 * Aviso imediato: só o urgente (acabou algo que vende, ou vai faltar mesmo comprando hoje) e só uma vez por episódio.
 * O resto ("comprar esta semana", "saldo para conferir") espera o resumo do dia.
 */
export function lowStockNotice(s: MockState): StockNotice & { later: number } {
  const a = smartAlerts(s);
  const lines = a.fresh.map(lineFor);
  const later = a.week.length + a.check.length + a.now.filter((r) => !r.urgent).length;
  return { subject: lines.length ? `${lines.length} produto${lines.length === 1 ? " precisa" : "s precisam"} de atenção hoje` : "Nada urgente no estoque", lines, later };
}

/** Manda o aviso imediato (simulação): marca o episódio como avisado; em modo aprendizado, nada sai na hora. */
export function dispatchUrgent(s: MockState): { sent: number; learning: string | null; subject: string; lines: StockNotice["lines"] } {
  const n = lowStockNotice(s);
  const until = learningUntil(s);
  const a = smartAlerts(s);
  const st = ensure(s);
  const urgentIds = new Set(a.urgent.map((r) => r.product.id));
  const notified = Object.fromEntries(Object.entries(st.notified ?? {}).filter(([id]) => urgentIds.has(id)));
  if (!until && n.lines.length) {
    for (const r of a.fresh) notified[r.product.id] = r.status;
    notify(s, "ESTOQUE_ACABANDO", n.subject, n.lines[0]?.text, `${B}/inventario?tab=avisos`);
  }
  st.notified = notified;
  return { sent: until ? 0 : n.lines.length, learning: until, subject: n.subject, lines: n.lines };
}

/** Aviso "empacado": o que não vende, quanto dinheiro está parado e a ação sugerida. */
export function stuckNotice(s: MockState): StockNotice {
  const a = smartAlerts(s);
  const lines = a.stuck.map((r) => ({ text: `${r.product.name}: ${lower(r.why)} Sugestão: ${STUCK_ACTION_INFO[r.actions[0] ?? "PROMOCAO"].label.toLowerCase()} de ${suggestedMarkdownPct(r)}%.`, tone: "warning" as const, href: `${B}/inventario?tab=avisos&p=${r.product.id}` }));
  return { subject: a.stuck.length ? `${a.stuck.length} produto${a.stuck.length === 1 ? "" : "s"} empacado${a.stuck.length === 1 ? "" : "s"}: ${formatBRL(a.stuckCents)} parados` : "Nenhum produto empacado", lines };
}

/** Sino de notificações da equipe com a lista semanal de empacados (simulação da automação). */
export function notifyStuck(s: MockState) {
  const n = stuckNotice(s);
  notify(s, "ESTOQUE_PARADO", n.subject, n.lines[0]?.text, `${B}/inventario?tab=avisos&ver=empacados`);
  return n;
}

// ------------------------------------------------------------------ calendário do varejo

/** Datas fortes do comércio nos próximos 75 dias: lembrar de comprar antes, contando o tempo que as compras levam para chegar. */
export function upcomingDates(s: MockState) {
  const ref = today(s);
  const y = Number(ref.slice(0, 4));
  const secondSunday = (year: number, month: number) => {
    const d = new Date(Date.UTC(year, month - 1, 1));
    const first = (7 - d.getUTCDay()) % 7; // primeiro domingo
    return `${year}-${String(month).padStart(2, "0")}-${String(1 + first + 7).padStart(2, "0")}`;
  };
  const blackFriday = (year: number) => {
    const d = new Date(Date.UTC(year, 10, 30));
    while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  const list: { name: string; on: string }[] = [];
  for (const yy of [y, y + 1]) {
    list.push(
      { name: "Volta às aulas", on: `${yy}-02-01` },
      { name: "Dia das Mães", on: secondSunday(yy, 5) },
      { name: "Dia dos Namorados", on: `${yy}-06-12` },
      { name: "Dia dos Pais", on: secondSunday(yy, 8) },
      { name: "Dia das Crianças", on: `${yy}-10-12` },
      { name: "Black Friday", on: blackFriday(yy) },
      { name: "Natal", on: `${yy}-12-25` },
    );
  }
  return list.filter((d) => d.on >= ref && daysBetween(ref, d.on) <= 75).sort((a, b) => a.on.localeCompare(b.on)).map((d) => ({ ...d, inDays: daysBetween(ref, d.on) }));
}
