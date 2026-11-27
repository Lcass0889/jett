/**
 * Assinatura do Jett (demonstração): planos, teste grátis, forma de pagamento, faturas e cancelamento.
 * Também alimenta o "Painel da plataforma" (as lojas que assinam o Jett), com lojas fictícias.
 * Planos, preços e limites vêm de src/lib/plans.ts (os mesmos do sistema real).
 */
import type { DateKey } from "@/lib/dates";
import type { MockState } from "./types";
import { MockError, audit, nowIso, role, today, uid } from "./logic";

import { GRACE_DAYS, METHOD_LABEL, PLANS, PLAN_IDS, TRIAL_DAYS, monthlyValueOf, priceOf, type Cycle, type PayMethod, type PlanId } from "@/lib/plans";
export { GRACE_DAYS, METHOD_LABEL, PLANS, PLAN_IDS, TRIAL_DAYS, priceOf };
export type { Cycle, PayMethod, PlanId };

export type InvoiceState = "PAGA" | "ABERTA" | "VENCIDA" | "CANCELADA";
export type MInvoice = { id: string; number: string; description: string; amountCents: number; issuedAt: DateKey; dueDate: DateKey; state: InvoiceState; paidAt?: string; method: PayMethod };

export type SubStatus = "TESTE" | "ATIVA" | "ATRASADA" | "CANCELADA" | "SUSPENSA";
export const STATUS_LABEL: Record<SubStatus, string> = { TESTE: "Teste grátis", ATIVA: "Ativa", ATRASADA: "Pagamento atrasado", CANCELADA: "Cancelada", SUSPENSA: "Suspensa" };

export type MBilling = {
  plan: PlanId;
  cycle: Cycle;
  status: SubStatus;
  trialEndsAt: DateKey;
  /** fim do período pago atual (próxima cobrança) */
  periodEnd: DateKey | null;
  method: PayMethod | null;
  /** plano que entra na próxima renovação (rebaixamento) */
  nextPlan: PlanId | null;
  cancelAtPeriodEnd: boolean;
  cancelReason: string | null;
  invoices: MInvoice[];
  /** ajustes feitos pela dona do Jett no painel da plataforma (lojas fictícias) */
  platform: Record<string, { trialExtraDays?: number; reminded?: string; note?: string }>;
};

// ---------------------------------------------------------------- datas
export const addDays = (d: DateKey, n: number): DateKey => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10) as DateKey;
};
export const addMonths = (d: DateKey, n: number): DateKey => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10) as DateKey;
};
export const daysBetween = (a: DateKey, b: DateKey) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
export const fmtDate = (d: DateKey) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

// ---------------------------------------------------------------- leitura
function defaultBilling(s: MockState): MBilling {
  return { plan: "PROFISSIONAL", cycle: "MENSAL", status: "TESTE", trialEndsAt: addDays(today(s), 12), periodEnd: null, method: null, nextPlan: null, cancelAtPeriodEnd: false, cancelReason: null, invoices: [], platform: {} };
}
export function readBilling(s: MockState): MBilling {
  return s.billing ?? defaultBilling(s);
}
function billing(s: MockState): MBilling {
  if (!s.billing) s.billing = defaultBilling(s);
  return s.billing;
}

export const trialDaysLeft = (s: MockState) => Math.max(0, daysBetween(today(s), readBilling(s).trialEndsAt));

/** Uso do mês, contado nos dados da própria demonstração. */
export function usageOf(s: MockState) {
  const month = today(s).slice(0, 7);
  const disabled = s.real?.disabledUserIds ?? [];
  return {
    users: s.users.filter((u) => !disabled.includes(u.id)).length + (s.real?.invites.filter((i) => i.state === "PENDENTE").length ?? 0),
    aiConversations: s.conversations.filter((c) => c.messages.some((m) => m.author === "AI" && m.at.slice(0, 7) === month)).length,
    emails: s.emails.filter((e) => e.state === "ENVIADO_SIMULADO" && (e.sentAt ?? "").slice(0, 7) === month).length,
  };
}

/** O que impede ir para um plano menor (ex.: mais pessoas na equipe do que o plano permite). */
export function downgradeBlockers(s: MockState, plan: PlanId): string[] {
  const p = PLANS[plan];
  const u = usageOf(s);
  const out: string[] = [];
  if (p.users !== null && u.users > p.users) out.push(`a equipe tem ${u.users} pessoas e o plano ${p.name} permite ${p.users}; desative ou cancele convites antes`);
  return out;
}

// ---------------------------------------------------------------- ações (somente administrador)
function assertAdmin(s: MockState) {
  if (role(s) !== "ADMIN") throw new MockError("Somente o administrador da conta cuida do plano e da cobrança.");
}

function issue(b: MBilling, s: MockState, description: string, amountCents: number, dueDate: DateKey, paid: boolean): MInvoice {
  const n = b.invoices.length + 1;
  const inv: MInvoice = { id: uid("fat"), number: `JT-${today(s).slice(0, 4)}-${String(1000 + n)}`, description, amountCents, issuedAt: today(s), dueDate, state: paid ? "PAGA" : "ABERTA", paidAt: paid ? nowIso() : undefined, method: b.method ?? "PIX" };
  b.invoices.unshift(inv);
  return inv;
}

export function choosePlan(s: MockState, plan: PlanId, cycle: Cycle) {
  assertAdmin(s);
  const b = billing(s);
  const block = downgradeBlockers(s, plan);
  if (block.length) throw new MockError(`Não dá para mudar agora: ${block.join("; ")}.`);
  const from = PLANS[b.plan].name;
  if (b.status === "TESTE" || b.status === "CANCELADA") {
    b.plan = plan;
    b.cycle = cycle;
    b.nextPlan = null;
  } else if (priceOf(plan, cycle) >= priceOf(b.plan, b.cycle)) {
    // subir de plano vale na hora; cobra só a diferença proporcional aos dias que faltam
    const left = b.periodEnd ? Math.max(0, daysBetween(today(s), b.periodEnd)) : 0;
    const total = b.cycle === "ANUAL" ? 365 : 30;
    const diff = Math.round(((priceOf(plan, cycle) - priceOf(b.plan, b.cycle)) * left) / total);
    b.plan = plan;
    b.cycle = cycle;
    b.nextPlan = null;
    if (diff > 0) issue(b, s, `Diferença proporcional: ${from} → ${PLANS[plan].name} (${left} dias)`, diff, addDays(today(s), 3), b.method === "CARTAO");
  } else {
    // descer de plano vale na próxima renovação: nada se perde no período já pago
    b.nextPlan = plan;
  }
  audit(s, "PLANO_ALTERADO", "Assinatura", `${from} → ${PLANS[plan].name} (${cycle === "ANUAL" ? "anual" : "mensal"})`);
}

export function setMethod(s: MockState, method: PayMethod) {
  assertAdmin(s);
  billing(s).method = method;
  audit(s, "PAGAMENTO_FORMA", "Assinatura", METHOD_LABEL[method]);
}

/** Assinar: encerra o teste e gera a primeira fatura. Cartão é cobrado na hora; Pix e boleto ficam em aberto até o pagamento. */
export function subscribe(s: MockState) {
  assertAdmin(s);
  const b = billing(s);
  if (!b.method) throw new MockError("Escolha a forma de pagamento.");
  const start = today(s);
  b.status = "ATIVA";
  b.cancelAtPeriodEnd = false;
  b.cancelReason = null;
  b.periodEnd = b.cycle === "ANUAL" ? addMonths(start, 12) : addMonths(start, 1);
  const p = PLANS[b.plan];
  issue(b, s, `Plano ${p.name} ${b.cycle === "ANUAL" ? "anual" : "mensal"}`, priceOf(b.plan, b.cycle), addDays(start, 3), b.method === "CARTAO");
  audit(s, "ASSINATURA_CRIADA", "Assinatura", `${p.name}, ${METHOD_LABEL[b.method]}`);
}

/** Simula a confirmação do provedor de pagamento (no sistema real chega pelo aviso automático do provedor). */
export function payInvoice(s: MockState, id: string) {
  const b = billing(s);
  const inv = b.invoices.find((i) => i.id === id);
  if (!inv || inv.state === "PAGA") return;
  inv.state = "PAGA";
  inv.paidAt = nowIso();
  if (b.status === "ATRASADA" || b.status === "SUSPENSA") b.status = "ATIVA";
  audit(s, "FATURA_PAGA", "Assinatura", inv.number, "SYSTEM");
}

/** Ferramenta da demonstração: mostra o que acontece quando uma fatura vence sem pagamento. */
export function simulateOverdue(s: MockState) {
  const b = billing(s);
  if (b.status === "TESTE") throw new MockError("Assine um plano primeiro.");
  let inv = b.invoices.find((i) => i.state === "ABERTA");
  if (!inv) inv = issue(b, s, `Plano ${PLANS[b.plan].name} — renovação`, priceOf(b.plan, b.cycle), addDays(today(s), -2), false);
  inv.state = "VENCIDA";
  inv.dueDate = addDays(today(s), -2);
  b.status = "ATRASADA";
  audit(s, "FATURA_VENCIDA", "Assinatura", inv.number, "SYSTEM");
}

export function cancelSubscription(s: MockState, reason: string) {
  assertAdmin(s);
  const b = billing(s);
  if (b.status === "TESTE") {
    b.status = "CANCELADA";
  } else b.cancelAtPeriodEnd = true;
  b.cancelReason = reason || null;
  audit(s, "ASSINATURA_CANCELADA", "Assinatura", reason || "sem motivo informado");
}

export function reactivate(s: MockState) {
  assertAdmin(s);
  const b = billing(s);
  b.cancelAtPeriodEnd = false;
  b.cancelReason = null;
  if (b.status === "CANCELADA") {
    b.status = "TESTE";
    if (daysBetween(today(s), b.trialEndsAt) <= 0) b.trialEndsAt = addDays(today(s), 3);
  }
  audit(s, "ASSINATURA_REATIVADA", "Assinatura", PLANS[b.plan].name);
}

/** Usado pelo cadastro: a nova conta começa no teste grátis do plano escolhido. */
export function startTrial(s: MockState, plan: PlanId, cycle: Cycle) {
  const b = billing(s);
  Object.assign(b, defaultBilling(s), { plan, cycle, trialEndsAt: addDays(today(s), TRIAL_DAYS), platform: b.platform });
}

// ---------------------------------------------------------------- painel da plataforma
export type Tenant = { id: string; name: string; city: string; owner: string; plan: PlanId; cycle: Cycle; status: SubStatus; since: DateKey; trialEndsAt?: DateKey; nextCharge?: DateKey; aiUse: number; users: number; lastSeen: DateKey; you?: boolean; ending?: boolean };

/** Lojas fictícias que assinam o Jett + a loja desta demonstração (que reflete a assinatura acima). */
export function tenants(s: MockState): Tenant[] {
  const t = today(s);
  const b = readBilling(s);
  const u = usageOf(s);
  const extra = (id: string) => b.platform[id]?.trialExtraDays ?? 0;
  const base: Tenant[] = [
    { id: "t1", name: "Casa Aurora Presentes", city: "Curitiba/PR", owner: "Marina Couto", plan: "PROFISSIONAL", cycle: "MENSAL", status: "ATIVA", since: addDays(t, -210), nextCharge: addDays(t, 9), aiUse: 812, users: 6, lastSeen: t },
    { id: "t2", name: "Ponto Fit Suplementos", city: "Campinas/SP", owner: "Diego Prado", plan: "ESSENCIAL", cycle: "MENSAL", status: "ATIVA", since: addDays(t, -95), nextCharge: addDays(t, 3), aiUse: 141, users: 2, lastSeen: addDays(t, -1) },
    { id: "t3", name: "Bella Calçados", city: "Franca/SP", owner: "Renata Lopes", plan: "COMPLETO", cycle: "ANUAL", status: "ATIVA", since: addDays(t, -300), nextCharge: addDays(t, 65), aiUse: 3120, users: 18, lastSeen: t },
    { id: "t4", name: "Empório Serra Verde", city: "Belo Horizonte/MG", owner: "Tiago Andrade", plan: "PROFISSIONAL", cycle: "MENSAL", status: "ATRASADA", since: addDays(t, -150), nextCharge: addDays(t, -4), aiUse: 640, users: 5, lastSeen: addDays(t, -2) },
    { id: "t5", name: "Bike Norte", city: "Belém/PA", owner: "Paulo Siqueira", plan: "PROFISSIONAL", cycle: "MENSAL", status: "TESTE", since: addDays(t, -9), trialEndsAt: addDays(t, 5 + extra("t5")), aiUse: 77, users: 3, lastSeen: t },
    { id: "t6", name: "Ateliê Dona Flor", city: "Salvador/BA", owner: "Flora Matos", plan: "ESSENCIAL", cycle: "MENSAL", status: "TESTE", since: addDays(t, -12), trialEndsAt: addDays(t, 2 + extra("t6")), aiUse: 12, users: 1, lastSeen: addDays(t, -6) },
    { id: "t7", name: "Mercadinho Bom Preço", city: "Recife/PE", owner: "Júlio Barros", plan: "ESSENCIAL", cycle: "MENSAL", status: "ATIVA", since: addDays(t, -40), nextCharge: addDays(t, 20), aiUse: 233, users: 3, lastSeen: t },
    { id: "t8", name: "Ótica Visão Clara", city: "Florianópolis/SC", owner: "Clara Nunes", plan: "PROFISSIONAL", cycle: "ANUAL", status: "CANCELADA", since: addDays(t, -400), aiUse: 0, users: 4, lastSeen: addDays(t, -35) },
  ];
  const you: Tenant = {
    id: "demo",
    name: s.settings.company.displayName,
    city: "Demonstração",
    owner: s.users.find((x) => x.role === "ADMIN")?.name ?? "Administrador",
    plan: b.plan,
    cycle: b.cycle,
    status: b.status === "ATIVA" && b.cancelAtPeriodEnd ? "ATIVA" : b.status,
    since: addDays(t, -2),
    trialEndsAt: b.status === "TESTE" ? b.trialEndsAt : undefined,
    nextCharge: b.periodEnd ?? undefined,
    aiUse: u.aiConversations,
    users: u.users,
    lastSeen: t,
    you: true,
    ending: b.cancelAtPeriodEnd,
  };
  return [you, ...base];
}

export function mrrCents(list: Tenant[]) {
  return list.filter((x) => x.status === "ATIVA" || x.status === "ATRASADA").reduce((a, x) => a + monthlyValueOf(x.plan, x.cycle), 0);
}

export function extendTrial(s: MockState, id: string, days: number) {
  const b = billing(s);
  if (id === "demo") b.trialEndsAt = addDays(b.trialEndsAt, days);
  else b.platform[id] = { ...b.platform[id], trialExtraDays: (b.platform[id]?.trialExtraDays ?? 0) + days };
  audit(s, "TESTE_ESTENDIDO", "Plataforma", `${id}: +${days} dias`, "SYSTEM");
}

export function remindPayment(s: MockState, id: string) {
  const b = billing(s);
  b.platform[id] = { ...b.platform[id], reminded: nowIso() };
}
