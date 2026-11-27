"use client";

import Link from "next/link";
import { useState } from "react";
import { FlaskConical, QrCode, Receipt } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Modal, Notice, Select, Table, Td, Th, Tr, cx, type Tone } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { useMock } from "@/mockup/store";
import { role } from "@/mockup/logic";
import { readAdmin } from "@/mockup/admin";
import { GRACE_DAYS, STATUS_LABEL, addDays, cancelSubscription, fmtDate, payInvoice, planOf, priceOf, reactivate, readBilling, simulateOverdue, usageOf, type InvoiceState, type SubStatus } from "@/mockup/billing";

const STATUS_TONE: Record<SubStatus, Tone> = { PENDENTE: "warning", TESTE: "info", ATIVA: "success", ATRASADA: "danger", SUSPENSA: "danger", CANCELADA: "neutral", CORTESIA: "purple" };
const INVOICE_TONE: Record<InvoiceState, Tone> = { PAGA: "success", ABERTA: "warning", VENCIDA: "danger", CANCELADA: "neutral" };
const INVOICE_LABEL: Record<InvoiceState, string> = { PAGA: "Paga", ABERTA: "Em aberto", VENCIDA: "Vencida", CANCELADA: "Cancelada" };
const CANCEL_REASONS = ["Está caro para a loja", "Faltou alguma função", "Achei difícil de usar", "Vou usar outro sistema", "A loja fechou ou pausou", "Outro motivo"];

/** Plano e cobrança na demonstração: o mesmo comportamento do sistema real (plano único, Pix, sem teste grátis). */
export function BillingTab() {
  const { state, run } = useMock();
  const b = readBilling(state);
  const p = planOf(b.plan);
  const admin = role(state) === "ADMIN";
  const pix = readAdmin(state).settings;
  const usage = usageOf(state);
  const [cancelling, setCancelling] = useState(false);
  const open = b.invoices.filter((i) => i.state === "ABERTA" || i.state === "VENCIDA");
  const overdue = b.invoices.find((i) => i.state === "VENCIDA");

  return (
    <div className="space-y-5">
      {!admin && <Notice tone="neutral">Somente leitura: o plano e a cobrança são cuidados pelo administrador da conta.</Notice>}
      {b.status === "PENDENTE" && (
        <Notice tone="warning" title="Aguardando o primeiro pagamento">
          {admin ? "Pague a fatura abaixo por Pix. Assim que o pagamento for confirmado, o sistema é liberado para você e sua equipe." : "O sistema é liberado assim que o administrador da conta pagar a primeira mensalidade."}
        </Notice>
      )}
      {b.status === "ATRASADA" && overdue && (
        <Notice tone="danger" title="Pagamento atrasado">
          O sistema continua funcionando até {fmtDate(addDays(overdue.dueDate, GRACE_DAYS))} ({GRACE_DAYS} dias após o vencimento). Depois disso a conta fica só para consulta até o pagamento.
        </Notice>
      )}
      {b.status === "SUSPENSA" && (
        <Notice tone="danger" title="Conta só para consulta">
          Há pagamento pendente. Nada foi apagado; assim que o pagamento for confirmado, tudo volta a funcionar.
        </Notice>
      )}
      {b.cancelAtPeriodEnd && b.periodEnd && (
        <Notice tone="warning" title="Cancelamento agendado">
          A assinatura termina em {fmtDate(b.periodEnd)}. Até lá tudo funciona normalmente.{" "}
          {admin && (
            <button type="button" className="font-semibold underline" onClick={() => run((d) => reactivate(d), "Assinatura mantida.")}>
              Manter assinatura
            </button>
          )}
        </Notice>
      )}

      {open.length > 0 && (
        <Card className="border-brand">
          <CardHeader title="Como pagar" icon={<QrCode className="size-4" />} />
          <CardBody className="space-y-3 text-sm text-ink-2">
            <p>
              Em aberto: <strong className="font-figures text-ink">{formatBRL(open.reduce((a, i) => a + i.amountCents, 0))}</strong> ({open.map((i) => i.number).join(", ")}).
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
              <span className="text-ink-3">Chave Pix:</span>
              <code className="break-all font-mono text-ink">{pix.pixKey}</code>
              <span className="text-ink-3">({pix.pixHolder})</span>
            </div>
            <p className="text-xs text-ink-3">Use o número da fatura na descrição do Pix. A confirmação é feita pela equipe do Jett em até 1 dia útil. Dúvidas: {pix.contact}.</p>
            <p className="flex items-start gap-1.5 rounded-lg border border-dashed border-amber-300 bg-warn-50 px-3 py-2 text-xs text-warn">
              <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                Demonstração: nenhum Pix é feito. Confirme o pagamento no{" "}
                <Link href="/mockup-publico/admin" className="font-semibold underline">
                  painel de administração
                </Link>{" "}
                (como a equipe do Jett faz) ou use “Simular pagamento” nas faturas.
              </span>
            </p>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Seu plano" actions={<Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>} />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xl font-semibold text-ink">{p.name}</p>
                <p className="text-sm text-ink-3">Cobrança mensal · Pix</p>
              </div>
              <p className="font-figures text-xl font-semibold text-ink">
                {formatBRL(priceOf(b.plan, "MENSAL"))}
                <span className="text-sm font-normal text-ink-3">/mês</span>
              </p>
            </div>
            {b.status === "CANCELADA" && <p className="text-sm text-ink-2">A assinatura foi cancelada. Seus dados ficam guardados por 30 dias caso queira voltar.</p>}
            {b.status === "CORTESIA" && <p className="text-sm text-ink-2">Acesso de cortesia{b.periodEnd ? ` até ${fmtDate(b.periodEnd)}` : ""}.</p>}
            {(b.status === "ATIVA" || b.status === "ATRASADA") && b.periodEnd && (
              <p className="text-sm text-ink-2">
                {b.cancelAtPeriodEnd ? "Termina em" : "Próxima cobrança em"} <strong>{fmtDate(b.periodEnd)}</strong> · Pix.
              </p>
            )}
            <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
              {admin && b.status === "CANCELADA" && <Button onClick={() => run((d) => reactivate(d), "Fatura emitida. A conta é liberada quando o pagamento for confirmado.")}>Assinar de novo</Button>}
              <Link href="/mockup-publico/planos" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-700 hover:underline">
                Ver o plano
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Uso neste mês" subtitle="Conta os dados da sua loja." />
          <CardBody className="space-y-4">
            <UsageBar label="Pessoas na equipe" used={usage.users} limit={p.users} />
            <UsageBar label="Conversas com IA" used={usage.aiConversations} limit={p.aiConversations} />
            <UsageBar label="E-mails enviados" used={usage.emails} limit={p.emails} />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Faturas" icon={<Receipt className="size-4" />} />
        {b.invoices.length === 0 ? (
          <EmptyState title="Nenhuma fatura ainda" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Fatura</Th>
                <Th>Descrição</Th>
                <Th className="text-right">Valor</Th>
                <Th>Vencimento</Th>
                <Th>Situação</Th>
                {admin && <Th>Demonstração</Th>}
              </tr>
            </thead>
            <tbody>
              {b.invoices.map((inv) => (
                <Tr key={inv.id}>
                  <Td className="whitespace-nowrap font-mono text-xs">{inv.number}</Td>
                  <Td>{inv.description}</Td>
                  <Td className="text-right font-figures">{formatBRL(inv.amountCents)}</Td>
                  <Td className="whitespace-nowrap">{fmtDate(inv.dueDate)}</Td>
                  <Td>
                    <Badge tone={INVOICE_TONE[inv.state]}>{INVOICE_LABEL[inv.state]}</Badge>
                    {inv.confirmedBy && <span className="mt-0.5 block text-xs text-ink-3">por {inv.confirmedBy}</span>}
                  </Td>
                  {admin && (
                    <Td className="whitespace-nowrap">
                      {(inv.state === "ABERTA" || inv.state === "VENCIDA") && (
                        <Button size="sm" variant="secondary" onClick={() => run((d) => payInvoice(d, inv.id), `Pagamento de ${inv.number} confirmado (simulado).`)}>
                          Simular pagamento
                        </Button>
                      )}
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {admin && (b.status === "ATIVA" || b.status === "ATRASADA") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300 bg-warn-50 px-4 py-3 text-xs text-warn">
          <span className="flex items-center gap-1.5">
            <FlaskConical className="size-3.5" aria-hidden /> Demonstração: veja o que acontece quando uma fatura vence sem pagamento.
          </span>
          <Button size="sm" variant="ghost" onClick={() => run((d) => simulateOverdue(d), "Fatura marcada como vencida (simulação).")}>
            Simular fatura vencida
          </Button>
        </div>
      )}

      {admin && b.status !== "CANCELADA" && !b.cancelAtPeriodEnd && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-5">
          <p className="text-sm text-ink-3">Cancelar não tem multa. O acesso continua até o fim do período pago.</p>
          <Button variant="ghost" className="text-bad" onClick={() => setCancelling(true)}>
            Cancelar assinatura
          </Button>
        </div>
      )}

      {cancelling && <CancelModal onClose={() => setCancelling(false)} />}
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? "bg-bad" : pct >= 80 ? "bg-warn" : "bg-brand";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="font-figures text-ink">
          {used.toLocaleString("pt-BR")} <span className="text-ink-3">/ {limit === null ? "sem limite" : limit.toLocaleString("pt-BR")}</span>
        </span>
      </div>
      {limit !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-line-2" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className={cx("h-full rounded-full", tone)} style={{ width: `${Math.max(pct, used > 0 ? 2 : 0)}%` }} />
        </div>
      )}
    </div>
  );
}

function CancelModal({ onClose }: { onClose: () => void }) {
  const { state, run } = useMock();
  const b = readBilling(state);
  const [reason, setReason] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      title="Cancelar a assinatura?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Manter assinatura
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              run((d) => cancelSubscription(d, reason), b.status === "PENDENTE" ? "Assinatura cancelada." : "Cancelamento agendado para o fim do período.");
              onClose();
            }}
          >
            Cancelar assinatura
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-ink-2">
        <ul className="list-disc space-y-1 pl-5">
          {b.status === "PENDENTE" ? <li>A fatura em aberto é cancelada.</li> : <li>Tudo continua funcionando até {b.periodEnd ? fmtDate(b.periodEnd) : "o fim do período pago"}. Não há multa nem cobrança extra.</li>}
          <li>Depois disso seus dados ficam guardados por 30 dias, caso queira voltar, e então são apagados.</li>
        </ul>
        <div>
          <label htmlFor="cancel-reason" className="mb-1.5 block text-[13px] font-semibold text-ink-2">
            Por que está cancelando? <span className="font-normal text-ink-3">(opcional)</span>
          </label>
          <Select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Prefiro não dizer</option>
            {CANCEL_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </div>
      </div>
    </Modal>
  );
}
