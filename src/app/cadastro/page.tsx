import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { SiteFrame } from "@/components/marketing/SiteFrame";
import { SignupForm } from "./SignupForm";

export const metadata = { title: "Assinar o Jett" };

// plano único e mensal: links antigos com ?plano=&ciclo= continuam abrindo esta página normalmente
export default async function CadastroPage() {
  if (await getSession()) redirect("/");
  return (
    <SiteFrame>
      <SignupForm />
    </SiteFrame>
  );
}
