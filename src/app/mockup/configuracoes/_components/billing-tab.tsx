"use client";

import Link from "next/link";
import { useState } from "react";
import { Barcode, Check, CreditCard, FlaskConical, QrCode, Receipt } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Modal, Notice, Segmented, Select, Table, Td, Th, Tr, cx, type Tone } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { useMock } from "@/mockup/store";
import { role } from "@/mockup/logic";
import {
  GRACE_DAYS,
  METHOD_LABEL,
  PLANS, planOf,
  PLAN_IDS,
  STATUS_LABEL,
  addDays,
  cancelSubscription,
  choosePlan,
  downgradeBlockers,
  fmtDate,
  payInvoice,
  priceOf,
  reactivate,
  readBilling,
  setMethod,
  simulateOverdue,
  subscribe,
  trialDaysLeft,
  usageOf,
  type Cycle,
  type InvoiceState,
  type PayMethod,
  type PlanId,
  type SubStatus,
} from "@/mockup/billing";

const STATUS_TONE: Record<SubStatus, Tone> = { TESTE: "info", ATIVA: "success", ATRASADA: "danger", CANCELADA: "neutral", SUSPENSA: "danger" };
const INVOICE_TONE: Record<InvoiceState, Tone> = { PAGA: "success", ABERTA: "warning", VENCIDA: "danger", CANCELADA: "neutral" };
const INVOICE_LABEL: Record<InvoiceState, string> = { PAGA: "Paga", ABERTA: "Em aberto", VENCIDA: "Vencida", CANCELADA: "Cancelada" };
const METHODS: { id: PayMethod; icon: typeof QrCode; hint: string }[] = [
  { id: "PIX", icon: QrCode, hint: "QR Code a cada cobrança; a confirmação chega em segundos." },
  { id: "BOLETO", icon: Barcode, hint: "Enviado por e-mail 5 dias antes do vencimento; compensa em até 2 dias úteis." },
  { id: "CARTAO", icon: CreditCard, hint: "Cobrança automática. O número é digitado na página segura do provedor de pagamento; o Jett não guarda o cartão." },
];
const CANCEL_REASONS = ["Está caro para a loja", "Faltou alguma função", "Achei difícil de usar", "Vou usar outro sistema", "A loja fechou ou pausou", "Outro motivo"];

export function BillingTab() {
  const { state, run } = useMock();
  const b = readBilling(state);
  const p = planOf(b.plan);
  const admin = role(state) === "ADMIN";
  const left = trialDaysLeft(state);
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const usage = usageOf(state);

  return (
    <div className="space-y-5">
      {!admin && <Notice tone="neutral">Somente leitura: o plano e a cobrança são cuidados pelo administrador da conta.</Notice>}
      {b.status === "ATRASADA" && (
        <Notice tone="danger" title="Pagamento atrasado">
          O sistema continua funcionando até {fmtDate(addDays(b.invoices.find((i) => i.state === "VENCIDA")?.dueDate ?? b.trialEndsAt, GRACE_DAYS))} ({GRACE_DAYS} dias após o vencimento). Depois disso a conta fica só para consulta até o pagamento.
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

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Seu plano" actions={<Badge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</Badge>} />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xl font-semibold text-ink">{p.name}</p>
                <p className="text-sm text-ink-3">{b.cycle === "ANUAL" ? "Cobrança anual" : "Cobrança mensal"}</p>
              </div>
              <p className="font-figures text-xl font-semibold text-ink">
                {formatBRL(priceOf(b.plan, b.cycle))}
                <span className="text-sm font-normal text-ink-3">/{b.cycle === "ANUAL" ? "ano" : "mês"}</span>
              </p>
            </div>
            {b.status === "TESTE" && (
              <div className="rounded-lg bg-info-50 px-3.5 py-3 text-sm text-info">
                <p className="font-semibold">{left > 0 ? `Faltam ${left} ${left === 1 ? "dia" : "dias"} de teste grátis` : "O teste grátis termina hoje"}</p>
                <p className="mt-0.5 text-[13px]">Vai até {fmtDate(b.trialEndsAt)}. Para continuar sem interrupção, escolha a forma de pagamento e assine. Nada é cobrado antes do fim do teste.</p>
              </div>
            )}
            {b.status === "CANCELADA" && <p className="text-sm text-ink-2">A assinatura foi cancelada. Seus dados ficam guardados por 30 dias caso queira voltar.</p>}
            {b.status !== "TESTE" && b.status !== "CANCELADA" && b.periodEnd && (
              <p className="text-sm text-ink-2">
                {b.cancelAtPeriodEnd ? "Termina em" : "Próxima cobrança em"} <strong>{fmtDate(b.periodEnd)}</strong>
                {b.method ? ` · ${METHOD_LABEL[b.method]}` : ""}.
                {b.nextPlan && ` Na renovação passa para o plano ${planOf(b.nextPlan).name}.`}
              </p>
            )}
            <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
              {admin && (b.status === "TESTE" || b.status === "CANCELADA") && (
                <Button
                  onClick={() => run((d) => subscribe(d), b.method === "CARTAO" ? "Assinatura ativa. Pagamento aprovado no cartão." : "Assinatura ativa. A fatura foi gerada para pagamento.")}
                  disabled={!b.method}
                >
                  Assinar o {p.name}
                </Button>
              )}
              {admin && (
                <Button variant="secondary" onClick={() => setChanging(true)}>
                  Mudar de plano
                </Button>
              )}
              <Link href="/mockup-publico/planos" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-700 hover:underline">
                Comparar planos
              </Link>
            </div>
            {admin && b.status === "TESTE" && !b.method && <p className="text-xs text-ink-3">Escolha a forma de pagamento ao lado para assinar.</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Uso neste mês" subtitle="Conta os dados da sua loja. Ao chegar perto do limite, avisamos o administrador." />
          <CardBody className="space-y-4">
            <UsageBar label="Pessoas na equipe" used={usage.users} limit={p.users} hint="inclui convites pendentes" />
            <UsageBar label="Conversas com IA" used={usage.aiConversations} limit={p.aiConversations} />
            <UsageBar label="E-mails enviados" used={usage.emails} limit={p.emails} />
            <p className="text-xs text-ink-3">Se passar do limite, nada para de funcionar no mesmo mês: sugerimos o plano de cima.</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Forma de pagamento" />
        <CardBody>
          <fieldset disabled={!admin} className="grid gap-3 md:grid-cols-3">
            <legend className="sr-only">Forma de pagamento</legend>
            {METHODS.map((m) => {
              const on = b.method === m.id;
              return (
                <label key={m.id} className={cx("flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors", on ? "border-brand bg-brand-50/50" : "border-line hover:bg-canvas")}>
                  <input type="radio" name="metodo" className="sr-only" checked={on} onChange={() => run((d) => setMethod(d, m.id), `Forma de pagamento: ${METHOD_LABEL[m.id]}.`)} />
                  <m.icon className={cx("mt-0.5 size-5 shrink-0", on ? "text-brand" : "text-ink-3")} aria-hidden />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-medium text-ink">
                      {METHOD_LABEL[m.id]} {on && <Check className="size-4 text-brand" aria-label="selecionado" />}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{m.hint}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Faturas" icon={<Receipt className="size-4" />} />
        {b.invoices.length === 0 ? (
          <EmptyState title="Nenhuma fatura ainda" description={b.status === "TESTE" ? "A primeira fatura aparece quando você assinar. O teste grátis não gera cobrança." : undefined} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Fatura</Th>
                <Th>Descrição</Th>
                <Th className="text-right">Valor</Th>
                <Th>Vencimento</Th>
                <Th>Situação</Th>
                <Th className="w-[1%]">
                  <span className="sr-only">Ações</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {b.invoices.map((inv) => (
                <Tr key={inv.id}>
                  <Td className="font-mono text-xs">{inv.number}</Td>
                  <Td>{inv.description}</Td>
                  <Td className="text-right font-figures">{formatBRL(inv.amountCents)}</Td>
                  <Td>{fmtDate(inv.dueDate)}</Td>
                  <Td>
                    <Badge tone={INVOICE_TONE[inv.state]}>{INVOICE_LABEL[inv.state]}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {(inv.state === "ABERTA" || inv.state === "VENCIDA") && (
                      <Button size="sm" variant="secondary" onClick={() => run((d) => payInvoice(d, inv.id), `Pagamento de ${inv.number} confirmado (simulado).`)}>
                        Simular pagamento
                      </Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {admin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300 bg-warn-50 px-4 py-3 text-xs text-warn">
          <span className="flex items-center gap-1.5">
            <FlaskConical className="size-3.5" aria-hidden /> Demonstração: nenhum pagamento é feito. No sistema real, a confirmação chega sozinha do provedor de pagamento.
          </span>
          {b.status !== "TESTE" && b.status !== "CANCELADA" && (
            <Button size="sm" variant="ghost" onClick={() => run((d) => simulateOverdue(d), "Fatura marcada como vencida (simulação).")}>
              Simular fatura vencida
            </Button>
          )}
        </div>
      )}

      {admin && b.status !== "CANCELADA" && !b.cancelAtPeriodEnd && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-5">
          <p className="text-sm text-ink-3">Cancelar não tem multa. O acesso continua até o fim do período pago, e você pode baixar seus dados antes.</p>
          <Button variant="ghost" className="text-bad" onClick={() => setCancelling(true)}>
            Cancelar assinatura
          </Button>
        </div>
      )}

      <ChangePlan key={`${b.plan}-${b.cycle}-${changing}`} open={changing} onClose={() => setChanging(false)} />
      <CancelModal open={cancelling} onClose={() => setCancelling(false)} />
    </div>
  );
}

function UsageBar({ label, used, limit, hint }: { label: string; used: number; limit: number | null; hint?: string }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 100 ? "bg-bad" : pct >= 80 ? "bg-warn" : "bg-brand";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="text-ink-2">
          {label}
          {hint && <span className="ml-1 text-xs text-ink-3">({hint})</span>}
        </span>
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

function ChangePlan({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, run } = useMock();
  const b = readBilling(state);
  const [plan, setPlan] = useState<PlanId>(b.plan);
  const [cycle, setCycle] = useState<Cycle>(b.cycle);
  const blockers = downgradeBlockers(state, plan);
  const same = plan === b.plan && cycle === b.cycle;
  const paying = b.status === "ATIVA" || b.status === "ATRASADA";
  const up = priceOf(plan, cycle) >= priceOf(b.plan, b.cycle);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mudar de plano"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={same || blockers.length > 0}
            onClick={() => {
              run((d) => choosePlan(d, plan, cycle), `Plano ${planOf(plan).name} ${!paying || up ? "ativado" : "agendado para a renovação"}.`);
              onClose();
            }}
          >
            Confirmar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Segmented
          label="Cobrança"
          value={cycle}
          onChange={(k) => setCycle(k as Cycle)}
          options={[
            { key: "MENSAL", label: "Mensal" },
            { key: "ANUAL", label: "Anual · 2 meses grátis" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Plano">
          {PLAN_IDS.map((id) => {
            const on = plan === id;
            return (
              <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(id)} className={cx("rounded-xl border p-3.5 text-left transition-colors", on ? "border-brand bg-brand-50/50" : "border-line hover:bg-canvas")}>
                <span className="flex items-center justify-between font-semibold text-ink">
                  {planOf(id).name} {id === b.plan && <span className="text-[11px] font-medium text-ink-3">atual</span>}
                </span>
                <span className="mt-1 block font-figures text-ink">
                  {formatBRL(priceOf(id, cycle))}
                  <span className="text-xs text-ink-3">/{cycle === "ANUAL" ? "ano" : "mês"}</span>
                </span>
                <span className="mt-1 block text-xs text-ink-3">
                  {planOf(id).users === null ? "Equipe sem limite" : `Até ${planOf(id).users} pessoas`} · {planOf(id).aiConversations.toLocaleString("pt-BR")} conversas com IA
                </span>
              </button>
            );
          })}
        </div>
        {blockers.length > 0 ? (
          <Notice tone="warning">Não dá para mudar para este plano agora: {blockers.join("; ")}.</Notice>
        ) : same ? null : !paying ? (
          <Notice tone="info">Durante o teste grátis a troca vale na hora e nada é cobrado.</Notice>
        ) : up ? (
          <Notice tone="info">Vale na hora. Você paga só a diferença proporcional aos dias que faltam do período atual.</Notice>
        ) : (
          <Notice tone="info">Vale na próxima renovação{b.periodEnd ? ` (${fmtDate(b.periodEnd)})` : ""}. Até lá você continua com tudo do plano atual.</Notice>
        )}
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, run } = useMock();
  const b = readBilling(state);
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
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
              run((d) => cancelSubscription(d, reason), b.status === "TESTE" ? "Teste grátis encerrado." : "Cancelamento agendado para o fim do período.");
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
          {b.status === "TESTE" ? <li>O teste grátis termina agora.</li> : <li>Tudo continua funcionando até {b.periodEnd ? fmtDate(b.periodEnd) : "o fim do período pago"}. Não há multa nem cobrança extra.</li>}
          <li>Depois disso seus dados ficam guardados por 30 dias, caso queira voltar, e então são apagados.</li>
          <li>Antes, você pode baixar produtos, clientes e pedidos em planilha.</li>
        </ul>
        <div>
          <label htmlFor="cancel-reason" className="mb-1.5 block text-[13px] font-semibold text-ink-2">
            Por que está cancelando? <span className="font-normal text-ink-3">(opcional, nos ajuda a melhorar)</span>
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
