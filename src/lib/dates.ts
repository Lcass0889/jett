/**
 * Datas por calendário no fuso da organização (padrão America/Sao_Paulo).
 * "DateKey" = "YYYY-MM-DD" no fuso informado. Instantes são armazenados em UTC.
 */
export type DateKey = string;

export const DEFAULT_TZ = process.env.APP_TIMEZONE || "America/Sao_Paulo";

const keyFormatters = new Map<string, Intl.DateTimeFormat>();
function keyFormatter(tz: string) {
  let f = keyFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    keyFormatters.set(tz, f);
  }
  return f;
}

export function dateKey(d: Date, tz = DEFAULT_TZ): DateKey {
  return keyFormatter(tz).format(d);
}

export function todayKey(tz = DEFAULT_TZ, now = new Date()): DateKey {
  return dateKey(now, tz);
}

export function isDateKey(s: unknown): s is DateKey {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

function keyToUtcMidnight(k: DateKey): number {
  return Date.parse(`${k}T00:00:00Z`);
}

/** Dias corridos de a até b (b − a). */
export function daysBetween(a: DateKey, b: DateKey): number {
  return Math.round((keyToUtcMidnight(b) - keyToUtcMidnight(a)) / 86_400_000);
}

export function addDays(k: DateKey, n: number): DateKey {
  return new Date(keyToUtcMidnight(k) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Instante que representa o meio-dia local aproximado de uma data (usado para registros de data sem hora). */
export function keyToDate(k: DateKey): Date {
  return new Date(`${k}T15:00:00Z`); // 12:00 em America/Sao_Paulo (UTC−3)
}

/** Fim do dia (23:59:59.999) da data no fuso, como instante UTC. */
export function endOfDay(k: DateKey, tz = DEFAULT_TZ): Date {
  return new Date(startOfDay(addDays(k, 1), tz).getTime() - 1);
}

/** Início do dia (00:00) da data no fuso, como instante UTC. */
export function startOfDay(k: DateKey, tz = DEFAULT_TZ): Date {
  // calcula o deslocamento do fuso para aquela data
  const guess = new Date(`${k}T00:00:00Z`);
  const offsetMin = tzOffsetMinutes(guess, tz);
  return new Date(guess.getTime() - offsetMin * 60_000);
}

function tzOffsetMinutes(d: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - d.getTime()) / 60_000);
}

const dtFmt = new Map<string, Intl.DateTimeFormat>();
export function formatDate(d: Date | string | null | undefined, tz = DEFAULT_TZ): string {
  if (!d) return "—";
  const date = typeof d === "string" ? (isDateKey(d) ? keyToDate(d) : new Date(d)) : d;
  const k = `d:${tz}`;
  if (!dtFmt.has(k)) dtFmt.set(k, new Intl.DateTimeFormat("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" }));
  return dtFmt.get(k)!.format(date);
}

export function formatDateTime(d: Date | string | null | undefined, tz = DEFAULT_TZ): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  const k = `dt:${tz}`;
  if (!dtFmt.has(k))
    dtFmt.set(
      k,
      new Intl.DateTimeFormat("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }),
    );
  return dtFmt.get(k)!.format(date);
}

export function formatDays(n: number | null | undefined): string {
  if (n === null || n === undefined) return "N/D";
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${Math.abs(n) === 1 ? "dia" : "dias"}`;
}
