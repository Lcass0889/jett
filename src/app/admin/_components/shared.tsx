"use client";

import { Badge, type Tone } from "@/components/ui";
import { useAction } from "@/lib/api";
import { useAdminEnv } from "./env";
import { INVOICE_LABEL, STATUS_LABEL, type InvoiceStatus, type SubStatus } from "@/lib/plans";

export const STATUS_TONE: Record<SubStatus, Tone> = { PENDENTE: "warning", TESTE: "info", ATIVA: "success", ATRASADA: "danger", SUSPENSA: "danger", CANCELADA: "neutral", CORTESIA: "purple" };
export const INVOICE_TONE: Record<InvoiceStatus, Tone> = { PAGA: "success", ABERTA: "warning", VENCIDA: "danger", CANCELADA: "neutral" };

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status as SubStatus] ?? "neutral"}>{STATUS_LABEL[status as SubStatus] ?? status}</Badge>;
}
export function InvoiceBadge({ status }: { status: string }) {
  return <Badge tone={INVOICE_TONE[status as InvoiceStatus] ?? "neutral"}>{INVOICE_LABEL[status as InvoiceStatus] ?? status}</Badge>;
}

export const fmtDate = (iso: string | Date | null | undefined) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
export const fmtDateTime = (iso: string | Date | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");

/** Executa um comando do painel, mostra o resultado e atualiza a página. */
export function useAdminCmd() {
  const { run, pending } = useAction();
  const env = useAdminEnv();
  const cmd = <T extends { message?: string } = { message?: string }>(body: Record<string, unknown>, ok?: string) => run(() => env.call<T>("/api/admin/command", body), (r) => r?.message ?? ok ?? "Feito.");
  return { cmd, pending };
}

/** Nome legível das ações do histórico. */
export const ACTION_LABEL: Record<string, string> = {
  "organizacao.cadastro_site": "Loja criada pelo site",
  "organizacao.criar": "Loja criada pela equipe",
  "assinatura.plano": "Plano alterado pela loja",
  "assinatura.pagamento": "Forma de pagamento alterada",
  "assinatura.assinar": "Assinatura feita",
  "assinatura.cancelar": "Assinatura cancelada pela loja",
  "assinatura.manter": "Cancelamento desfeito",
  "assinatura.prazo": "Situação mudou por prazo",
  "fatura.paga": "Pagamento confirmado",
  "fatura.cancelar": "Fatura cancelada",
  "plataforma.ativar_pago": "Ativada como paga (equipe)",
  "plataforma.plano": "Plano trocado (equipe)",
  "plataforma.cortesia": "Cortesia (equipe)",
  "plataforma.acesso_temporario": "Acesso temporário (equipe)",
  "plataforma.suspender": "Suspensa (equipe)",
  "plataforma.chat": "Chat do site alterado (equipe)",
  "auth.login": "Entrou no sistema",
};
