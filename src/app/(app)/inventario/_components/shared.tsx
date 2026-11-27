"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNavRouter } from "@/components/shell/nav-progress";
import { Lock, Sparkles } from "lucide-react";
import { Badge, Button, Field, Input, Modal, Notice, Select, type Tone } from "@/components/ui";
import { CASH_RISK_LABEL, DUE_RISK_LABEL, FINANCIAL_STATUS_LABEL, FLAG_LABEL, SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { todayKey } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { useAssistant } from "@/components/shell/RealShell";

export type Any = any;

/** Parâmetros de URL: filtros, ordenação e paginação são aplicados no servidor (banco). */
export function useUrl() {
  const router = useNavRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const get = useCallback((k: string, d = "") => sp.get(k) ?? d, [sp]);
  const set = useCallback(
    (patch: Record<string, string | null | undefined>, opts: { keepPage?: boolean; replace?: boolean } = {}) => {
      const n = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") n.delete(k);
        else n.set(k, v);
      }
      if (!opts.keepPage && !("pagina" in patch)) n.delete("pagina");
      const qs = n.toString();
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (opts.replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [sp, router, pathname],
  );
  return { get, set, sp };
}

/** Campo de busca com atraso (evita uma navegação por tecla). */
export function useDebouncedParam(key: string) {
  const { get, set } = useUrl();
  const current = get(key);
  const [value, setValue] = useState(current);
  useEffect(() => setValue(current), [current]);
  useEffect(() => {
    if (value === current) return;
    const t = setTimeout(() => set({ [key]: value }, { replace: true }), 400);
    return () => clearTimeout(t);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return [value, setValue] as const;
}

export const flagsOf = (s: string | null | undefined) => (s ?? "").split("|").filter(Boolean);
export const dk = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : null);

/** priorityReason do snapshot: 1ª linha = motivo da prioridade; demais = hipóteses do risco de caixa. */
export function splitReason(text: string | null | undefined, priorityGroup: number | null | undefined) {
  if (!text) return { reason: null as string | null, note: null as string | null };
  if (priorityGroup == null) return { reason: null, note: text };
  const [reason, ...rest] = text.split("\n");
  return { reason, note: rest.join(" ") || null };
}

export const SUPPLIER_TONE: Record<string, Tone> = { PAGO: "success", PARCIAL: "warning", A_VENCER: "info", VENCIDO: "danger", DESCONHECIDO: "neutral", DIVERGENTE: "danger", NAO_APLICAVEL: "neutral" };
const STOCK_LABEL: Record<string, string> = { EM_ESTOQUE: "Em estoque", ESTOQUE_BAIXO: "Estoque baixo", SEM_ESTOQUE: "Sem estoque", NAO_SE_APLICA: "Não se aplica" };
export const STOCK_STATUS_OPTIONS = Object.entries(STOCK_LABEL);

export function stockStatusOf(p: { tracksStock: boolean; quantity: number; minQuantity: number }) {
  if (!p.tracksStock) return "NAO_SE_APLICA";
  if (p.quantity <= 0) return "SEM_ESTOQUE";
  if (p.quantity <= p.minQuantity) return "ESTOQUE_BAIXO";
  return "EM_ESTOQUE";
}

export function StockStatusBadge({ status }: { status: string }) {
  const tone: Record<string, Tone> = { EM_ESTOQUE: "success", ESTOQUE_BAIXO: "warning", SEM_ESTOQUE: "danger", NAO_SE_APLICA: "neutral" };
  return <Badge tone={tone[status] ?? "neutral"}>{STOCK_LABEL[status] ?? status}</Badge>;
}
export function SupplierBadge({ status }: { status: string }) {
  return <Badge tone={SUPPLIER_TONE[status] ?? "neutral"}>{SUPPLIER_STATUS_LABEL[status] ?? status}</Badge>;
}
export function FinancialBadge({ status }: { status: string }) {
  const tone: Record<string, Tone> = { RECUPERADO: "success", PARCIAL: "warning", NAO_RECUPERADO: "danger", NAO_MENSURADO: "neutral", ND: "neutral" };
  return <Badge tone={tone[status] ?? "neutral"}>{FINANCIAL_STATUS_LABEL[status] ?? status}</Badge>;
}
export function DueRiskBadge({ risk }: { risk: string }) {
  const tone: Record<string, Tone> = { SEM_PARCELA: "neutral", OK: "success", GIRO_APOS_VENCIMENTO: "danger", SEM_PREVISAO: "warning", VENCIDO: "danger" };
  return <Badge tone={tone[risk] ?? "neutral"}>{DUE_RISK_LABEL[risk] ?? risk}</Badge>;
}
export function CashRiskBadge({ risk }: { risk: string }) {
  const tone: Record<string, Tone> = { INDETERMINADO: "neutral", COBERTO_PROJETADO: "success", DEFICIT_PROJETADO: "danger", NAO_APLICAVEL: "neutral" };
  return <Badge tone={tone[risk] ?? "neutral"}>{CASH_RISK_LABEL[risk] ?? risk}</Badge>;
}
export function RiskBadge({ level }: { level: string }) {
  const tone: Record<string, Tone> = { ALTO: "danger", MEDIO: "warning", BAIXO: "success", ND: "neutral" };
  const label: Record<string, string> = { ALTO: "Alto", MEDIO: "Médio", BAIXO: "Baixo", ND: "N/D" };
  return <Badge tone={tone[level] ?? "neutral"}>{label[level] ?? level}</Badge>;
}

const FLAG_TONE: Record<string, Tone> = {
  PAGO_PARADO: "danger",
  ANTIGO_ALTO_VALOR: "warning",
  GIRO_APOS_VENCIMENTO: "danger",
  PARCELA_VENCIDA: "danger",
  PARADO_IDADE: "warning",
  PARADO_SEM_VENDA: "warning",
  EXCESSO_COBERTURA: "info",
  DADOS_FALTANTES: "neutral",
  REPOSICAO: "purple",
  ESTOQUE_BAIXO: "warning",
  HISTORICO_INCOMPLETO: "neutral",
  RUPTURA: "danger",
};
export function FlagBadges({ flags, only }: { flags: string[]; only?: string[] }) {
  const list = only ? flags.filter((f) => only.includes(f)) : flags;
  if (!list.length) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((f) => (
        <Badge key={f} tone={FLAG_TONE[f] ?? "neutral"} withIcon={false}>
          {FLAG_LABEL[f] ?? f}
        </Badge>
      ))}
    </span>
  );
}

export function CostsNotice() {
  return (
    <Notice tone="info" title="Informação restrita ao seu perfil">
      <span className="inline-flex items-center gap-1">
        <Lock className="size-3.5" aria-hidden /> Custos, compras, pagamentos a fornecedores e indicadores de capital são visíveis somente para gestores e administradores. O servidor também bloqueia essas consultas para o seu perfil.
      </span>
    </Notice>
  );
}

export function fmtNum(n: number | null | undefined, digits = 2) {
  if (n == null || !Number.isFinite(n)) return "N/D";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export type PayTarget = { installmentId: string; label: string; amountCents: number; paidCents: number };

/** Pagamento de parcela de fornecedor (bloqueia valor acima do saldo; correção = valor negativo). Idempotente por requestId. */
export function PaymentModal({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  const { run, pending } = useAction();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [kind, setKind] = useState<"PAGAMENTO" | "CORRECAO">("PAGAMENTO");
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState("");
  useEffect(() => {
    setAmount("");
    setError(null);
    setKind("PAGAMENTO");
    setRequestId(Math.random().toString(36).slice(2) + Date.now().toString(36));
  }, [target]);
  if (!target) return null;
  const open = target.amountCents - target.paidCents;
  const submit = async () => {
    const c = parseBRL(amount);
    if (c == null || c <= 0) return setError("Informe um valor positivo.");
    if (kind === "PAGAMENTO" && c > open) return setError(`Valor acima do saldo em aberto (${formatBRL(open)}).`);
    if (kind === "CORRECAO" && c > target.paidCents) return setError(`Correção maior que o total pago (${formatBRL(target.paidCents)}).`);
    const r = await run(
      () => api("/api/payments", { body: { installmentId: target.installmentId, amountCents: kind === "PAGAMENTO" ? c : -c, paidAt: date, requestId } }),
      kind === "PAGAMENTO" ? "Pagamento registrado." : "Correção registrada.",
    );
    if (r) onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Registrar pagamento ao fornecedor"
      description={target.label}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} loading={pending}>
            Registrar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3 rounded-lg bg-canvas p-3 text-sm">
          <div>
            <p className="text-xs text-ink-3">Valor da parcela</p>
            <p className="font-medium tabular">{formatBRL(target.amountCents)}</p>
          </div>
          <div>
            <p className="text-xs text-ink-3">Pago</p>
            <p className="font-medium tabular">{formatBRL(target.paidCents)}</p>
          </div>
          <div>
            <p className="text-xs text-ink-3">Em aberto</p>
            <p className="font-medium tabular">{formatBRL(Math.max(0, open))}</p>
          </div>
        </div>
        <Field label="Tipo de lançamento" htmlFor="pg-tipo">
          <Select id="pg-tipo" value={kind} onChange={(e) => setKind(e.target.value as "PAGAMENTO" | "CORRECAO")}>
            <option value="PAGAMENTO">Pagamento efetivo</option>
            <option value="CORRECAO">Correção (estorno de lançamento registrado)</option>
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valor (R$)" htmlFor="pg-valor" required error={error}>
            <Input id="pg-valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={open > 0 ? (open / 100).toFixed(2).replace(".", ",") : "0,00"} />
          </Field>
          <Field label="Data do pagamento" htmlFor="pg-data" required>
            <Input id="pg-data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-ink-3">Registro gerencial: não processa pagamento real. Pagar o fornecedor não significa que a mercadoria foi recuperada pelas vendas.</p>
      </div>
    </Modal>
  );
}

/** Envia a pergunta ao assistente (IA) e mostra a resposta abaixo do botão. */
export function AskAiButton({ sku, label = "Pedir explicação à IA" }: { sku: string; label?: string }) {
  const assistant = useAssistant();
  const [asked, setAsked] = useState(false);
  const last = [...assistant.messages].reverse().find((m) => m.role === "assistant");
  return (
    <div className="space-y-2">
      <Button
        size="sm"
        variant="subtle"
        loading={assistant.loading && asked}
        icon={<Sparkles className="size-4" />}
        onClick={() => {
          setAsked(true);
          assistant.send(`Explique o SKU ${sku}`);
        }}
      >
        {label}
      </Button>
      {asked && last && !assistant.loading && (
        <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-3 text-[13px] text-ink-2" role="status">
          <p className="mb-1 text-xs font-semibold text-brand-700">{assistant.modeLabel} — explica números calculados pelo sistema; não executa ações</p>
          <p className="whitespace-pre-wrap leading-relaxed">{last.text}</p>
        </div>
      )}
    </div>
  );
}
