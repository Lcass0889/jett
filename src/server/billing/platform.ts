/**
 * Painel da plataforma: a equipe do Jett (e-mails em PLATFORM_ADMIN_EMAILS) vê as lojas que assinam,
 * confirma pagamentos recebidos por Pix, ativa lojas que pagaram por fora (ex.: clientes do beta),
 * estende testes e dá cortesia. Não mostra dados dos clientes das lojas, só assinatura e uso.
 */
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { forbidden, notFound, badRequest } from "../errors";
import type { SessionInfo } from "../auth/session";
import { PLANS, isPlanId, monthlyValueOf, priceOf, type Cycle, type PlanId } from "@/lib/plans";
import { isPlatformAdmin } from "./mode";
import { addDaysTo, addMonthsTo, getSubscription, markInvoicePaid, syncSubscription, usageOf, fmtBillingDate } from "./service";

export function assertPlatformAdmin(s: Pick<SessionInfo, "userEmail">) {
  if (!isPlatformAdmin(s.userEmail)) throw forbidden("Área restrita à equipe do Jett.");
}

export async function platformOverview(session: SessionInfo) {
  assertPlatformAdmin(session);
  const orgs = await prisma.organization.findMany({ orderBy: { createdAt: "asc" }, include: { memberships: { where: { role: "ADMIN", active: true }, include: { user: true }, take: 1 } } });
  const rows = [];
  for (const o of orgs) {
    let dataMode = "DEMO";
    try {
      dataMode = JSON.parse(o.settings)?.dataMode ?? "DEMO";
    } catch {}
    const sub = await syncSubscription(o.id);
    const [usage, invoices, lastSession] = await Promise.all([
      usageOf(o.id),
      prisma.invoice.findMany({ where: { organizationId: o.id }, orderBy: { issuedAt: "desc" }, take: 12 }),
      prisma.session.findFirst({ where: { organizationId: o.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    ]);
    rows.push({
      id: o.id,
      name: o.name,
      slug: o.slug,
      dataMode,
      createdAt: o.createdAt,
      owner: o.memberships[0] ? { name: o.memberships[0].user.name, email: o.memberships[0].user.email } : null,
      subscription: sub,
      usage,
      invoices,
      lastAccess: lastSession?.createdAt ?? null,
    });
  }
  // receita só de lojas reais (as organizações de demonstração não pagam)
  const paying = rows.filter((r) => r.dataMode === "REAL" && (r.subscription.status === "ATIVA" || r.subscription.status === "ATRASADA"));
  const mrrCents = paying.reduce((a, r) => a + monthlyValueOf(r.subscription.plan as PlanId, r.subscription.cycle as Cycle), 0);
  const pendingInvoices = rows.flatMap((r) => r.invoices.filter((i) => i.status === "ABERTA" || i.status === "VENCIDA").map((i) => ({ ...i, orgName: r.name })));
  return { rows, mrrCents, pendingInvoices };
}

export const platformCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("extendTrial"), orgId: z.string(), days: z.number().int().min(1).max(90) }),
  z.object({ type: z.literal("setPlan"), orgId: z.string(), plan: z.string(), cycle: z.enum(["MENSAL", "ANUAL"]) }),
  /** loja que já pagou por fora (ex.: beta): ativa o período e registra a fatura como paga */
  z.object({ type: z.literal("activatePaid"), orgId: z.string(), plan: z.string(), cycle: z.enum(["MENSAL", "ANUAL"]), amountCents: z.number().int().min(0).max(10_000_000).optional(), note: z.string().max(200).optional() }),
  z.object({ type: z.literal("courtesy"), orgId: z.string(), until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), note: z.string().max(200).optional() }),
  z.object({ type: z.literal("confirmInvoice"), invoiceId: z.string() }),
  z.object({ type: z.literal("cancelInvoice"), invoiceId: z.string() }),
  z.object({ type: z.literal("note"), orgId: z.string(), note: z.string().max(500) }),
]);
export type PlatformCommand = z.infer<typeof platformCommand>;

export async function runPlatformCommand(session: SessionInfo, raw: unknown) {
  assertPlatformAdmin(session);
  const cmd = platformCommand.parse(raw);
  const who = session.userEmail;
  const actorFor = (orgId: string) => ({ orgId, userId: session.userId, actorType: "USER" as const });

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
      await audit(prisma, actorFor(org.id), "plataforma.estender_teste", "Subscription", s.id, { dias: cmd.days, plataforma: who });
      return { ok: true, message: `Teste da ${org.name} vai até ${fmtBillingDate(until)}.` };
    }
    case "setPlan": {
      if (!isPlanId(cmd.plan)) throw badRequest("Plano inválido.");
      await prisma.subscription.update({ where: { id: s.id }, data: { plan: cmd.plan, cycle: cmd.cycle, nextPlan: null, nextCycle: null } });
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
      const until = new Date(`${cmd.until}T23:59:59-03:00`);
      if (until <= now) throw badRequest("Escolha uma data futura.");
      await prisma.subscription.update({ where: { id: s.id }, data: { status: "CORTESIA", periodStart: now, periodEnd: until, suspendedAt: null, internalNote: cmd.note ?? s.internalNote } });
      await audit(prisma, actorFor(org.id), "plataforma.cortesia", "Subscription", s.id, { ate: cmd.until, plataforma: who });
      return { ok: true, message: `${org.name} em cortesia até ${fmtBillingDate(until)}.` };
    }
    case "note": {
      await prisma.subscription.update({ where: { id: s.id }, data: { internalNote: cmd.note || null } });
      return { ok: true, message: "Anotação salva." };
    }
  }
}
