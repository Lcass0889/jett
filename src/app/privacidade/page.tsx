import Link from "next/link";
import { SiteFrame } from "@/components/marketing/SiteFrame";
import { PrivacyContent } from "@/components/marketing/PrivacyContent";

export const metadata = { title: "Política de privacidade" };

export default function JettPrivacyPage() {
  return (
    <SiteFrame>
      <PrivacyContent />
      <p className="mt-8 text-sm text-ink-3">
        Veja também os{" "}
        <Link href="/termos" className="font-medium text-brand-700 hover:underline">
          termos de uso
        </Link>
        .
      </p>
    </SiteFrame>
  );
}
