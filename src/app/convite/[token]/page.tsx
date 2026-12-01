import Link from "next/link";
import { SiteFrame } from "@/components/marketing/SiteFrame";
import { Card, CardBody, Notice } from "@/components/ui";
import { inviteInfo } from "@/server/services/invites";
import { InviteForm } from "./InviteForm";

export const metadata = { title: "Convite para a equipe" };
export const dynamic = "force-dynamic";

export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await inviteInfo(token);
  return (
    <SiteFrame>
      <div className="mx-auto max-w-md">
        {info ? (
          <InviteForm token={token} info={info} />
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-ink">Convite indisponível</h1>
            <Card className="mt-6">
              <CardBody className="space-y-4">
                <Notice tone="warning">Este convite já foi usado, foi cancelado ou venceu (vale por 72 horas). Peça um novo a quem administra o Jett na loja.</Notice>
                <Link href="/login" className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600">
                  Ir para o login
                </Link>
              </CardBody>
            </Card>
          </>
        )}
      </div>
    </SiteFrame>
  );
}
