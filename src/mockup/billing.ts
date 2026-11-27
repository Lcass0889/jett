/**
 * Assinatura do Jett (demonstração), espelhando o sistema real: plano único, sem teste grátis.
 * A conta nova nasce "aguardando pagamento" com a 1ª fatura (Pix); só depois do pagamento confirmado o sistema é liberado.
 * A loja desta demonstração (Loja Movimento) já começa ativa e paga.
 * Planos, preços e limites vêm de src/lib/plans.ts (os mesmos do sistema real).
 */
import type { DateKey } from "@/lib/dates";
import type { MockState } from "./types";
import { MockError, audit, nowIso, role, today, uid } from "./logic";

import { GRACE_DAYS, INVOICE_DUE_DAYS, METHOD_LABEL, PLANS, PLAN_IDS, STATUS_LABEL, monthlyValueOf, priceOf, type Cycle, type PayMethod, type PlanId, type SubStatus, planOf } from "@/lib/plans";
export { GRACE_DAYS, METHOD_LABEL, PLANS, PLAN_IDS, STATUS_LABEL, monthlyValueOf, priceOf, planOf };
export type { Cycle, PayMethod, PlanId, SubStatus };

export type InvoiceState = "PAGA" | "ABERTA" | "VENCIDA" | "CANCELADA";
export type MInvoice = { id: string; number: string; description: string; amountCents: number; issuedAt: DateKey; dueDate: DateKey; state: InvoiceState; paidAt?: string; method: PayMethod; confirmedBy?: string };

export type MBilling = {
  plan: PlanId;
  cycle: Cycle;
  status: SubStatus;
  /** fim do período pago atual (próxima cobrança) */
  periodEnd: DateKey | null;
  method: PayMethod | null;
  cancelAtPeriodEnd: boolean;
  cancelReason: string | null;
  invoices: MInvoice[];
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

/** Numeração das faturas da demonstração (sequência única entre a loja da demonstração e as lojas do painel; as fictícias já usam até ~000220). */
export function nextInvoiceNumber(s: MockState) {
  const n = Math.max(s.counters["fatura"] ?? 0, 300) + 1;
  s.counters["fatura"] = n;
  return `JT-${today(s).slice(0, 4)}-${String(n).padStart(6, "0")}`;
}

// ---------------------------------------------------------------- leitura
function defaultBilling(s: MockState): MBilling {
  const t = today(s);
  const start = addDays(t, -12);
  return {
    plan: "UNICO",
    cycle: "MENSAL",
    status: "ATIVA",
    periodEnd: addMonths(start, 1),
    method: "PIX",
    cancelAtPeriodEnd: false,
    cancelReason: null,
    invoices: [{ id: "fat_demo_1", number: `JT-${t.slice(0, 4)}-000101`, description: `Plano ${PLANS.UNICO.name} — mensalidade`, amountCents: PLANS.UNICO.monthlyCents, issuedAt: start, dueDate: addDays(start, INVOICE_DUE_DAYS), state: "PAGA", paidAt: `${addDays(start, 1)}T14:00:00.000Z`, method: "PIX", confirmedBy: "equipe Jett" }],
  };
}
export function readBilling(s: MockState): MBilling {
  const b = s.billing as MBilling | undefined;
  // estado salvo de versões antigas da demonstração (teste grátis): começa de novo no modelo atual
  if (!b || (b.status as string) === "TESTE") return defaultBilling(s);
  return b;
}
function billing(s: MockState): MBilling {
  const b = s.billing as MBilling | undefined;
  if (!b || (b.status as string) === "TESTE") s.billing = defaultBilling(s);
  return s.billing as MBilling;
}

export const isLockedStatus = (st: SubStatus) => st === "PENDENTE" || st === "SUSPENSA" || st === "CANCELADA";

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

// ---------------------------------------------------------------- ações do administrador da loja
function assertAdmin(s: MockState) {
  if (role(s) !== "ADMIN") throw new MockError("Somente o administrador da conta cuida do plano e da cobrança.");
}

function issue(b: MBilling, s: MockState, description: string, amountCents: number, dueDate: DateKey): MInvoice {
  const inv: MInvoice = { id: uid("fat"), number: nextInvoiceNumber(s), description, amountCents, issuedAt: today(s), dueDate, state: "ABERTA", method: b.method ?? "PIX" };
  b.invoices.unshift(inv);
  return inv;
}

export function setMethod(s: MockState, method: PayMethod) {
  assertAdmin(s);
  billing(s).method = method;
  audit(s, "PAGAMENTO_FORMA", "Assinatura", METHOD_LABEL[method]);
}

/** Pagamento confirmado (no sistema real: a equipe do Jett confirma o Pix no painel /admin). */
export function payInvoice(s: MockState, id: string, confirmedBy = "simulação") {
  const b = billing(s);
  const inv = b.invoices.find((i) => i.id === id);
  if (!inv || inv.state === "PAGA") return;
  inv.state = "PAGA";
  inv.paidAt = nowIso();
  inv.confirmedBy = confirmedBy;
  if (b.status === "PENDENTE" || b.status === "SUSPENSA" || b.status === "CANCELADA" || !b.periodEnd || daysBetween(today(s), b.periodEnd) <= 0) {
    b.periodEnd = addMonths(today(s), 1);
  }
  if (!b.invoices.some((i) => i.state === "VENCIDA")) b.status = "ATIVA";
  audit(s, "FATURA_PAGA", "Assinatura", inv.number, "SYSTEM");
}

/** Ferramenta da demonstração: mostra o que acontece quando uma fatura vence sem pagamento. */
export function simulateOverdue(s: MockState) {
  const b = billing(s);
  if (b.status === "PENDENTE") throw new MockError("A conta ainda aguarda o 1º pagamento.");
  let inv = b.invoices.find((i) => i.state === "ABERTA");
  if (!inv) inv = issue(b, s, `Plano ${planOf(b.plan).name} — renovação`, priceOf(b.plan, "MENSAL"), addDays(today(s), -2));
  inv.state = "VENCIDA";
  inv.dueDate = addDays(today(s), -2);
  b.status = "ATRASADA";
  audit(s, "FATURA_VENCIDA", "Assinatura", inv.number, "SYSTEM");
}

export function cancelSubscription(s: MockState, reason: string) {
  assertAdmin(s);
  const b = billing(s);
  if (b.status === "PENDENTE") {
    b.status = "CANCELADA";
    b.invoices.forEach((i) => i.state === "ABERTA" && (i.state = "CANCELADA"));
  } else b.cancelAtPeriodEnd = true;
  b.cancelReason = reason || null;
  audit(s, "ASSINATURA_CANCELADA", "Assinatura", reason || "sem motivo informado");
}

/** Desfaz um cancelamento agendado; conta já cancelada volta a aguardar pagamento, com fatura nova. */
export function reactivate(s: MockState) {
  assertAdmin(s);
  const b = billing(s);
  b.cancelAtPeriodEnd = false;
  b.cancelReason = null;
  if (b.status === "CANCELADA") {
    b.status = "PENDENTE";
    issue(b, s, `Plano ${planOf(b.plan).name} — primeira mensalidade`, priceOf(b.plan, "MENSAL"), addDays(today(s), INVOICE_DUE_DAYS));
  }
  audit(s, "ASSINATURA_REATIVADA", "Assinatura", planOf(b.plan).name);
}

/** Usado pelo cadastro: conta nova, aguardando o 1º pagamento, com a fatura já emitida (sem acesso grátis). */
export function startPending(s: MockState, plan: PlanId = "UNICO") {
  const b = billing(s);
  Object.assign(b, { plan, cycle: "MENSAL", status: "PENDENTE", periodEnd: null, method: "PIX", cancelAtPeriodEnd: false, cancelReason: null, invoices: [] });
  const inv = issue(b, s, `Plano ${planOf(plan).name} — primeira mensalidade`, priceOf(plan, "MENSAL"), addDays(today(s), INVOICE_DUE_DAYS));
  audit(s, "ASSINATURA_CRIADA", "Assinatura", `${planOf(plan).name}, aguardando pagamento`);
  return inv;
}
