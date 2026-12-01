import { pageSession, plain, safe } from "@/server/page";
import { prisma } from "@/server/db";
import { trackUsage } from "@/server/audit/audit";
import { getConversation, listConversations } from "@/server/services/conversations";
import { AtendimentoView } from "./AtendimentoView";

export const metadata = { title: "Atendimento" };

export default async function AtendimentoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await pageSession();
  const sp = await searchParams;
  const tab = ["todos", "ia", "humano", "resolvidos"].includes(sp.tab ?? "") ? sp.tab! : "todos";
  const [list, conv, customers] = await Promise.all([
    listConversations(s, { tab, q: sp.q?.slice(0, 100) }),
    sp.c ? safe(() => getConversation(s, sp.c!)) : null,
    prisma.customer.findMany({ where: { organizationId: s.orgId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  await trackUsage(prisma, s.orgId, s.userId, "atendimento", sp.c ? "abrir_conversa" : `aba:${tab}`);
  return <AtendimentoView tab={tab} list={plain(list)} conv={plain(conv)} customers={customers} novaOpen={sp.nova === "1"} searchQ={sp.q?.slice(0, 100) ?? ""} />;
}
