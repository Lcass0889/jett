import Link from "next/link";
import { pageSession, plain, safe } from "@/server/page";
import { can } from "@/server/auth/permissions";
import { getEmail } from "@/server/services/mailx";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { Card, EmptyState } from "@/components/ui";
import { mailxSupport } from "../data";
import { EmailEditor } from "./EmailEditor";

export const metadata = { title: "E-mail · MailX" };

export default async function EmailPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await pageSession();
  const { id } = await params;
  const email = await safe(() => getEmail(s, id));
  if (!email)
    return (
      <Card>
        <EmptyState
          title="E-mail não encontrado"
          description="Ele não existe ou pertence a outra organização."
          action={
            <Link href="/mailx" className="text-sm font-medium text-brand-700 hover:underline">
              Voltar ao MailX
            </Link>
          }
        />
      </Card>
    );
  const support = await mailxSupport(s);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(email.history.map((h) => h.actorId).filter(Boolean))] as string[] } }, select: { id: true, name: true } });
  await trackUsage(prisma, s.orgId, s.userId, "mailx", "editor");
  return (
    <EmailEditor
      email={plain(email)}
      from={support.from}
      canApprove={can(s.role, "mail:approve")}
      userNames={Object.fromEntries(users.map((u) => [u.id, u.name]))}
    />
  );
}
