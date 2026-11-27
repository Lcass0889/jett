"use client";

import { PlansContent } from "@/components/marketing/PlansContent";
import { PublicFrame } from "../_components/PublicFrame";

export default function PlanosPage() {
  return (
    <PublicFrame brand="xiters" wide>
      <PlansContent links={{ signup: (plan, cycle) => `/mockup-publico/cadastro?plano=${plan}&ciclo=${cycle}`, demo: "/mockup", terms: "/mockup-publico/termos" }} />
    </PublicFrame>
  );
}
