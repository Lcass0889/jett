"use client";

import Link from "next/link";
import { TermsContent } from "@/components/marketing/TermsContent";
import { PublicFrame, SimHint } from "../_components/PublicFrame";

export default function TermosPage() {
  return (
    <PublicFrame brand="xiters">
      <TermsContent draftNote={<SimHint className="mt-4">Texto-modelo da demonstração. A versão final, com a razão social e o CNPJ do Jett, deve ser revisada por um advogado.</SimHint>} />
      <p className="mt-8 text-sm text-ink-3">
        Veja também a{" "}
        <Link href="/mockup-publico/privacidade" className="font-medium text-brand-700 hover:underline">
          política de privacidade
        </Link>{" "}
        e os{" "}
        <Link href="/mockup-publico/planos" className="font-medium text-brand-700 hover:underline">
          planos
        </Link>
        .
      </p>
    </PublicFrame>
  );
}
