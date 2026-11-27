"use client";

import { useState } from "react";
import { Lock, Sparkles } from "lucide-react";
import { Badge, Button, Field, Input, Modal, Notice, Select, type Tone } from "@/components/ui";
import { CASH_RISK_LABEL, DUE_RISK_LABEL, FINANCIAL_STATUS_LABEL, FLAG_LABEL, SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { todayKey, type DateKey } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { payInstallment } from "@/mockup/logic";
import { useMockAssistant } from "@/mockup/MockShell";
import { MOCK_STOCK_STATUS_LABEL, type MockStockStatus } from "@/mockup/extra-inventario";

export const SUPPLIER_TONE: Record<string, Tone> = {
  PAGO: "success",
  PARCIAL: "warning",
  A_VENCER: "info",
  VENCIDO: "danger",
  DESCONHECIDO: "neutral",
  DIVERGENTE: "danger",
  NAO_APLICAVEL: "neutral",
};

export function StockStatusBadge({ status }: { status: MockStockStatus }) {
  const tone: Record<MockStockStatus, Tone> = { EM_ESTOQUE: "success", ESTOQUE_BAIXO: "warning", SEM_ESTOQUE: "danger", NAO_SE_APLICA: "neutral" };
  return <Badge tone={tone[status]}>{MOCK_STOCK_STATUS_LABEL[status]}</Badge>;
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
        <Lock className="size-3.5" aria-hidden /> Custos, compras, pagamentos a fornecedores e indicadores de capital são visíveis somente para gestores e administradores. Use o menu do perfil para alternar a visão na demonstração.
      </span>
    </Notice>
  );
}

export function installmentStatus(i: { dueDate: DateKey; amountCents: number; paidCents: number }, ref: DateKey) {
  const open = i.amountCents - i.paidCents;
  if (open <= 0) return "PAGO";
  if (i.dueDate < ref) return "VENCIDO";
  if (i.paidCents > 0) return "PARCIAL";
  return "A_VENCER";
}

/** Modal de pagamento de parcela de fornecedor (bloqueia valor acima do saldo; valor negativo = correção). */
export function PaymentModal({ target, onClose }: { target: { purchaseId: string; installmentId: string } | null; onClose: () => void }) {
  const { state, run } = useMock();
  const purchase = target ? state.purchases.find((p) => p.id === target.purchaseId) : null;
  const inst = purchase?.installments.find((i) => i.id === target?.installmentId);
  const paid = inst ? inst.payments.reduce((a, x) => a + x.amountCents, 0) : 0;
  const open = inst ? inst.amountCents - paid : 0;
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [kind, setKind] = useState<"PAGAMENTO" | "CORRECAO">("PAGAMENTO");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const c = parseBRL(amount);
    if (c == null || c <= 0) return setError("Informe um valor positivo.");
    if (kind === "PAGAMENTO" && c > open) return setError(`Valor acima do saldo em aberto (${formatBRL(open)}).`);
    const ok = run(
      (d) => {
        payInstallment(d, target!.purchaseId, target!.installmentId, kind === "PAGAMENTO" ? c : -c, date);
        return true;
      },
      kind === "PAGAMENTO" ? "Pagamento registrado." : "Correção registrada.",
    );
    if (!ok) return;
    setAmount("");
    setError(null);
    onClose();
  };
  return (
    <Modal
      open={!!target && !!inst}
      onClose={onClose}
      title="Registrar pagamento ao fornecedor"
      description={purchase && inst ? `${purchase.reference} — parcela ${inst.number}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit}>Registrar</Button>
        </>
      }
    >
      {inst && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 rounded-lg bg-canvas p-3 text-sm">
            <div>
              <p className="text-xs text-ink-3">Valor da parcela</p>
              <p className="font-medium tabular">{formatBRL(inst.amountCents)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-3">Pago</p>
              <p className="font-medium tabular">{formatBRL(paid)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-3">Em aberto</p>
              <p className="font-medium tabular">{formatBRL(open)}</p>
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
      )}
    </Modal>
  );
}

/** Botão que envia a pergunta ao assistente (IA simulada) e mostra a resposta logo abaixo. */
export function AskAiButton({ sku, label = "Pedir explicação à IA" }: { sku: string; label?: string }) {
  const assistant = useMockAssistant();
  const [asked, setAsked] = useState(false);
  const last = [...assistant.messages].reverse().find((m) => m.role === "assistant");
  return (
    <div className="space-y-2">
      <Button
        size="sm"
        variant="subtle"
        icon={<Sparkles className="size-4" />}
        onClick={() => {
          assistant.send(`Explique o SKU ${sku}`);
          setAsked(true);
        }}
      >
        {label}
      </Button>
      {asked && last && (
        <div className="rounded-lg border border-brand-100 bg-brand-50/50 p-3 text-[13px] text-ink-2" role="status">
          <p className="mb-1 text-xs font-semibold text-brand-700">IA simulada — explica números calculados pelo sistema; não executa ações</p>
          <p className="whitespace-pre-wrap leading-relaxed">{last.text}</p>
        </div>
      )}
    </div>
  );
}

export function fmtNum(n: number | null | undefined, digits = 2) {
  if (n == null || !Number.isFinite(n)) return "N/D";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
