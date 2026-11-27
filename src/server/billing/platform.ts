/**
 * Ações da equipe do Jett sobre a assinatura das lojas (usadas pelo painel /admin):
 * confirmar Pix, ativar loja que pagou por fora (ex.: beta), trocar plano, cortesia, acesso temporário,
 * suspender e anotar. Quem chama já verificou o login do painel (src/server/admin/auth.ts).
 */
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { notFound, badRequest } from "../errors";
import { PLANS, isPlanId, priceOf, type PlanId } from "@/lib/plans";
import { addDaysTo, addMonthsTo, getSubscription, issueFirstInvoice, markInvoicePaid, syncSubscription, fmtBillingDate } from "./service";

export type PlatformActor = { email: string };

export const platformCommand = z.discriminatedUnion("type", [
  /** acesso temporário sem pagamento (exceção) */
  z.object({ type: z.literal("extendTrial"), orgId: z.string(), days: z.number().int().min(1).max(90) }),
  z.object({ type: z.literal("setPlan"), orgId: z.string(), plan: z.string(), cycle: z.enum(["MENSAL", "ANUAL"]) }),
  /** loja que já pagou por fora (ex.: beta): ativa o período e registra a fatura como paga */
  z.object({ type: z.literal("activatePaid"), orgId: z.string(), plan: z.string(), cycle: z.enum(["MENSAL", "ANUAL"]), amountCents: z.number().int().min(0).max(10_000_000).optional(), note: z.string().max(200).optional() }),
  /** cortesia: sem cobrança até a data (ou sem data de fim) */
  z.object({ type: z.literal("courtesy"), orgId: z.string(), until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), note: z.string().max(200).optional() }),
  z.object({ type: z.literal("suspend"), orgId: z.string(), reason: z.string().max(200).optional() }),
  z.object({ type: z.literal("confirmInvoice"), invoiceId: z.string() }),
  z.object({ type: z.literal("cancelInvoice"), invoiceId: z.string() }),
  z.object({ type: z.literal("note"), orgId: z.string(), note: z.string().max(500) }),
]);
export type PlatformCommand = z.infer<typeof platformCommand>;

const actorFor = (orgId: string) => ({ orgId, userId: null, actorType: "SYSTEM" as const });

export async function runPlatformCommand(actor: PlatformActor, raw: unknown) {
  const cmd = platformCommand.parse(raw);
  const who = actor.email;

  if (cmd.type === "confirmInvoice") {
    const inv = await prisma.invoice.findUnique({ where: { id: cmd.invoiceId } });
    if (!inv) throw notFound("Fatura");
    await markInvoicePaid(inv.id, `equipe Jett (${who})`, actorFor(inv.organizationId));
    return { ok: true, message: `Pagamento da fatura ${inv.number} confirmado.` };
  }
  if (cmd.type === "cancelInvoice") {
    const inv = await prisma.invoice.findUnique({ where: { id: cmd.invoiceId } });
    if (!inv) throw notFound("Fatura");
    if (inv.status === "PAGA") throw badRequest("Fatura já paga não pode ser cancelada.");
    await prisma.invoice.update({ where: { id: inv.id }, data: { status: "CANCELADA" } });
    await audit(prisma, actorFor(inv.organizationId), "fatura.cancelar", "Invoice", inv.id, { plataforma: who });
    await syncSubscription(inv.organizationId);
    return { ok: true, message: `Fatura ${inv.number} cancelada.` };
  }

  const org = await prisma.organization.findUnique({ where: { id: cmd.orgId } });
  if (!org) throw notFound("Loja");
  const s = await getSubscription(org.id);
  const now = new Date();

  switch (cmd.type) {
    case "extendTrial": {
      const base = s.status === "TESTE" && s.trialEndsAt && s.trialEndsAt > now ? s.trialEndsAt : now;
      const until = addDaysTo(base, cmd.days);
      await prisma.subscription.update({ where: { id: s.id }, data: { status: "TESTE", trialEndsAt: until, trialReminderSentAt: null, suspendedAt: null } });
      await audit(prisma, actorFor(org.id), "plataforma.acesso_temporario", "Subscription", s.id, { dias: cmd.days, plataforma: who });
      return { ok: true, message: `${org.name}: acesso temporário até ${fmtBillingDate(until)}.` };
    }
    case "setPlan": {
      if (!isPlanId(cmd.plan)) throw badRequest("Plano inválido.");
      const updated = await prisma.subscription.update({ where: { id: s.id }, data: { plan: cmd.plan, cycle: cmd.cycle, nextPlan: null, nextCycle: null } });
      // ainda aguardando o 1º pagamento: a fatura em aberto passa a ser a do plano novo
      if (s.status === "PENDENTE") {
        await prisma.invoice.updateMany({ where: { organizationId: org.id, status: { in: ["ABERTA", "VENCIDA"] } }, data: { status: "CANCELADA" } });
        await issueFirstInvoice(prisma, updated);
      }
      await audit(prisma, actorFor(org.id), "plataforma.plano", "Subscription", s.id, { plano: cmd.plan, ciclo: cmd.cycle, plataforma: who });
      return { ok: true, message: `${org.name}: plano ${PLANS[cmd.plan].name}.` };
    }
    case "activatePaid": {
      if (!isPlanId(cmd.plan)) throw badRequest("Plano inválido.");
      const plan = cmd.plan as PlanId;
      const end = addMonthsTo(now, cmd.cycle === "ANUAL" ? 12 : 1);
      await prisma.$transaction(async (tx) => {
        await tx.subscription.update({
          where: { id: s.id },
          data: { plan, cycle: cmd.cycle, status: "ATIVA", periodStart: now, periodEnd: end, method: s.method ?? "PIX", suspendedAt: null, cancelAtPeriodEnd: false, canceledAt: null, nextPlan: null, nextCycle: null, internalNote: cmd.note ?? s.internalNote },
        });
        await tx.invoice.updateMany({ where: { organizationId: org.id, status: { in: ["ABERTA", "VENCIDA"] } }, data: { status: "CANCELADA" } });
        const year = now.getUTCFullYear();
        const c = await tx.counter.upsert({ where: { organizationId_key: { organizationId: "__jett__", key: `fatura-${year}` } }, create: { organizationId: "__jett__", key: `fatura-${year}`, value: 1 }, update: { value: { increment: 1 } } });
        await tx.invoice.create({
          data: {
            organizationId: org.id,
            number: `JT-${year}-${String(c.value).padStart(6, "0")}`,
            kind: "ASSINATURA",
            description: `Plano ${PLANS[plan].name} ${cmd.cycle === "ANUAL" ? "anual" : "mensal"} — ${fmtBillingDate(now)} a ${fmtBillingDate(end)}${cmd.note ? ` (${cmd.note})` : ""}`,
            amountCents: cmd.amountCents ?? priceOf(plan, cmd.cycle),
            method: s.method ?? "PIX",
            status: "PAGA",
            dueDate: now,
            paidAt: now,
            confirmedBy: `equipe Jett (${who})`,
            periodStart: now,
            periodEnd: end,
            provider: "MANUAL",
          },
        });
        await audit(tx, actorFor(org.id), "plataforma.ativar_pago", "Subscription", s.id, { plano: plan, ciclo: cmd.cycle, plataforma: who });
      });
      return { ok: true, message: `${org.name} ativa no ${PLANS[plan].name} até ${fmtBillingDate(end)}.` };
    }
    case "courtesy": {
      const until = cmd.until ? new Date(`${cmd.until}T23:59:59-03:00`) : null;
      if (until && until <= now) throw badRequest("Escolha uma data futura.");
      await prisma.subscription.update({ where: { id: s.id }, data: { status: "CORTESIA", periodStart: now, periodEnd: until, suspendedAt: null, cancelAtPeriodEnd: false, internalNote: cmd.note ?? s.internalNote } });
      await prisma.invoice.updateMany({ where: { organizationId: org.id, status: { in: ["ABERTA", "VENCIDA"] } }, data: { status: "CANCELADA" } });
      await audit(prisma, actorFor(org.id), "plataforma.cortesia", "Subscription", s.id, { ate: cmd.until, plataforma: who });
      return { ok: true, message: `${org.name} em cortesia${until ? ` até ${fmtBillingDate(until)}` : " sem data de fim"}.` };
    }
    case "suspend": {
      await prisma.subscription.update({ where: { id: s.id }, data: { status: "SUSPENSA", suspendedAt: now, internalNote: cmd.reason ? `Suspensa: ${cmd.reason}` : s.internalNote } });
      await audit(prisma, actorFor(org.id), "plataforma.suspender", "Subscription", s.id, { motivo: cmd.reason ?? null, plataforma: who });
      return { ok: true, message: `${org.name} suspensa (só consulta).` };
    }
    case "note": {
      await prisma.subscription.update({ where: { id: s.id }, data: { internalNote: cmd.note || null } });
      return { ok: true, message: "Anotação salva." };
    }
  }
}
