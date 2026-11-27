/**
 * Como a cobrança acontece.
 * - "manual" (padrão em produção): a fatura mostra a chave Pix do Jett; a equipe do Jett confirma o
 *   pagamento no painel /admin. Funciona sem contratar provedor de pagamento.
 * - "simulation" (padrão em desenvolvimento): Pix, boleto e cartão de mentira; o administrador da loja
 *   pode "simular pagamento". Nunca usar com clientes reais.
 * Um provedor (ex.: Asaas, Mercado Pago) entra aqui depois, sem mudar o resto do sistema.
 */
import type { PayMethod } from "@/lib/plans";

export type BillingMode = "manual" | "simulation";

export function billingMode(): BillingMode {
  const m = process.env.BILLING_MODE;
  if (m === "manual" || m === "simulation") return m;
  return process.env.NODE_ENV === "production" ? "manual" : "simulation";
}

/** Formas de pagamento oferecidas no modo atual. */
export function availableMethods(): PayMethod[] {
  return billingMode() === "simulation" ? ["PIX", "BOLETO", "CARTAO"] : ["PIX"];
}

// Chave Pix, titular e contato: src/server/admin/settings.ts (editáveis no painel /admin).
