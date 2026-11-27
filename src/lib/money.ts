/** Utilitários monetários. Todos os valores trafegam em centavos inteiros. */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return "N/D";
  return brl.format(cents / 100);
}

/** Converte "1.234,56", "1234.56", "R$ 10" em centavos. Retorna null se inválido. */
export function parseBRL(input: string | number): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : null;
  let s = input.trim().replace(/R\$\s?/i, "").replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function assertCents(value: number, label = "valor"): number {
  if (!Number.isInteger(value)) throw new Error(`${label} deve estar em centavos inteiros`);
  return value;
}

/**
 * Rateio determinístico por maior resto (Hamilton). Conserva o total exato em centavos.
 * Empates de resto são resolvidos pelo índice (ordem estável).
 */
export function allocateProportional(total: number, weights: number[]): number[] {
  assertCents(total, "total");
  if (weights.length === 0) return [];
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sumW <= 0) {
    // sem pesos válidos: tudo no primeiro item para conservar centavos
    return weights.map((_, i) => (i === 0 ? total : 0));
  }
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = weights.map((w) => (abs * Math.max(0, w)) / sumW);
  const floors = raw.map((r) => Math.floor(r));
  let rest = abs - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) floors[order[k].i] += 1;
  return floors.map((v) => v * sign);
}

export function pct(numerator: number, denominator: number): number | null {
  if (!denominator) return null;
  return numerator / denominator;
}

export function formatPct(ratio: number | null | undefined, digits = 0): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "N/D";
  return `${(ratio * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

/** Pontos-base (0..10000+) para percentual formatado. */
export function formatBp(bp: number | null | undefined, digits = 0): string {
  if (bp === null || bp === undefined) return "N/D";
  return formatPct(bp / 10000, digits);
}
