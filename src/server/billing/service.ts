/**
 * Assinatura das lojas: planos, faturas, atraso, suspensão (só consulta) e cancelamento. Sem teste grátis.
 *
 * Regras:
 * - Conta nova nasce PENDENTE (aguardando o primeiro pagamento), com a primeira fatura já emitida.
 *   Nada funciona até o pagamento ser confirmado; aí ela vira ATIVA e o período começa no dia do pagamento.
 * - Contas criadas pela equipe do Jett (org:create) também nascem PENDENTE, ou em CORTESIA (sem cobrança).
 * - Fatura não paga no vencimento → ATRASADA; depois de 7 dias de tolerância → SUSPENSA.
 * - Subir de plano vale na hora (fatura só da diferença proporcional); descer vale na renovação.
 * - Cancelar vale no fim do período pago; depois a conta fica CANCELADA (só consulta).
 * Os prazos são aplicados por `syncSubscription`, chamado na leitura e pelo agendador diário.
 */
import { prisma, type Db } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, notFound } from "../errors";
import { LAB_CHANNEL } from "@/lib/agents";
import {
  GRACE_DAYS,
  INVOICE_DUE_DAYS,
  METHOD_LABEL,
  TRIAL_REMINDER_DAYS,
  isPlanId,
  priceOf,
  type Cycle,
  type InvoiceStatus,
  type PayMethod,
  type PlanId,
  type SubStatus,
  planOf,
  DEFAULT_PLAN,
} from "@/lib/plans";
import { availableMethods, billingMode } from "./mode";
import { billingPix } from "../admin/settings";
import { sendBillingMail } from "./mail";
import type { Subscription, Invoice } from "@prisma/client";

const DAY = 86_400_000;
export const addDaysTo = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export function addMonthsTo(d: Date, n: number) {
  const x = new Date(d);
  const day = x.getUTCDate();
  x.setUTCMonth(x.getUTCMonth() + n);
  if (x.getUTCDate() < day) x.setUTCDate(0); // 31/01 + 1 mês → último dia de fevereiro
  return x;
}
const periodAfter = (start: Date, cycle: Cycle) => addMonthsTo(start, cycle === "ANUAL" ? 12 : 1);

export type Sub = Subscription;

// ---------------------------------------------------------------- leitura

/** Assinatura da organização; na primeira vez cria como "aguardando pagamento" (não existe acesso grátis). */
export async function getSubscription(orgId: string, db: Db = prisma): Promise<Sub> {
  const s = await db.subscription.findUnique({ where: { organizationId: orgId } });
  if (s) return s;
  return db.subscription.upsert({
    where: { organizationId: orgId },
    create: { organizationId: orgId, plan: DEFAULT_PLAN, cycle: "MENSAL", status: "PENDENTE", method: "PIX", provider: billingMode() === "simulation" ? "SIMULACAO" : "MANUAL" },
    update: {},
  });
}

/**
 * Passagem para o plano único (27/11/2026). Conta que ainda não está num período pago passa na hora para
 * "Jett mensal"; se estava aguardando o 1º pagamento, a fatura em aberto é trocada pela de R$ 44,99.
 * Conta com período pago em andamento mantém o que já pagou e muda na renovação.
 */
async function migrateToSinglePlan(s: Sub): Promise<Sub> {
  if (s.plan === DEFAULT_PLAN && s.cycle === "MENSAL" && !s.nextPlan && !s.nextCycle) return s;
  const paying = (s.status === "ATIVA" || s.status === "ATRASADA") && s.periodEnd && s.periodEnd > new Date();
  if (paying) {
    if (s.nextPlan === DEFAULT_PLAN && s.nextCycle === "MENSAL") return s;
    return prisma.subscription.update({ where: { id: s.id }, data: { nextPlan: DEFAULT_PLAN, nextCycle: "MENSAL" } });
  }
  const updated = await prisma.subscription.update({ where: { id: s.id }, data: { plan: DEFAULT_PLAN, cycle: "MENSAL", nextPlan: null, nextCycle: null } });
  if (s.status === "PENDENTE") {
    const open = await prisma.invoice.updateMany({ where: { organizationId: s.organizationId, status: { in: ["ABERTA", "VENCIDA"] }, kind: "ASSINATURA", amountCents: { not: priceOf(DEFAULT_PLAN, "MENSAL") } }, data: { status: "CANCELADA" } });
    if (open.count) await issueFirstInvoice(prisma, updated);
  }
  await audit(prisma, { orgId: s.organizationId, userId: null, actorType: "SYSTEM" }, "assinatura.plano", "Subscription", s.id, { de: `${s.plan} ${s.cycle}`, para: `${DEFAULT_PLAN} MENSAL`, quando: "AGORA", motivo: "plano único" });
  return updated;
}

export const isLocked = (status: string) => status === "SUSPENSA" || status === "CANCELADA" || status === "PENDENTE";

/** Situação já com os prazos aplicados (chamar antes de decidir qualquer coisa). */
export async function syncSubscription(orgId: string, now = new Date()): Promise<Sub> {
  let s = await migrateToSinglePlan(await getSubscription(orgId));
  const changes: Partial<Sub> = {};
  const events: (() => Promise<void>)[] = [];

  if (s.status === "TESTE" && s.trialEndsAt) {
    if (s.trialEndsAt <= now) {
      Object.assign(changes, { status: "SUSPENSA", suspendedAt: now });
      events.push(() => tell(orgId, "TESTE_FIM"));
    } else if (!s.trialReminderSentAt && s.trialEndsAt.getTime() - now.getTime() <= TRIAL_REMINDER_DAYS * DAY) {
      changes.trialReminderSentAt = now;
      events.push(() => tell(orgId, "TESTE_ACABANDO", { ate: s.trialEndsAt! }));
    }
  }

  if (s.status === "CORTESIA" && s.periodEnd && s.periodEnd <= now) {
    Object.assign(changes, { status: "SUSPENSA", suspendedAt: now });
    events.push(() => tell(orgId, "TESTE_FIM"));
  }

  // aguardando o primeiro pagamento e sem fatura (ex.: conta antiga): emite a primeira mensalidade
  if (s.status === "PENDENTE" && !(await prisma.invoice.count({ where: { organizationId: orgId, status: { in: ["ABERTA", "VENCIDA", "PAGA"] } } }))) {
    await issueFirstInvoice(prisma, s);
    events.push(() => tell(orgId, "FATURA_NOVA"));
  }

  // renovação ou fim do período pago
  if ((s.status === "ATIVA" || s.status === "ATRASADA") && s.periodEnd && s.periodEnd <= now) {
    if (s.cancelAtPeriodEnd) {
      Object.assign(changes, { status: "CANCELADA", canceledAt: now });
      events.push(() => tell(orgId, "CANCELADA"));
    } else {
      // pode haver vários períodos vencidos se o agendador ficou parado: gera um por vez até alcançar hoje
      let start = s.periodEnd;
      // plano único e mensal: assinaturas antigas (outro plano ou anual) renovam já no plano novo
      const plan: PlanId = DEFAULT_PLAN;
      const cycle: Cycle = "MENSAL";
      while (start <= now) {
        const end = periodAfter(start, cycle);
        await issueInvoice(prisma, s, { kind: "ASSINATURA", description: `Plano ${planOf(plan).name} mensal — ${fmt(start)} a ${fmt(end)}`, amountCents: priceOf(plan, cycle), dueDate: addDaysTo(start, INVOICE_DUE_DAYS), periodStart: start, periodEnd: end });
        start = end;
      }
      Object.assign(changes, { plan, cycle, nextPlan: null, nextCycle: null, periodStart: addMonthsTo(start, -1), periodEnd: start });
      events.push(() => tell(orgId, "FATURA_NOVA"));
    }
  }

  // faturas vencidas
  const overdue = await prisma.invoice.findMany({ where: { organizationId: orgId, status: "ABERTA", dueDate: { lte: now } } });
  if (overdue.length) {
    await prisma.invoice.updateMany({ where: { id: { in: overdue.map((i) => i.id) } }, data: { status: "VENCIDA" } });
  }
  const pending = await prisma.invoice.findMany({ where: { organizationId: orgId, status: "VENCIDA" }, orderBy: { dueDate: "asc" } });
  const status = (changes.status ?? s.status) as SubStatus;
  if (pending.length && (status === "ATIVA" || status === "ATRASADA")) {
    const graceEnd = addDaysTo(pending[0].dueDate, GRACE_DAYS);
    if (graceEnd <= now) {
      Object.assign(changes, { status: "SUSPENSA", suspendedAt: now });
      events.push(() => tell(orgId, "SUSPENSA"));
    } else if (status === "ATIVA") {
      changes.status = "ATRASADA";
      events.push(() => tell(orgId, "ATRASADA", { ate: graceEnd }));
    }
  }

  if (Object.keys(changes).length) {
    s = await prisma.subscription.update({ where: { id: s.id }, data: changes });
    await audit(prisma, { orgId, userId: null, actorType: "SYSTEM" }, "assinatura.prazo", "Subscription", s.id, { status: s.status });
  }
  for (const e of events) {
    try {
      await e();
    } catch (err) {
      console.error("[billing] aviso não enviado", err);
    }
  }
  return s;
}

/** Bloqueio de escrita: conta suspensa ou cancelada fica só para consulta. */
export async function assertWritable(orgId: string) {
  const s = await syncSubscription(orgId);
  if (isLocked(s.status)) {
    throw new AppError(
      402,
      s.status === "PENDENTE"
        ? "A conta é liberada assim que o pagamento da primeira mensalidade for confirmado. Veja como pagar em Configurações → Plano e cobrança."
        : s.status === "CANCELADA"
        ? "A assinatura desta loja foi cancelada. A conta está só para consulta. Para voltar, reative em Configurações → Plano e cobrança."
        : "A conta está só para consulta até a assinatura ser regularizada. O administrador resolve em Configurações → Plano e cobrança.",
      "ASSINATURA_SUSPENSA",
    );
  }
}

/** Resumo leve para o aviso no topo do sistema. */
export async function billingBanner(orgId: string, now = new Date()) {
  const s = await syncSubscription(orgId, now);
  const trialDaysLeft = s.status === "TESTE" && s.trialEndsAt ? Math.max(0, Math.ceil((s.trialEndsAt.getTime() - now.getTime()) / DAY)) : null;
  let graceEndsAt: Date | null = null;
  if (s.status === "ATRASADA") {
    const first = await prisma.invoice.findFirst({ where: { organizationId: orgId, status: "VENCIDA" }, orderBy: { dueDate: "asc" } });
    if (first) graceEndsAt = addDaysTo(first.dueDate, GRACE_DAYS);
  }
  return { status: s.status as SubStatus, plan: s.plan as PlanId, trialDaysLeft, graceEndsAt, locked: isLocked(s.status) };
}

// ---------------------------------------------------------------- uso e limites

export async function usageOf(orgId: string, now = new Date()) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [users, aiConversations, emails] = await Promise.all([
    prisma.membership.count({ where: { organizationId: orgId, active: true, user: { active: true } } }),
    prisma.conversation.count({ where: { organizationId: orgId, channel: { not: LAB_CHANNEL }, messages: { some: { authorType: "AI", createdAt: { gte: monthStart } } } } }),
    prisma.emailDispatch.count({ where: { organizationId: orgId, state: { in: ["ENVIADO", "SIMULADO"] }, createdAt: { gte: monthStart } } }),
  ]);
  return { users, aiConversations, emails };
}

/** Chamado antes de adicionar alguém à equipe. */
export async function assertCanAddMember(orgId: string) {
  const s = await getSubscription(orgId);
  const limit = planOf(s.plan as PlanId)?.users ?? null;
  if (limit === null) return;
  const { users } = await usageOf(orgId);
  if (users >= limit) throw new AppError(402, `O plano ${planOf(s.plan as PlanId).name} permite até ${limit} pessoas na equipe. Para adicionar mais, mude de plano em Configurações → Plano e cobrança (ou desative quem não usa mais).`, "LIMITE_PLANO");
}

export async function planAllowsAgents(orgId: string) {
  const s = await getSubscription(orgId);
  return planOf(s.plan as PlanId)?.agents ?? true;
}

/** Agentes separados e laboratório fazem parte dos planos Profissional e Completo. */
export async function assertAgentsPlan(orgId: string) {
  if (!(await planAllowsAgents(orgId))) throw new AppError(402, "Os agentes (Atendimento, Vendas, Pós-venda) e o laboratório de testes fazem parte dos planos Profissional e Completo. No Essencial, um assistente responde todos os assuntos.", "LIMITE_PLANO");
}

function downgradeBlockers(plan: PlanId, usage: { users: number }) {
  const limit = planOf(plan).users;
  return limit !== null && usage.users > limit ? [`a equipe tem ${usage.users} pessoas ativas e o plano ${planOf(plan).name} permite ${limit}; desative acessos antes`] : [];
}

// ---------------------------------------------------------------- faturas

async function nextInvoiceNumber(db: Db) {
  const year = new Date().getUTCFullYear();
  const c = await db.counter.upsert({ where: { organizationId_key: { organizationId: "__jett__", key: `fatura-${year}` } }, create: { organizationId: "__jett__", key: `fatura-${year}`, value: 1 }, update: { value: { increment: 1 } } });
  return `JT-${year}-${String(c.value).padStart(6, "0")}`;
}

export async function issueInvoice(db: Db, s: Sub, i: { kind: string; description: string; amountCents: number; dueDate: Date; periodStart?: Date; periodEnd?: Date }) {
  const method = (s.method as PayMethod | null) ?? "PIX";
  // simulação com cartão: cobrança aprovada na hora (no provedor real, a confirmação chega por aviso automático)
  const paidNow = billingMode() === "simulation" && method === "CARTAO";
  return db.invoice.create({
    data: {
      organizationId: s.organizationId,
      number: await nextInvoiceNumber(db),
      kind: i.kind,
      description: i.description,
      amountCents: i.amountCents,
      method,
      dueDate: i.dueDate,
      periodStart: i.periodStart,
      periodEnd: i.periodEnd,
      provider: billingMode() === "simulation" ? "SIMULACAO" : "MANUAL",
      status: paidNow ? "PAGA" : "ABERTA",
      paidAt: paidNow ? new Date() : null,
      confirmedBy: paidNow ? "simulação (cartão)" : null,
    },
  });
}

/** Primeira mensalidade de uma conta nova (vence em 3 dias). O período só começa quando o pagamento é confirmado. */
export async function issueFirstInvoice(db: Db, s: Sub) {
  const plan = s.plan as PlanId;
  const cycle = s.cycle as Cycle;
  return issueInvoice(db, s, { kind: "ASSINATURA", description: `Plano ${planOf(plan).name} ${cycle === "ANUAL" ? "anual" : "mensal"} — primeira ${cycle === "ANUAL" ? "anuidade" : "mensalidade"}`, amountCents: priceOf(plan, cycle), dueDate: addDaysTo(new Date(), INVOICE_DUE_DAYS) });
}

/** Pagamento confirmado (pela equipe do Jett no modo manual, ou pela simulação). Regulariza a conta. */
export async function markInvoicePaid(invoiceId: string, confirmedBy: string, actor: Pick<Ctx, "orgId" | "userId" | "actorType"> | null = null) {
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } });
  if (!inv) throw notFound("Fatura");
  if (inv.status === "PAGA") return inv;
  if (inv.status === "CANCELADA") throw badRequest("Esta fatura foi cancelada.");
  const now = new Date();
  const paid = await prisma.$transaction(async (tx) => {
    const p = await tx.invoice.update({ where: { id: inv.id }, data: { status: "PAGA", paidAt: now, confirmedBy } });
    const s = await tx.subscription.findUnique({ where: { organizationId: inv.organizationId } });
    const stillOpen = await tx.invoice.count({ where: { organizationId: inv.organizationId, status: "VENCIDA" } });
    if (s && (s.status === "ATRASADA" || s.status === "SUSPENSA" || s.status === "PENDENTE") && stillOpen === 0) {
      // primeiro pagamento (ou conta sem período): abre um período novo a partir de hoje
      const needsPeriod = !s.periodEnd || s.periodEnd <= now;
      await tx.subscription.update({
        where: { id: s.id },
        data: { status: "ATIVA", suspendedAt: null, ...(needsPeriod ? { periodStart: now, periodEnd: periodAfter(now, s.cycle as Cycle) } : {}) },
      });
    }
    await audit(tx, actor ?? { orgId: inv.organizationId, userId: null, actorType: "SYSTEM" }, "fatura.paga", "Invoice", inv.id, { numero: inv.number, por: confirmedBy });
    await notify(tx, inv.organizationId, { type: "ASSINATURA", title: `Pagamento confirmado: fatura ${inv.number}`, href: "/configuracoes?tab=plano" });
    return p;
  });
  return paid;
}

// ---------------------------------------------------------------- tela "Plano e cobrança"

export async function billingPage(ctx: Ctx) {
  const s = await syncSubscription(ctx.orgId);
  const [invoices, usage, banner] = await Promise.all([prisma.invoice.findMany({ where: { organizationId: ctx.orgId }, orderBy: { issuedAt: "desc" }, take: 36 }), usageOf(ctx.orgId), billingBanner(ctx.orgId)]);
  return {
    subscription: s,
    invoices,
    usage,
    banner,
    mode: billingMode(),
    methods: availableMethods(),
    pix: billingMode() === "manual" ? await billingPix() : null,
    canManage: ctx.role === "ADMIN",
  };
}

// ---------------------------------------------------------------- ações do administrador da loja

function assertAdmin(ctx: Ctx) {
  assertCan(ctx, "billing:manage", "Somente o administrador da conta cuida do plano e da cobrança.");
}

export async function choosePlan(ctx: Ctx, plan: string, cycle: string) {
  assertAdmin(ctx);
  if (!isPlanId(plan) || cycle !== "MENSAL") throw badRequest("Plano inválido.");
  const s = await syncSubscription(ctx.orgId);
  const block = downgradeBlockers(plan, await usageOf(ctx.orgId));
  if (block.length) throw badRequest(`Não dá para mudar agora: ${block.join("; ")}.`);
  const from = `${planOf(s.plan as PlanId).name} ${s.cycle === "ANUAL" ? "anual" : "mensal"}`;
  const now = new Date();
  const paying = (s.status === "ATIVA" || s.status === "ATRASADA") && s.periodEnd && s.periodEnd > now;
  let effect: "AGORA" | "RENOVACAO";
  const curPlan = s.plan as PlanId;
  const curCycle = s.cycle as Cycle;
  if (!paying) {
    const updated = await prisma.subscription.update({ where: { id: s.id }, data: { plan, cycle, nextPlan: null, nextCycle: null } });
    // ainda aguardando o primeiro pagamento: a fatura em aberto é trocada pela do plano novo
    if (s.status === "PENDENTE") {
      await prisma.invoice.updateMany({ where: { organizationId: ctx.orgId, status: { in: ["ABERTA", "VENCIDA"] } }, data: { status: "CANCELADA" } });
      await issueFirstInvoice(prisma, updated);
    }
    effect = "AGORA";
  } else if (priceOf(plan, curCycle) > priceOf(curPlan, curCycle)) {
    // subir: vale na hora; cobra a diferença proporcional aos dias que faltam do período atual.
    // Troca de mensal/anual, se houver, fica para a renovação.
    const total = s.periodEnd!.getTime() - (s.periodStart ?? addMonthsTo(s.periodEnd!, curCycle === "ANUAL" ? -12 : -1)).getTime();
    const left = Math.max(0, s.periodEnd!.getTime() - now.getTime());
    const diff = Math.round((priceOf(plan, curCycle) - priceOf(curPlan, curCycle)) * (left / total));
    const updated = await prisma.subscription.update({ where: { id: s.id }, data: { plan, nextPlan: null, nextCycle: cycle !== curCycle ? cycle : null } });
    if (diff > 0) await issueInvoice(prisma, updated, { kind: "DIFERENCA", description: `Diferença proporcional: ${from} → ${planOf(plan).name} (${Math.ceil(left / DAY)} dias)`, amountCents: diff, dueDate: addDaysTo(now, INVOICE_DUE_DAYS) });
    effect = "AGORA";
  } else {
    // descer de plano e/ou trocar mensal/anual: vale na renovação, sem perder o período já pago
    await prisma.subscription.update({ where: { id: s.id }, data: { nextPlan: plan !== curPlan ? plan : null, nextCycle: cycle !== curCycle ? cycle : null } });
    effect = "RENOVACAO";
  }
  await audit(prisma, ctx, "assinatura.plano", "Subscription", s.id, { de: from, para: `${plan} ${cycle}`, quando: effect });
  return { effect };
}

export async function setPaymentInfo(ctx: Ctx, i: { method?: string; billingEmail?: string | null; billingDocument?: string | null }) {
  assertAdmin(ctx);
  const s = await getSubscription(ctx.orgId);
  const data: Partial<Sub> = {};
  if (i.method !== undefined) {
    if (!(availableMethods() as string[]).includes(i.method)) throw badRequest("Forma de pagamento indisponível.");
    data.method = i.method;
  }
  if (i.billingEmail !== undefined) data.billingEmail = i.billingEmail?.trim().toLowerCase() || null;
  if (i.billingDocument !== undefined) {
    const doc = i.billingDocument?.replace(/\D/g, "") || null;
    if (doc && doc.length !== 11 && doc.length !== 14) throw badRequest("CPF precisa de 11 números e CNPJ de 14.");
    data.billingDocument = doc;
  }
  await prisma.subscription.update({ where: { id: s.id }, data });
  await audit(prisma, ctx, "assinatura.pagamento", "Subscription", s.id, { forma: data.method ?? s.method });
}

/**
 * Assinar de novo (conta cancelada ou suspensa) ou assinar durante um acesso temporário.
 * Sem acesso grátis: quem volta fica aguardando o pagamento (PENDENTE) com a primeira mensalidade
 * já emitida; o período só começa quando o pagamento é confirmado. Quem assina durante um acesso
 * temporário ainda válido não perde os dias: o primeiro período começa quando ele acabaria.
 */
export async function subscribe(ctx: Ctx) {
  assertAdmin(ctx);
  const s = await syncSubscription(ctx.orgId);
  if (s.status === "ATIVA" || s.status === "ATRASADA") throw badRequest("A assinatura já está ativa.");
  if (s.status === "PENDENTE") throw badRequest("A primeira fatura já foi emitida: falta só o pagamento.");
  if (!s.method) throw badRequest("Escolha a forma de pagamento.");
  const now = new Date();
  const plan: PlanId = DEFAULT_PLAN;
  const cycle: Cycle = "MENSAL";
  const reset = { plan, cycle, nextPlan: null, nextCycle: null, cancelAtPeriodEnd: false, cancelReason: null, canceledAt: null };
  let inv;
  if (s.status === "TESTE" && s.trialEndsAt && s.trialEndsAt > now) {
    const start = s.trialEndsAt;
    const end = periodAfter(start, cycle);
    const updated = await prisma.subscription.update({ where: { id: s.id }, data: { ...reset, status: "ATIVA", periodStart: start, periodEnd: end, suspendedAt: null } });
    inv = await issueInvoice(prisma, updated, { kind: "ASSINATURA", description: `Plano ${planOf(plan).name} mensal — ${fmt(start)} a ${fmt(end)}`, amountCents: priceOf(plan, cycle), dueDate: addDaysTo(start, INVOICE_DUE_DAYS), periodStart: start, periodEnd: end });
  } else {
    if (await prisma.invoice.count({ where: { organizationId: ctx.orgId, status: "VENCIDA" } }))
      throw badRequest("Há fatura vencida: pague-a para a conta voltar a funcionar.");
    // faturas em aberto de antes deixam de valer: a cobrança recomeça pela primeira mensalidade
    await prisma.invoice.updateMany({ where: { organizationId: ctx.orgId, status: "ABERTA" }, data: { status: "CANCELADA" } });
    const updated = await prisma.subscription.update({ where: { id: s.id }, data: { ...reset, status: "PENDENTE", periodStart: null, periodEnd: null } });
    inv = await issueFirstInvoice(prisma, updated);
  }
  await audit(prisma, ctx, "assinatura.assinar", "Subscription", s.id, { plano: plan, ciclo: cycle, forma: s.method });
  try {
    await tell(ctx.orgId, "FATURA_NOVA");
  } catch (e) {
    console.error("[billing] aviso não enviado", e);
  }
  return { invoice: inv };
}

export async function cancelSubscription(ctx: Ctx, reason: string | null) {
  assertAdmin(ctx);
  const s = await syncSubscription(ctx.orgId);
  const now = new Date();
  if (s.status === "CANCELADA") return;
  const paying = (s.status === "ATIVA" || s.status === "ATRASADA") && s.periodEnd && s.periodEnd > now;
  await prisma.subscription.update({
    where: { id: s.id },
    data: paying ? { cancelAtPeriodEnd: true, cancelReason: reason?.slice(0, 200) || null } : { status: "CANCELADA", canceledAt: now, cancelReason: reason?.slice(0, 200) || null },
  });
  // faturas em aberto deixam de valer quando não há período pago em andamento
  if (!paying) await prisma.invoice.updateMany({ where: { organizationId: ctx.orgId, status: { in: ["ABERTA", "VENCIDA"] } }, data: { status: "CANCELADA" } });
  await audit(prisma, ctx, "assinatura.cancelar", "Subscription", s.id, { motivo: reason ?? null, fimDoPeriodo: !!paying });
}

/** Desfaz um cancelamento agendado. Conta já cancelada volta pela assinatura (subscribe). */
export async function keepSubscription(ctx: Ctx) {
  assertAdmin(ctx);
  const s = await getSubscription(ctx.orgId);
  if (!s.cancelAtPeriodEnd) return;
  await prisma.subscription.update({ where: { id: s.id }, data: { cancelAtPeriodEnd: false, cancelReason: null } });
  await audit(prisma, ctx, "assinatura.manter", "Subscription", s.id, {});
}

/** Só no modo simulação: o administrador confirma o pagamento de mentira. */
export async function simulatePayment(ctx: Ctx, invoiceId: string) {
  assertAdmin(ctx);
  if (billingMode() !== "simulation") throw badRequest("Pagamento simulado só existe no modo de simulação.");
  const inv = await prisma.invoice.findFirst({ where: { id: invoiceId, organizationId: ctx.orgId } });
  if (!inv) throw notFound("Fatura");
  return markInvoicePaid(inv.id, "simulação", ctx);
}

// ---------------------------------------------------------------- avisos por e-mail e no sistema

type Event = "TESTE_ACABANDO" | "TESTE_FIM" | "FATURA_NOVA" | "ATRASADA" | "SUSPENSA" | "CANCELADA";
const EVENT_TITLE: Record<Event, string> = {
  TESTE_ACABANDO: "Seu acesso temporário está acabando",
  TESTE_FIM: "O acesso temporário terminou: a conta está só para consulta",
  FATURA_NOVA: "Nova fatura do Jett",
  ATRASADA: "Pagamento do Jett em atraso",
  SUSPENSA: "Conta suspensa por falta de pagamento",
  CANCELADA: "Assinatura do Jett encerrada",
};

async function tell(orgId: string, ev: Event, extra: { ate?: Date } = {}) {
  await notify(prisma, orgId, { type: "ASSINATURA", title: EVENT_TITLE[ev], body: extra.ate ? `Até ${fmt(extra.ate)}.` : undefined, href: "/configuracoes?tab=plano" });
  await sendBillingMail(orgId, ev, extra);
}

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
export { fmt as fmtBillingDate };

export type { Invoice, InvoiceStatus };
export { METHOD_LABEL };
