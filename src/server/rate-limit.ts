/**
 * Limite de taxa em memória (janela deslizante simples). Vale para UMA instância do servidor, que é o modelo
 * de implantação com uma instância. Na Vercel (várias instâncias) o limite vale por instância; para um limite global, usar armazenamento compartilhado (ex.: tabela no Postgres ou Redis).
 */
const buckets = new Map<string, number[]>();

/** Registra uma ocorrência e devolve true se ainda estiver dentro do limite. */
export function hit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 50_000) buckets.clear(); // proteção de memória
  return true;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/** Somente testes. */
export function resetRateLimits() {
  buckets.clear();
}
