"use client";

import { PlansContent } from "@/components/marketing/PlansContent";

export function PlansLinksClient() {
  return <PlansContent links={{ signup: (plan, cycle) => `/cadastro?plano=${plan}&ciclo=${cycle}`, terms: "/termos" }} />;
}
