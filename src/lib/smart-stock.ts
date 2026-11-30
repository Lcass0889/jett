/**
 * Estoque inteligente (função pura, sem banco): avisa o lojista ANTES de o produto acabar e quando um produto empaca.
 * Usado pelo servidor (src/server/services/smart-stock.ts); a demonstração tem a sua versão em src/mockup.
 *
 * Para cada produto com controle de estoque:
 * - Venda por dia na janela da loja (30/60/90 dias), corrigida pelos dias em que o produto ficou zerado.
 * - Tempo de chegada: mediana entre pedido e recebimento nas compras anteriores; sem histórico, o padrão da loja.
 * - Ponto de compra = venda por dia × (tempo de chegada + folga). Os produtos curva A ganham folga 50% maior.
 * - Quantidade sugerida = o que cobre chegada + folga + o período de compra, menos o saldo e o que já está a caminho.
 * - Pouca venda (menos de 3 na janela) usa o estoque mínimo cadastrado; menos de 8 mostra "aprendendo" e uma faixa maior.
 * - Confiança no saldo: produto que vendia com ritmo e parou de repente, com saldo, vai para "conferir" antes de empacar.
 * - Empacado pelo ritmo do produto: o maior entre o limite da loja e 3 vezes o intervalo normal entre vendas.
 * - Urgente (aviso na hora): acabou algo que vende, ou vai faltar mesmo comprando hoje.
 *
 * O Jett nunca fala com fornecedor (nem rascunho, nem anotação para ele): só ajuda o lojista a ver e decidir.
 */
import { formatBRL } from "./money";
import { addDays, daysBetween, type DateKey } from "./dates";

export type SmartSettings = {
  /** Folga de segurança em dias além do tempo de chegada. */
  safetyDays: number;
  /** Cada compra cobre quantos dias de venda. */
  buyForDays: number;
  /** Tempo de chegada quando ainda não há compra recebida no Jett. */
  defaultLeadDays: number;
};
export const SMART_DEFAULTS: SmartSettings = { safetyDays: 7, buyForDays: 30, defaultLeadDays: 7 };
export const LEARNING_DAYS = 14;

export type SmartStatus = "CONFERIR" | "ACABOU" | "COMPRAR_AGORA" | "COMPRAR_SEMANA" | "A_CAMINHO" | "OK" | "EMPACADO" | "EXCESSO" | "POUCA_VENDA";
export type Confidence = "ALTA" | "MEDIA" | "BAIXA";
export type Abc = "A" | "B" | "C" | "-";
export type StuckAction = "PROMOCAO" | "KIT" | "CLIENTES" | "VITRINE";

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

export const STUCK_ACTION_INFO: Record<StuckAction, { label: string; hint: string }> = {
  PROMOCAO: { label: "Fazer promoção", hint: "Baixar o preço por um tempo. O Jett sugere o desconto pelo tempo parado." },
  KIT: { label: "Montar kit", hint: "Juntar com um produto que vende bem, para o parado sair junto." },
  CLIENTES: { label: "Oferecer a quem compra parecido", hint: "Clientes que compraram da mesma categoria e aceitaram receber novidades." },
  VITRINE: { label: "Mudar o destaque", hint: "Pôr na vitrine, perto do caixa ou no topo da loja virtual, com foto melhor." },
};

export type FeedbackReason = "NAO_VENDO_MAIS" | "ENCOMENDA" | "EPOCA_FRACA" | "SALDO_ERRADO" | "CONTA_ERRADA";
export const FEEDBACK_INFO: Record<FeedbackReason, { label: string; effect: string }> = {
  NAO_VENDO_MAIS: { label: "Não vendo mais este produto", effect: "Não avisa mais sobre ele." },
  ENCOMENDA: { label: "Vendo só por encomenda", effect: "Não avisa mais sobre ele; a falta é normal." },
  EPOCA_FRACA: { label: "É época fraca, volta depois", effect: "Fica quieto por 30 dias." },
  SALDO_ERRADO: { label: "O número do estoque está errado", effect: "Abre a contagem para corrigir." },
  CONTA_ERRADA: { label: "A conta não faz sentido", effect: "Fica quieto por 7 dias e a equipe Jett revisa." },
};

export const COUNT_REASONS = ["Venda sem registro (WhatsApp, Instagram, balcão)", "Perda ou furto", "Avaria", "Uso na loja ou brinde", "Troca com cliente", "Entrada sem registro", "Erro de contagem anterior"] as const;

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

// ------------------------------------------------------------------ entrada e saída

export type SmartProduct = { id: string; sku: string; name: string; variant: string | null; category: string; priceCents: number; quantity: number; minQuantity: number };
export type SmartMetric = { balance: number; unitsSoldWindow: number; daysWithoutSale: number | null; neverSold: boolean; stagnantCapitalCents: number; capitalCents: number; oldestAgeDays: number | null; flags: string };
export type SmartOrdered = { qty: number; eta: DateKey; at: string; by: string };
export type SmartWatch = { countedOn: DateKey | null; notifiedStatus: string | null; snoozedUntil: DateKey | null; muted: boolean; ordered: SmartOrdered | null };

export type SmartInput = {
  ref: DateKey;
  windowDays: number;
  noSaleDays: number;
  settings: SmartSettings;
  products: SmartProduct[];
  metrics: Map<string, SmartMetric>;
  /** Dias distintos com venda de cada produto, em ordem crescente. */
  saleDays: Map<string, DateKey[]>;
  abc: Map<string, Abc>;
  /** Último dia com saída de estoque (para contar os dias zerado). */
  lastOutDay: Map<string, DateKey>;
  /** Último dia com entrada de compra (encerra o "já comprei"). */
  lastReceiptDay: Map<string, DateKey>;
  /** Última compra de cada produto: fornecedor (só para o tempo de chegada) e custo. */
  lastBuy: Map<string, { supplierId: string; unitCostCents: number }>;
  /** Tempo de chegada de cada fornecedor (mediana em dias). */
  leadTimes: Map<string, number>;
  watches: Map<string, SmartWatch>;
};

export type SmartRow = {
  product: SmartProduct;
  status: SmartStatus;
  abc: Abc;
  perDay: number;
  daysLeft: number | null;
  rangeText: string | null;
  learning: boolean;
  salesInWindow: number;
  pattern: string;
  avgGapDays: number | null;
  confidence: Confidence;
  confidenceWhy: string;
  countedOn: DateKey | null;
  urgent: boolean;
  orderBy: DateKey | null;
  leadDays: number;
  leadFromHistory: boolean;
  safetyDays: number;
  suggestQty: number;
  unitCostCents: number | null;
  lostPerDayCents: number;
  outDays: number;
  ordered: SmartOrdered | null;
  stuckCents: number;
  capitalCents: number;
  daysWithoutSale: number | null;
  neverSold: boolean;
  oldestAgeDays: number | null;
  why: string;
  actions: StuckAction[];
  snoozedUntil: DateKey | null;
  muted: boolean;
  notifiedStatus: string | null;
};

// ------------------------------------------------------------------ ajudantes

export const dayWord = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;
export const brShort = (k: string) => k.split("-").reverse().join("/");

export function median(xs: number[]) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
}

/** Curva ABC pela receita: A = 80% da receita, B = os 15% seguintes, C = o resto. */
export function abcFromRevenue(rev: Map<string, number>): Map<string, Abc> {
  const total = [...rev.values()].reduce((a, b) => a + b, 0);
  const out = new Map<string, Abc>();
  let acc = 0;
  for (const [id, v] of [...rev.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])) {
    const before = acc / (total || 1);
    acc += v;
    out.set(id, before < 0.8 ? "A" : before < 0.95 ? "B" : "C");
  }
  return out;
}

function rangeOf(min: number, max: number): string {
  const a = Math.max(0, Math.floor(min));
  const b = Math.max(a, Math.ceil(max));
  if (b <= 0) return "hoje";
  if (a > 90) return "em mais de 90 dias";
  if (b > 90) return `em ${a} dias ou mais`;
  if (a === b) return `em ${dayWord(a)}`;
  return `em ${a} a ${b} dias`;
}

/** Preço de promoção terminado em ,90 (sem passar do desconto escolhido). */
export function promoPrice(priceCents: number, pct: number) {
  const raw = Math.round((priceCents * (100 - pct)) / 100);
  const base = Math.floor(raw / 100) * 100 + 90;
  const v = base <= raw ? base : base - 100;
  return v > 0 ? v : raw;
}

/** Desconto sugerido pelo tempo parado: quanto mais tempo, maior. */
export function suggestedMarkdownPct(r: Pick<SmartRow, "daysWithoutSale" | "oldestAgeDays">) {
  const d = r.daysWithoutSale ?? r.oldestAgeDays ?? 0;
  return d >= 120 ? 30 : d >= 90 ? 20 : d >= 60 ? 15 : 10;
}

export const perDayText = (n: number) => (n >= 1 ? `${n.toFixed(1).replace(".", ",")} por dia` : n > 0 ? `${String(Math.round(n * 7 * 10) / 10).replace(".", ",")} por semana` : "sem venda recente");

// ------------------------------------------------------------------ cálculo

export function computeSmartRows(i: SmartInput): SmartRow[] {
  const { ref, settings: cfg } = i;
  const W = i.windowDays;
  return i.products.map((p): SmartRow => {
    const m = i.metrics.get(p.id) ?? null;
    const w = i.watches.get(p.id) ?? null;
    const balance = m?.balance ?? p.quantity;
    const units = m?.unitsSoldWindow ?? 0;
    const buy = i.lastBuy.get(p.id) ?? null;
    const leadFromHistory = !!buy && i.leadTimes.has(buy.supplierId);
    const leadDays = leadFromHistory ? i.leadTimes.get(buy!.supplierId)! : cfg.defaultLeadDays;
    const abc = i.abc.get(p.id) ?? "-";
    const safetyDays = abc === "A" ? Math.round(cfg.safetyDays * 1.5) : cfg.safetyDays;

    // dias zerado dentro da janela: sem estoque não há venda, então a média é corrigida
    let outDays = 0;
    if (balance <= 0) {
      const z = i.lastOutDay.get(p.id);
      outDays = z ? Math.min(W - 1, Math.max(0, daysBetween(z, ref))) : 0;
    }
    const effDays = Math.max(W - outDays, 7);
    const perDay = units > 0 ? units / effDays : 0;
    const daysLeft = balance <= 0 ? 0 : perDay > 0 ? balance / perDay : null;
    const runOutOn = daysLeft != null ? addDays(ref, Math.floor(daysLeft)) : null;
    // faixa provável (cerca de 80%): com poucas vendas, a faixa abre
    let range: [number, number] | null = null;
    if (balance <= 0) range = [0, 0];
    else if (units > 0) {
      const hi = (units + 1.28 * Math.sqrt(units)) / effDays;
      const lo = Math.max(units - 1.28 * Math.sqrt(units), 0.5) / effDays;
      range = [balance / hi, balance / lo];
    }
    const rangeText = range ? (balance <= 0 ? "já acabou" : `acaba ${rangeOf(range[0], range[1])}`) : null;

    // padrão real de venda
    const sd = i.saleDays.get(p.id) ?? [];
    const last = sd[sd.length - 1] ?? null;
    const in90 = sd.filter((d) => d >= addDays(ref, -89)).length;
    const recent = last ? sd.filter((d) => d >= addDays(last, -179)) : [];
    const avgGapDays = recent.length >= 4 ? daysBetween(recent[0], last!) / (recent.length - 1) : null;
    const dws = m?.daysWithoutSale ?? (last ? daysBetween(last, ref) : null);
    const learning = units < 8;
    const pattern = !sd.length
      ? "Nenhuma venda registrada ainda."
      : `${in90 ? `Vendeu em ${dayWord(in90)} nos últimos 90 dias` : "Nenhuma venda nos últimos 90 dias"}; a última venda foi ${daysBetween(last!, ref) === 0 ? "hoje" : `há ${dayWord(daysBetween(last!, ref))}`}.`;

    // confiança no saldo
    const countedOn = w?.countedOn ?? null;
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

    // "já comprei": vale até 3 dias depois da chegada prevista, ou até entrar uma compra
    const o = w?.ordered ?? null;
    const receivedAfter = o ? (i.lastReceiptDay.get(p.id) ?? "") >= o.at.slice(0, 10) : false;
    const ordered = o && o.eta >= addDays(ref, -3) && !receivedAfter ? o : null;
    const onOrder = ordered?.qty ?? 0;
    const fewSales = units < 3;
    const reorderPoint = fewSales ? p.minQuantity : Math.ceil(perDay * (leadDays + safetyDays));
    const target = fewSales ? Math.max(p.minQuantity * 2, p.minQuantity + 1) : Math.ceil(perDay * (leadDays + safetyDays + cfg.buyForDays));
    const suggestQty = Math.max(0, target - balance - onOrder);

    const stuckCents = m?.stagnantCapitalCents ?? 0;
    const stuckAfter = Math.max(i.noSaleDays, avgGapDays != null ? Math.ceil(3 * avgGapDays) : 0);
    const stuck = balance > 0 && dws != null && dws >= stuckAfter;
    const excess = balance > 0 && !!m?.flags.includes("EXCESSO_COBERTURA");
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
    const urgent = (status === "ACABOU" && perDay > 0) || (status === "COMPRAR_AGORA" && !fewSales && willMiss);

    let why = "";
    if (status === "CONFERIR") why = `${confidenceWhy} Antes de comprar ou fazer promoção, confira na loja.`;
    else if (status === "ACABOU") why = perDay > 0 ? `Acabou há ${dayWord(outDays)}. Vendia ${perDayText(perDay)}: cerca de ${formatBRL(lostPerDayCents)} por dia sem vender.` : `Acabou. O mínimo cadastrado é ${p.minQuantity}.`;
    else if (status === "COMPRAR_AGORA")
      why = fewSales
        ? `Restam ${balance} un., no mínimo cadastrado (${p.minQuantity}).`
        : willMiss
          ? `Restam ${balance} un. e ${rangeText}. Suas compras deste produto levam ${dayWord(leadDays)} para chegar: mesmo comprando hoje, pode faltar alguns dias.`
          : `Restam ${balance} un. e ${rangeText}. Suas compras levam ${dayWord(leadDays)} para chegar e a folga é de ${dayWord(safetyDays)}: comprando agora, chega antes de faltar.`;
    else if (status === "COMPRAR_SEMANA") why = `Restam ${balance} un. e ${rangeText}. Ainda dá tempo, mas vale comprar nos próximos dias (as compras levam ${dayWord(leadDays)} para chegar).`;
    else if (status === "A_CAMINHO") why = `Você marcou que já comprou ${ordered!.qty} un.; previsão de chegada ${brShort(ordered!.eta)}.`;
    else if (status === "EMPACADO")
      why = `${m?.neverSold ? `Nunca vendeu desde que entrou, há ${dayWord(dws!)}` : `Sem vender há ${dayWord(dws!)}${avgGapDays != null ? ` (antes vendia a cada ${dayWord(Math.max(1, Math.round(avgGapDays)))})` : ""}`}: ${balance} un.${countedAfterStop ? ` Conferido na loja em ${brShort(countedOn!)}.` : ""}`;
    else if (status === "EXCESSO") why = `Com a venda atual, o saldo de ${balance} un. ${rangeText ?? "dura muito tempo"}.`;
    else if (status === "POUCA_VENDA") why = "Ainda sem vendas registradas para calcular a previsão. Usa o estoque mínimo.";
    else why = rangeText ? `Restam ${balance} un. e ${rangeText}.` : "Sem venda recente, mas sem dinheiro parado.";

    return {
      product: { ...p, quantity: balance },
      status,
      abc,
      perDay,
      daysLeft,
      rangeText,
      learning,
      salesInWindow: units,
      pattern,
      avgGapDays,
      confidence,
      confidenceWhy,
      countedOn,
      urgent,
      orderBy: runOutOn ? (addDays(runOutOn, -(leadDays + safetyDays)) < ref ? ref : addDays(runOutOn, -(leadDays + safetyDays))) : null,
      leadDays,
      leadFromHistory,
      safetyDays,
      suggestQty,
      unitCostCents: buy?.unitCostCents ?? null,
      lostPerDayCents,
      outDays,
      ordered,
      stuckCents,
      capitalCents: m?.capitalCents ?? 0,
      daysWithoutSale: dws,
      neverSold: !!m?.neverSold,
      oldestAgeDays: m?.oldestAgeDays ?? null,
      why,
      actions: status === "EMPACADO" || status === "EXCESSO" ? ["PROMOCAO", "KIT", "CLIENTES", "VITRINE"] : [],
      snoozedUntil: w?.snoozedUntil && w.snoozedUntil >= ref ? w.snoozedUntil : null,
      muted: !!w?.muted,
      notifiedStatus: w?.notifiedStatus ?? null,
    };
  });
}

/** O que precisa de atenção agora (sem os adiados e os silenciados), na ordem do aviso. */
export function smartGroups(all: SmartRow[]) {
  const rows = all.filter((r) => !r.snoozedUntil && !r.muted);
  const by = (st: SmartStatus) => rows.filter((r) => r.status === st);
  const urgency = (a: SmartRow, b: SmartRow) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || b.lostPerDayCents - a.lostPerDayCents;
  const out = by("ACABOU").sort((a, b) => b.lostPerDayCents - a.lostPerDayCents);
  const now = by("COMPRAR_AGORA").sort(urgency);
  const week = by("COMPRAR_SEMANA").sort(urgency);
  const stuck = by("EMPACADO").sort((a, b) => b.stuckCents - a.stuckCents || (b.daysWithoutSale ?? 0) - (a.daysWithoutSale ?? 0));
  const check = by("CONFERIR").sort((a, b) => b.capitalCents - a.capitalCents);
  const urgent = rows.filter((r) => r.urgent);
  return {
    check,
    urgent,
    /** Urgentes ainda não avisados neste episódio. */
    fresh: urgent.filter((r) => r.notifiedStatus !== r.status),
    healthy: rows.filter((r) => r.status === "OK").length,
    out,
    now,
    week,
    stuck,
    excess: by("EXCESSO"),
    coming: by("A_CAMINHO"),
    quiet: all.filter((r) => r.snoozedUntil || r.muted),
    lostPerDayCents: out.reduce((t, r) => t + r.lostPerDayCents, 0),
    stuckCents: stuck.reduce((t, r) => t + r.stuckCents, 0),
    count: check.length + out.length + now.length + week.length + stuck.length,
  };
}
export type SmartGroups = ReturnType<typeof smartGroups>;

/** Datas fortes do varejo nos próximos 75 dias. */
export function upcomingDates(ref: DateKey) {
  const y = Number(ref.slice(0, 4));
  const secondSunday = (year: number, month: number) => {
    const d = new Date(Date.UTC(year, month - 1, 1));
    const first = (7 - d.getUTCDay()) % 7;
    return `${year}-${String(month).padStart(2, "0")}-${String(1 + first + 7).padStart(2, "0")}`;
  };
  const blackFriday = (year: number) => {
    const d = new Date(Date.UTC(year, 10, 30));
    while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  const list: { name: string; on: string }[] = [];
  for (const yy of [y, y + 1])
    list.push(
      { name: "Volta às aulas", on: `${yy}-02-01` },
      { name: "Dia das Mães", on: secondSunday(yy, 5) },
      { name: "Dia dos Namorados", on: `${yy}-06-12` },
      { name: "Dia dos Pais", on: secondSunday(yy, 8) },
      { name: "Dia das Crianças", on: `${yy}-10-12` },
      { name: "Black Friday", on: blackFriday(yy) },
      { name: "Natal", on: `${yy}-12-25` },
    );
  return list.filter((d) => d.on >= ref && daysBetween(ref, d.on) <= 75).sort((a, b) => a.on.localeCompare(b.on)).map((d) => ({ ...d, inDays: daysBetween(ref, d.on) }));
}
