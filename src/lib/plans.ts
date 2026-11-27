/**
 * Plano do Jett — fonte única para o sistema real e para a demonstração.
 * Desde 27/11/2026 existe um plano só, mensal, de R$ 44,99 (antes: Essencial, Profissional e Completo, com opção anual).
 * Para mudar preço ou limites, altere só aqui.
 */
export type PlanId = "UNICO";
/** "ANUAL" só existe em assinaturas antigas; na renovação elas passam para mensal. */
export type Cycle = "MENSAL" | "ANUAL";

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyCents: number;
  /** null = sem limite */
  users: number | null;
  aiConversations: number;
  emails: number;
  agents: boolean;
  support: string;
  onboarding: boolean;
};

export const PLAN_IDS: PlanId[] = ["UNICO"];
export const CYCLES: Cycle[] = ["MENSAL"];
/** Sem teste grátis: a conta só é liberada depois do primeiro pagamento. (Mantido só para assinaturas antigas em TESTE.) */
export const TRIAL_DAYS = 14;
/** dias de tolerância depois do vencimento antes de a conta ficar só para consulta */
export const GRACE_DAYS = 7;
/** dias de antecedência do aviso de fim do teste */
export const TRIAL_REMINDER_DAYS = 3;
/** dias de vencimento de uma fatura nova (Pix/boleto) */
export const INVOICE_DUE_DAYS = 3;
/** dias que os dados ficam guardados depois do cancelamento */
export const RETENTION_AFTER_CANCEL_DAYS = 30;

export const PLANS: Record<PlanId, Plan> = {
  UNICO: {
    id: "UNICO",
    name: "Jett",
    tagline: "Vendas, estoque, atendimento com IA e pós-venda num plano só.",
    monthlyCents: 4499,
    users: null,
    aiConversations: 1000,
    emails: 5000,
    agents: true,
    support: "Por e-mail e WhatsApp, em até 1 dia útil",
    onboarding: false,
  },
};

/** O plano que vale hoje: o único (assinaturas antigas gravadas como ESSENCIAL/PROFISSIONAL/COMPLETO também caem aqui). */
export const DEFAULT_PLAN: PlanId = "UNICO";
export const PLAN = PLANS.UNICO;

export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && (PLAN_IDS as string[]).includes(v);
/** Plano de uma assinatura, aceitando os códigos antigos. */
export const planOf = (id: string | null | undefined): Plan => (isPlanId(id) ? PLANS[id] : PLANS[DEFAULT_PLAN]);

/** Valor cobrado por período (mês; ano só para assinaturas anuais antigas ainda no período pago). */
export function priceOf(plan: string, cycle: Cycle) {
  const p = planOf(plan);
  return cycle === "ANUAL" ? p.monthlyCents * 12 : p.monthlyCents;
}

/** Valor equivalente por mês (para receita mensal recorrente). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- o ciclo fica na assinatura; o valor por mês é sempre o do plano
export function monthlyValueOf(plan: string, _cycle?: Cycle) {
  return planOf(plan).monthlyCents;
}

export type SubStatus = "PENDENTE" | "TESTE" | "ATIVA" | "ATRASADA" | "SUSPENSA" | "CANCELADA" | "CORTESIA";
export const STATUS_LABEL: Record<SubStatus, string> = {
  PENDENTE: "Aguardando pagamento",
  TESTE: "Teste grátis",
  ATIVA: "Ativa",
  ATRASADA: "Pagamento atrasado",
  SUSPENSA: "Suspensa (só consulta)",
  CANCELADA: "Cancelada",
  CORTESIA: "Cortesia",
};

export type PayMethod = "PIX" | "BOLETO" | "CARTAO";
export const METHOD_LABEL: Record<PayMethod, string> = { PIX: "Pix", BOLETO: "Boleto", CARTAO: "Cartão de crédito" };

export type InvoiceStatus = "ABERTA" | "PAGA" | "VENCIDA" | "CANCELADA";
export const INVOICE_LABEL: Record<InvoiceStatus, string> = { ABERTA: "Em aberto", PAGA: "Paga", VENCIDA: "Vencida", CANCELADA: "Cancelada" };
