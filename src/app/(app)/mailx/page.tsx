import { pageSession, plain } from "@/server/page";
import { listCampaigns, listEmails, processScheduled } from "@/server/services/mailx";
import { trackUsage } from "@/server/audit/audit";
import { prisma } from "@/server/db";
import { mailxSupport } from "./data";
import { MailxView } from "./MailxView";

export const metadata = { title: "MailX" };

const TAB_STATES: Record<string, string[]> = {
  rascunhos: ["RASCUNHO", "REJEITADO"],
  aguardando: ["AGUARDANDO_APROVACAO"],
  aprovados: ["APROVADO"],
  agendados: ["AGENDADO"],
  enviados: ["ENVIADO"],
};

export default async function MailxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = sp.tab ?? "rascunhos";
  // agendador local: processa e-mails/campanhas agendados vencidos ao abrir o módulo (revalidando regras)
  const processed = await processScheduled(s);
  const states = TAB_STATES[tab];
  const [emails, campaigns, support] = await Promise.all([
    listEmails(s, { states: states ?? ["__none__"], q: sp.q, page: Number(sp.page) || 1, pageSize: 25 }),
    listCampaigns(s),
    mailxSupport(s),
  ]);
  await trackUsage(prisma, s.orgId, s.userId, "mailx", `aba:${tab}`);
  return (
    <MailxView
      tab={tab}
      q={sp.q ?? ""}
      emails={plain(emails)}
      campaigns={plain(campaigns)}
      support={plain(support)}
      processedNow={processed.filter((r) => r.ok).length}
      openNew={sp.novo ? { kind: tab === "campanhas" ? "campanha" : "email", productId: sp.novo === "1" ? "" : sp.novo, customerId: sp.cliente, orderId: sp.pedido, type: sp.tipo } : null}
    />
  );
}
