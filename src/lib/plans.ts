/**
 * Planos do Jett — fonte única para o sistema real e para a demonstração.
 * Preços e limites aprovados em 27/11/2026. Para mudar, altere só aqui.
 */
export type PlanId = "ESSENCIAL" | "PROFISSIONAL" | "COMPLETO";
export type Cycle = "MENSAL" | "ANUAL";

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyCents: number;
  /** preço por mês no plano anual (cobrado de uma vez: 10 meses pagos, 12 de uso) */
  yearlyMonthlyCents: number;
  /** null = sem limite */
  users: number | null;
  aiConversations: number;
  emails: number;
  agents: boolean;
  support: string;
  onboarding: boolean;
};

export const PLAN_IDS: PlanId[] = ["ESSENCIAL", "PROFISSIONAL", "COMPLETO"];
export const CYCLES: Cycle[] = ["MENSAL", "ANUAL"];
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
  ESSENCIAL: {
    id: "ESSENCIAL",
    name: "Essencial",
    tagline: "Para a loja que está começando a organizar vendas e estoque.",
    monthlyCents: 14900,
    yearlyMonthlyCents: 12400,
    users: 3,
    aiConversations: 300,
    emails: 2000,
    agents: false,
    support: "Por e-mail, em até 1 dia útil",
    onboarding: false,
  },
  PROFISSIONAL: {
    id: "PROFISSIONAL",
    name: "Profissional",
    tagline: "Atendimento com IA e agentes para a loja que vende todo dia.",
    monthlyCents: 29900,
    yearlyMonthlyCents: 24900,
    users: 10,
    aiConversations: 1500,
    emails: 10000,
    agents: true,
    support: "Por e-mail e WhatsApp, no mesmo dia",
    onboarding: false,
  },
  COMPLETO: {
    id: "COMPLETO",
    name: "Completo",
    tagline: "Equipe grande, muito atendimento e ajuda para implantar.",
    monthlyCents: 59900,
    yearlyMonthlyCents: 49900,
    users: null,
    aiConversations: 5000,
    emails: 30000,
    agents: true,
    support: "Prioritário, com pessoa dedicada",
    onboarding: true,
  },
};

export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && (PLAN_IDS as string[]).includes(v);

/** Valor cobrado por período (mês ou ano). */
export function priceOf(plan: PlanId, cycle: Cycle) {
  const p = PLANS[plan];
  return cycle === "ANUAL" ? p.yearlyMonthlyCents * 12 : p.monthlyCents;
}

/** Valor equivalente por mês (para receita mensal recorrente). */
export function monthlyValueOf(plan: PlanId, cycle: Cycle) {
  return cycle === "ANUAL" ? PLANS[plan].yearlyMonthlyCents : PLANS[plan].monthlyCents;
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
