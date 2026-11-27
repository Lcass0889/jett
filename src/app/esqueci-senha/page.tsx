import { SiteFrame } from "@/components/marketing/SiteFrame";
import { ForgotForm } from "./ForgotForm";

export const metadata = { title: "Esqueci minha senha" };

export default function EsqueciSenhaPage() {
  return (
    <SiteFrame>
      <div className="mx-auto max-w-md">
        <ForgotForm />
      </div>
    </SiteFrame>
  );
}
