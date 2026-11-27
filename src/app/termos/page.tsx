import Link from "next/link";
import { SiteFrame } from "@/components/marketing/SiteFrame";
import { TermsContent } from "@/components/marketing/TermsContent";

export const metadata = { title: "Termos de uso" };

export default function TermosPage() {
  return (
    <SiteFrame>
      <TermsContent />
      <p className="mt-8 text-sm text-ink-3">
        Dúvidas sobre estes termos? Fale com a equipe do Jett. Veja também os{" "}
        <Link href="/planos" className="font-medium text-brand-700 hover:underline">
          planos
        </Link>
        .
      </p>
    </SiteFrame>
  );
}
