import { SiteFrame } from "@/components/marketing/SiteFrame";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "Criar nova senha" };

export default async function RedefinirSenhaPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <SiteFrame>
      <div className="mx-auto max-w-md">
        <ResetForm token={token ?? ""} />
      </div>
    </SiteFrame>
  );
}
