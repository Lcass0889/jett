/**
 * E-mails do Jett para a loja sobre a assinatura (não são e-mails de marketing: não levam descadastro).
 * Vão para o e-mail de cobrança, ou para os administradores da loja quando ele não foi informado.
 */
import { prisma } from "../db";
import { getMailAdapter } from "../mail/adapter";
import { GRACE_DAYS } from "@/lib/plans";
import { billingMode } from "./mode";
import { billingPix } from "../admin/settings";
import { platformEnv } from "@/server/platform/env";

type Event = "TESTE_ACABANDO" | "TESTE_FIM" | "FATURA_NOVA" | "ATRASADA" | "SUSPENSA" | "CANCELADA";

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const money = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function recipients(orgId: string) {
  const s = await prisma.subscription.findUnique({ where: { organizationId: orgId } });
  if (s?.billingEmail) return [s.billingEmail];
  const admins = await prisma.membership.findMany({ where: { organizationId: orgId, role: "ADMIN", active: true, user: { active: true } }, include: { user: true } });
  return admins.map((m) => m.user.email);
}

export async function sendBillingMail(orgId: string, ev: Event, extra: { ate?: Date } = {}) {
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) return;
  const to = await recipients(orgId);
  if (!to.length) return;
  const link = `${platformEnv("APP_URL") ?? ""}/configuracoes?tab=plano`;
  const pix = billingMode() === "manual" ? await billingPix() : null;
  const open = await prisma.invoice.findFirst({ where: { organizationId: orgId, status: { in: ["ABERTA", "VENCIDA"] } }, orderBy: { dueDate: "asc" } });
  const payLine = open
    ? `\n\nFatura ${open.number}: ${money(open.amountCents)}, vencimento ${fmt(open.dueDate)}.${pix ? `\nPague por Pix para a chave ${pix.key} (${pix.holder}). A confirmação é feita pela nossa equipe em até 1 dia útil.` : ""}`
    : "";

  const texts: Record<Event, [string, string]> = {
    TESTE_ACABANDO: ["Seu acesso temporário ao Jett está acabando", `Olá! O acesso temporário da ${org.name} termina em ${extra.ate ? fmt(extra.ate) : "breve"}.\n\nPara continuar usando sem interrupção, escolha o plano e a forma de pagamento: ${link}\n\nSe não assinar, nada é apagado: a conta fica só para consulta até você decidir.`],
    TESTE_FIM: ["O acesso temporário ao Jett terminou", `Olá! O acesso temporário da ${org.name} terminou e a conta está só para consulta.\n\nSeus dados continuam guardados. Para voltar a usar, assine em: ${link}`],
    FATURA_NOVA: ["Nova fatura do Jett", `Olá! Há uma nova fatura da assinatura da ${org.name}.${payLine}\n\nDetalhes em: ${link}`],
    ATRASADA: ["Pagamento do Jett em atraso", `Olá! Não identificamos o pagamento da assinatura da ${org.name}.${payLine}\n\nO sistema continua funcionando até ${extra.ate ? fmt(extra.ate) : `${GRACE_DAYS} dias após o vencimento`}. Depois disso a conta fica só para consulta até o pagamento.\n\n${link}`],
    SUSPENSA: ["Conta do Jett suspensa", `Olá! A conta da ${org.name} está só para consulta por falta de pagamento. Nada foi apagado.${payLine}\n\nAssim que o pagamento for confirmado, tudo volta a funcionar: ${link}`],
    CANCELADA: ["Assinatura do Jett encerrada", `Olá! A assinatura da ${org.name} foi encerrada. A conta fica disponível só para consulta, e os dados são guardados por 30 dias caso você queira voltar.\n\n${link}`],
  };
  const [subject, body] = texts[ev];
  const adapter = getMailAdapter();
  for (const email of to) await adapter.send({ to: email, subject, body: `${body}\n\nEquipe Jett`, fromName: "Jett" });
}
