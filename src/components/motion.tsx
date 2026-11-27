"use client";

/**
 * Movimento da demonstração. Personalidade "corporativa": curto (150–400 ms),
 * desaceleração no fim, sem quique, nada decorativo em loop.
 * Tudo respeita "reduzir movimento" do sistema operacional.
 */
import { useRef, useState, type ReactNode, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

const EASE = "power3.out"; // aproximação de cubic-bezier(0.2, 0, 0, 1)
const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/**
 * Rede de segurança: se o navegador não entregar quadros (aba em segundo plano, captura de tela),
 * termina a animação no estado final em vez de deixar conteúdo escondido ou número antigo.
 */
function finishLate(anim: gsap.core.Animation, ms: number) {
  const t = setTimeout(() => {
    if (anim.progress() < 1) anim.progress(1);
  }, ms);
  return () => clearTimeout(t);
}

/** Valor que conta do número anterior até o novo quando o filtro muda (não anima na primeira pintura). */
export function Count({ value, fmt, render }: { value: number; fmt: (n: number) => string; render?: (text: string) => ReactNode }) {
  const prev = useRef(value);
  // valor intermediário só enquanto conta; fora disso mostra o valor real
  const [shown, setShown] = useState<number | null>(null);
  useGSAP(
    () => {
      const from = prev.current;
      prev.current = value;
      if (from === value) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const o = { v: from };
        setShown(from);
        const tw = gsap.to(o, {
          v: value,
          duration: 0.4,
          ease: EASE,
          onUpdate: () => setShown(Math.round(o.v)),
          onComplete: () => setShown(null),
        });
        const stop = finishLate(tw, 600);
        return () => {
          stop();
          setShown(null);
        };
      });
      return () => mm.revert();
    },
    { dependencies: [value] },
  );
  const text = fmt(shown ?? value);
  return <>{render ? render(text) : text}</>;
}

/**
 * Entrada da faixa de boas-vindas: uma vez por sessão do navegador.
 * Marque os elementos com data-anim="hello" (texto) e data-anim="item" (lista "Para hoje").
 */
export function useHeroEntrance(scope: RefObject<HTMLElement | null>, key = "xiters-demo-hero") {
  useGSAP(
    () => {
      let seen = false;
      try {
        seen = sessionStorage.getItem(key) === "1";
      } catch {}
      if (seen) return;
      const mark = () => {
        try {
          sessionStorage.setItem(key, "1");
        } catch {}
      };
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const root = scope.current;
        if (!root) return;
        const hello = gsap.utils.toArray<HTMLElement>("[data-anim='hello']", root);
        const items = gsap.utils.toArray<HTMLElement>("[data-anim='item']", root);
        // estado inicial explícito (antes da primeira pintura), depois a entrada
        gsap.set(hello, { y: 8, autoAlpha: 0 });
        gsap.set(items, { y: 6, autoAlpha: 0 });
        const tl = gsap
          .timeline({ defaults: { ease: EASE }, onComplete: mark })
          .to(hello, { y: 0, autoAlpha: 1, duration: 0.4, stagger: 0.06 })
          .to(items, { y: 0, autoAlpha: 1, duration: 0.35, stagger: 0.04 }, "-=0.25")
          .set([...hello, ...items], { clearProps: "transform,opacity,visibility" });
        return finishLate(tl, 1500);
      });
      return () => mm.revert();
    },
    { scope },
  );
}

export { useArrivals } from "./use-arrivals";
