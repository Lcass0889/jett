/**
 * Como a cobrança acontece.
 * - "manual" (padrão em produção): a fatura mostra a chave Pix do Jett; a equipe do Jett confirma o
 *   pagamento no Painel da plataforma. Funciona sem contratar provedor de pagamento.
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

/** Dados do Pix do Jett mostrados nas faturas do modo manual (vêm do ambiente do servidor). */
export function manualPix() {
  const key = process.env.BILLING_PIX_KEY?.trim();
  if (!key) return null;
  return { key, holder: process.env.BILLING_PIX_HOLDER?.trim() || "Jett", contact: process.env.BILLING_CONTACT?.trim() || null };
}

/** E-mails da equipe do Jett que acessam o Painel da plataforma (separados por vírgula). */
export function platformAdmins(): string[] {
  return (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const isPlatformAdmin = (email: string | null | undefined) => !!email && platformAdmins().includes(email.trim().toLowerCase());
