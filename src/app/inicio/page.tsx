import type { Metadata } from "next";
import { HomeContent } from "@/components/marketing/HomeContent";

export const metadata: Metadata = {
  title: { absolute: "Jett · Atendimento com IA, vendas e estoque para lojas" },
  description: "O Jett responde seus clientes com o preço, o estoque e o prazo reais, organiza os pedidos e avisa o que vai faltar. R$ 44,99 por mês, tudo incluído.",
};

/** Página inicial do site do Jett. O proxy mostra esta página em "/" para quem não entrou. */
export default function InicioPage() {
  return (
    <HomeContent
      links={{
        signup: "/cadastro?plano=UNICO&ciclo=MENSAL",
        plans: "/planos",
        login: "/login",
        terms: "/termos",
        privacy: "/privacidade",
      }}
    />
  );
}
