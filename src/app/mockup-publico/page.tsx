"use client";

import { HomeContent } from "@/components/marketing/HomeContent";

/** Página inicial do site do Jett (demonstração). No sistema real vira a página de quem não entrou. */
export default function HomePublicaPage() {
  return (
    <HomeContent
      links={{
        signup: "/mockup-publico/cadastro?plano=UNICO&ciclo=MENSAL",
        demo: "/mockup",
        plans: "/mockup-publico/planos",
        login: "/mockup-publico/entrar",
        terms: "/mockup-publico/termos",
        privacy: "/mockup-publico/privacidade",
      }}
    />
  );
}
