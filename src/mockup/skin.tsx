"use client";

import { createContext, useContext, type ReactNode } from "react";
import { setMockBase } from "./base";

/** Qual acabamento está aberto: o atual ("base"), o da skill unslop, o das skills impeccable + Emil Kowalski ou a identidade Jett (azul). */
export type Skin = "base" | "unslop" | "impeccable" | "jett";
const SkinCtx = createContext<Skin>("base");

export const useSkin = () => useContext(SkinCtx);

/**
 * Assinatura do acabamento unslop: valor em reais com os centavos menores e elevados,
 * como na etiqueta de preço ("R$ 10.624" + ",00" pequeno). Outros textos passam como estão.
 */
export function priceTag(text: string): ReactNode {
  const m = /^(.*\d)(,\d{2})$/.exec(text);
  if (!m || !text.includes("R$")) return text;
  return (
    <>
      {m[1]}
      <span className="price-cents">{m[2]}</span>
    </>
  );
}

/** Define a base dos links e o acabamento antes de desenhar as telas. */
export function MockRoute({ base, skin, children }: { base: string; skin: Skin; children: ReactNode }) {
  setMockBase(base);
  return <SkinCtx.Provider value={skin}>{children}</SkinCtx.Provider>;
}
