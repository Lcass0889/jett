"use client";

import { useMailSimulated } from "@/components/shell/RealShell";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Badge, Button, Checkbox, Field, Input, Modal, Notice, Select, Textarea, type Tone } from "@/components/ui";
import { CAMPAIGN_STATE_LABEL, EMAIL_STATE_LABEL, EMAIL_TYPES, EMAIL_TYPE_LABEL, MARKETING_EMAIL_TYPES } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { api, useAction } from "@/lib/api";

export type CustomerOpt = { id: string; name: string; email: string | null; marketingAllowed: boolean };
export type OrderOpt = { id: string; number: number; customerId: string | null; confirmedAt: string | null; totalCents: number };
export type ProductOpt = { id: string; sku: string; name: string; baseName: string | null; priceCents: number; active: boolean };
export type Segment = { type: "INTERESSE_PRODUTO"; productId: string } | { type: "INATIVOS"; days: number } | { type: "TAG"; tag: string } | { type: "TODOS_COM_PERMISSAO" };

const EMAIL_TONE: Record<string, Tone> = {
  RASCUNHO: "neutral",
  AGUARDANDO_APROVACAO: "warning",
  APROVADO: "info",
  REJEITADO: "danger",
  AGENDADO: "purple",
  ENVIADO: "success",
};
export function EmailStateBadge({ state }: { state: string }) {
  return <Badge tone={EMAIL_TONE[state] ?? "neutral"}>{EMAIL_STATE_LABEL[state] ?? state}</Badge>;
}

const CAMPAIGN_TONE: Record<string, Tone> = {
  RASCUNHO: "neutral",
  AGUARDANDO_APROVACAO: "warning",
  APROVADA: "info",
  AGENDADA: "purple",
  ENVIADA: "success",
  REJEITADA: "danger",
  CANCELADA: "neutral",
};
export function CampaignStateBadge({ state }: { state: string }) {
  return <Badge tone={CAMPAIGN_TONE[state] ?? "neutral"}>{CAMPAIGN_STATE_LABEL[state] ?? state}</Badge>;
}

export function KindBadge({ marketing }: { marketing: boolean }) {
  return marketing ? (
    <Badge tone="purple" withIcon={false}>
      Marketing
    </Badge>
  ) : (
    <Badge withIcon={false}>Operacional</Badge>
  );
}

export function segmentLabel(products: ProductOpt[], seg: Segment) {
  switch (seg.type) {
    case "INTERESSE_PRODUTO": {
      const p = products.find((x) => x.id === seg.productId);
      return `Interesse em ${p ? p.sku : "produto"} (compras na mesma categoria/linha ou conversas)`;
    }
    case "INATIVOS":
      return `Clientes sem compra há mais de ${seg.days ?? 90} dias`;
    case "TAG":
      return `Etiqueta: ${seg.tag ?? "—"}`;
    default:
      return "Todos os clientes com permissão de marketing";
  }
}

/** Modal de novo e-mail: manual ou gerado no servidor a partir dos modelos (preenchimento automático). */
export function NewEmailModal({
  open,
  onClose,
  initial,
  customers,
  orders,
}: {
  open: boolean;
  onClose: () => void;
  initial?: { customerId?: string; orderId?: string; type?: string };
  customers: CustomerOpt[];
  orders: OrderOpt[];
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [customerId, setCustomerId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [type, setType] = useState<string>("ACOMPANHAMENTO");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [byAi, setByAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCustomerId(initial?.customerId ?? "");
    setOrderId(initial?.orderId ?? "");
    setType(initial?.type ?? "ACOMPANHAMENTO");
    setSubject("");
    setBody("");
    setByAi(false);
    setError(null);
  }, [open, initial?.customerId, initial?.orderId, initial?.type]);

  const customer = customers.find((c) => c.id === customerId) ?? null;
  const customerOrders = useMemo(() => orders.filter((o) => o.customerId === customerId), [orders, customerId]);
  const marketing = MARKETING_EMAIL_TYPES.has(type);
  const consentProblem = marketing && customer && !customer.marketingAllowed;

  const generate = async () => {
    if (!customerId) return setError("Selecione o cliente antes de gerar o conteúdo.");
    setGenerating(true);
    try {
      const r = await api<{ subject: string; body: string }>("/api/emails/render", { body: { customerId, orderId: orderId || null, type } });
      setSubject(r.subject);
      setBody(r.body);
      setByAi(true);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao gerar o conteúdo.");
    } finally {
      setGenerating(false);
    }
  };

  const save = async () => {
    if (!customerId) return setError("Selecione o cliente.");
    if (!subject.trim() || !body.trim()) return setError("Preencha assunto e corpo, ou use “Preencher com modelo”.");
    const r = await run(
      () => api<{ id: string }>("/api/emails", { body: { customerId, orderId: orderId || null, type, subject: subject.trim(), body, createdByAi: byAi } }),
      "Rascunho criado.",
      { refresh: false },
    );
    if (r) {
      onClose();
      router.push(`/mailx/${r.id}`);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Novo e-mail"
      description="O rascunho precisa de revisão e aprovação antes do envio."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} loading={pending} disabled={!!customer && !customer.email}>
            Criar rascunho
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cliente" htmlFor="ne-cliente" required>
            <Select
              id="ne-cliente"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setOrderId("");
              }}
            >
              <option value="">Selecione…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.email ? "" : " (sem e-mail)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pedido relacionado (opcional)" htmlFor="ne-pedido" hint={customerId && !customerOrders.length ? "Este cliente não tem pedidos confirmados." : undefined}>
            <Select id="ne-pedido" value={orderId} onChange={(e) => setOrderId(e.target.value)} disabled={!customerId}>
              <option value="">Nenhum</option>
              {customerOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  #{o.number} · {formatDate(o.confirmedAt)} · {formatBRL(o.totalCents)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo" htmlFor="ne-tipo">
            <Select id="ne-tipo" value={type} onChange={(e) => setType(e.target.value)}>
              {EMAIL_TYPES.filter((t) => t !== "CAMPANHA").map((t) => (
                <option key={t} value={t}>
                  {EMAIL_TYPE_LABEL[t]}
                  {MARKETING_EMAIL_TYPES.has(t) ? " (marketing)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button variant="subtle" onClick={generate} loading={generating} icon={<Sparkles className="size-4" />} className="w-full">
              Preencher com modelo
            </Button>
          </div>
        </div>
        {customer && !customer.email && <Notice tone="danger">Este cliente não possui e-mail cadastrado; não é possível criar o rascunho.</Notice>}
        {consentProblem && (
          <Notice tone="warning" title="Cliente sem permissão de marketing">
            {customer!.name} não autorizou comunicações promocionais. Você pode criar o rascunho, mas o envio será bloqueado. Para e-mails operacionais (confirmação, atualização, pesquisa, acompanhamento) o consentimento de marketing não é exigido.
          </Notice>
        )}
        <Field label="Assunto" htmlFor="ne-assunto" required>
          <Input id="ne-assunto" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Assunto do e-mail" />
        </Field>
        <Field label="Corpo" htmlFor="ne-corpo" required>
          <Textarea id="ne-corpo" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-48" placeholder="Escreva o conteúdo ou gere a partir do modelo." />
        </Field>
        <Checkbox label="Conteúdo gerado automaticamente" checked={byAi} onChange={setByAi} hint="Marcado ao usar “Preencher com modelo”." />
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Modal>
  );
}

/** Pré-visualização no formato de e-mail. */
export function EmailPreview({ to, subject, body, from, marketing = false }: { to: string | null; subject: string; body: string; from: string; marketing?: boolean }) {
  const simulated = useMailSimulated();
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="space-y-1 border-b border-line-2 bg-canvas/70 px-4 py-3 text-[13px]">
        <p className="break-words">
          <span className="text-ink-3">De: </span>
          {from}
        </p>
        <p className="break-words">
          <span className="text-ink-3">Para: </span>
          {to ?? <span className="text-bad">sem e-mail</span>}
        </p>
        <p className="break-words font-semibold text-ink">
          <span className="font-normal text-ink-3">Assunto: </span>
          {subject || <span className="font-normal text-ink-3">(sem assunto)</span>}
        </p>
      </div>
      <div className="whitespace-pre-wrap break-words px-4 py-4 text-sm leading-relaxed text-ink">{body || <span className="text-ink-3">(corpo vazio)</span>}</div>
      {marketing && (
        <div className="border-t border-line-2 px-4 py-3 text-[11px] leading-relaxed text-ink-3">
          Para não receber mais e-mails promocionais, <span className="font-medium text-brand-700 underline">clique aqui</span>.
          <span className="mt-0.5 block text-ink-3/80">Cada cliente recebe o próprio link de descadastro. E-mails sobre pedidos continuam chegando.</span>
        </div>
      )}
      {simulated && <div className="border-t border-line-2 bg-warn-50 px-4 py-2 text-[11px] text-warn">Envio simulado — nenhum e-mail real é enviado.</div>}
    </div>
  );
}

export function localDefault() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
