import { SiteFrame } from "@/components/marketing/SiteFrame";
import { PlansLinksClient } from "./PlansLinksClient";

export const metadata = { title: "Planos", description: "Vendas, atendimento com IA e estoque da sua loja em um só lugar. 14 dias grátis." };

export default function PlanosPage() {
  return (
    <SiteFrame wide>
      <PlansLinksClient />
    </SiteFrame>
  );
}
