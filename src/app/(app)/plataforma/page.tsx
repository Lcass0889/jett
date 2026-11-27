import { notFound } from "next/navigation";
import { pageSession, plain } from "@/server/page";
import { isPlatformAdmin, billingMode, manualPix } from "@/server/billing/mode";
import { platformOverview } from "@/server/billing/platform";
import { PlatformView } from "./PlatformView";

export const metadata = { title: "Plataforma" };

/** Painel da equipe do Jett: lojas, assinaturas e pagamentos. Invisível para quem não está em PLATFORM_ADMIN_EMAILS. */
export default async function PlataformaPage() {
  const s = await pageSession();
  if (!isPlatformAdmin(s.userEmail)) notFound();
  const data = await platformOverview(s);
  // datas viram texto ao passar para o componente do navegador
  return <PlatformView data={plain(data) as unknown as Parameters<typeof PlatformView>[0]["data"]} mode={billingMode()} pixConfigured={!!manualPix()} />;
}
