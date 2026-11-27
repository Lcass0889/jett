import { useState } from "react";

/**
 * Diz quais mensagens chegaram depois que a conversa foi aberta, para só essas entrarem com movimento
 * (o histórico aparece parado). Arquivo próprio e leve: pode ser usado em páginas públicas sem carregar o GSAP.
 */
export function useArrivals(key: string, ids: string[]) {
  const [base, setBase] = useState(() => ({ key, seen: new Set(ids) }));
  if (base.key !== key) setBase({ key, seen: new Set(ids) });
  return (id: string) => base.key === key && !base.seen.has(id);
}
