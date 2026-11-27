"use client";

import Link from "next/link";
import { useState } from "react";
import { Barcode, Check, Copy, CreditCard, QrCode, Receipt } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, Segmented, Select, Table, Td, Th, Tr, cx, useToast, type Tone } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { GRACE_DAYS, INVOICE_LABEL, METHOD_LABEL, PLANS, PLAN_IDS, STATUS_LABEL, priceOf, type Cycle, type InvoiceStatus, type PayMethod, type PlanId, type SubStatus } from "@/lib/plans";

type Sub = {
  plan: PlanId;
  cycle: Cycle;
  status: SubStatus;
  trialEndsAt: string | null;
  periodEnd: string | null;
  method: PayMethod | null;
  nextPlan: PlanId | null;
  nextCycle: Cycle | null;
  cancelAtPeriodEnd: boolean;
  billingEmail: string | null;
  billingDocument: string | null;
};
type Inv = { id: string; number: string; description: string; amountCents: number; status: InvoiceStatus; dueDate: string; paidAt: string | null; method: PayMethod };
export type BillingData = {
  subscription: Sub;
  invoices: Inv[];
  usage: { users: number; aiConversations: number; emails: number };
  banner: { trialDaysLeft: number | null; graceEndsAt: string | null; locked: boolean };
  mode: "manual" | "simulation";
  methods: PayMethod[];
  canManage: boolean;
  pix: { key: string; holder: string; contact: string | null } | null;
};

const STATUS_TONE: Record<SubStatus, Tone> = { PENDENTE: "warning", TESTE: "info", ATIVA: "success", ATRASADA: "danger", SUSPENSA: "danger", CANCELADA: "neutral", CORTESIA: "purple" };
const INVOICE_TONE: Record<InvoiceStatus, Tone> = { PAGA: "success", ABERTA: "warning", VENCIDA: "danger", CANCELADA: "neutral" };
const METHOD_INFO: Record<PayMethod, { icon: typeof QrCode; hint: (mode: string) => string }> = {
  PIX: { icon: QrCode, hint: (m) => (m === "manual" ? "Você paga pela chave Pix do Jett. Nossa equipe confirma em até 1 dia útil." : "QR Code a cada cobrança; a confirmação chega em segundos.") },
  BOLETO: { icon: Barcode, hint: () => "Enviado por e-mail antes do vencimento; compensa em até 2 dias úteis." },
  CARTAO: { icon: CreditCard, hint: () => "Cobrança automática. O número é digitado na página segura do provedor de pagamento; o Jett não guarda o cartão." },
};
const CANCEL_REASONS = ["Está caro para a loja", "Faltou alguma função", "Achei difícil de usar", "Vou usar outro sistema", "A loja fechou ou pausou", "Outro motivo"];
const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

function useBilling() {
  const { run, pending } = useAction();
  const cmd = (body: Record<string, unknown>, ok?: string) => run(() => api("/api/billing", { body }), ok);
  return { cmd, pending };
}

export function BillingTab({ b }: { b: BillingData }) {
  const s = b.subscription;
  const p = PLANS[s.plan];
  const { cmd, pending } = useBilling();
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const open = b.invoices.filter((i) => i.status === "ABERTA" || i.status === "VENCIDA");
  const canSubscribe = b.canManage && (s.status === "TESTE" || s.status === "SUSPENSA" || s.status === "CANCELADA") ;

  return (
    <div className="space-y-5">
      {!b.canManage && <Notice tone="neutral">Somente leitura: o plano e a cobrança são cuidados pelo administrador da conta.</Notice>}
      {s.status === "PENDENTE" && (
        <Notice tone="warning" title="Aguardando o primeiro pagamento">
          {b.canManage ? "Pague a fatura abaixo por Pix. Assim que o pagamento for confirmado, o sistema é liberado para você e sua equipe." : "O sistema é liberado assim que o administrador da conta pagar a primeira mensalidade."}
        </Notice>
      )}
      {s.status === "SUSPENSA" && (
        <Notice tone="danger" title="Conta só para consulta">
          {s.trialEndsAt && !s.periodEnd ? "O acesso temporário terminou." : "Há pagamento pendente."} Nada foi apagado. {b.canManage ? "Assine ou pague a fatura em aberto para voltar a usar tudo." : "Peça ao administrador da conta para regularizar."}
        </Notice>
      )}
      {s.status === "ATRASADA" && (
        <Notice tone="danger" title="Pagamento atrasado">
          O sistema continua funcionando até {d(b.banner.graceEndsAt)} ({GRACE_DAYS} dias após o vencimento). Depois disso a conta fica só para consulta até o pagamento.
        </Notice>
      )}
      {s.cancelAtPeriodEnd && (
        <Notice tone="warning" title="Cancelamento agendado">
          A assinatura termina em {d(s.periodEnd)}. Até lá tudo funciona normalmente.{" "}
          {b.canManage && (
            <button type="button" className="font-semibold underline" onClick={() => cmd({ type: "keep" }, "Assinatura mantida.")}>
              Manter assinatura
            </button>
          )}
        </Notice>
      )}

      {open.length > 0 && b.mode === "manual" && <PixBox pix={b.pix} invoices={open} />}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Seu plano" actions={<Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>} />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xl font-semibold text-ink">{p.name}</p>
                <p className="text-sm text-ink-3">{s.cycle === "ANUAL" ? "Cobrança anual" : "Cobrança mensal"}</p>
              </div>
              <p className="font-figures text-xl font-semibold text-ink">
                {formatBRL(priceOf(s.plan, s.cycle))}
                <span className="text-sm font-normal text-ink-3">/{s.cycle === "ANUAL" ? "ano" : "mês"}</span>
              </p>
            </div>
            {s.status === "TESTE" && b.banner.trialDaysLeft !== null && (
              <div className="rounded-lg bg-info-50 px-3.5 py-3 text-sm text-info">
                <p className="font-semibold">{b.banner.trialDaysLeft > 0 ? `Faltam ${b.banner.trialDaysLeft} ${b.banner.trialDaysLeft === 1 ? "dia" : "dias"} de acesso temporário` : "O acesso temporário termina hoje"}</p>
                <p className="mt-0.5 text-[13px]">Vai até {d(s.trialEndsAt)}. Para continuar depois disso, assine o plano.</p>
              </div>
            )}
            {s.status === "CORTESIA" && <p className="text-sm text-ink-2">Acesso de cortesia até {d(s.periodEnd)}.</p>}
            {(s.status === "ATIVA" || s.status === "ATRASADA") && s.periodEnd && (
              <p className="text-sm text-ink-2">
                {s.cancelAtPeriodEnd ? "Termina em" : "Próxima cobrança em"} <strong>{d(s.periodEnd)}</strong>
                {s.method ? ` · ${METHOD_LABEL[s.method]}` : ""}.
                {(s.nextPlan || s.nextCycle) && ` Na renovação passa para ${PLANS[s.nextPlan ?? s.plan].name} ${(s.nextCycle ?? s.cycle) === "ANUAL" ? "anual" : "mensal"}.`}
              </p>
            )}
            <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
              {canSubscribe && (
                <Button disabled={!s.method || pending} onClick={() => cmd({ type: "subscribe" }, "Assinatura ativa. A fatura foi gerada.")}>
                  Assinar o {p.name}
                </Button>
              )}
              {b.canManage && (
                <Button variant="secondary" onClick={() => setChanging(true)}>
                  Mudar de plano
                </Button>
              )}
              <Link href="/planos" target="_blank" className="inline-flex h-10 items-center px-2 text-sm font-medium text-brand-700 hover:underline">
                Comparar planos
              </Link>
            </div>
            {canSubscribe && !s.method && <p className="text-xs text-ink-3">Escolha a forma de pagamento abaixo para assinar.</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Uso neste mês" subtitle="Conta os dados da sua loja. O limite de pessoas é fixo; IA e e-mails só geram aviso." />
          <CardBody className="space-y-4">
            <UsageBar label="Pessoas na equipe" used={b.usage.users} limit={p.users} />
            <UsageBar label="Conversas com IA" used={b.usage.aiConversations} limit={p.aiConversations} />
            <UsageBar label="E-mails enviados" used={b.usage.emails} limit={p.emails} />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Forma de pagamento e dados de cobrança" />
        <CardBody className="space-y-5">
          <fieldset disabled={!b.canManage || pending} className={cx("grid gap-3", b.methods.length > 1 && "md:grid-cols-3")}>
            <legend className="sr-only">Forma de pagamento</legend>
            {b.methods.map((m) => {
              const on = s.method === m;
              const I = METHOD_INFO[m].icon;
              return (
                <label key={m} className={cx("flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors", on ? "border-brand bg-brand-50/50" : "border-line hover:bg-canvas")}>
                  <input type="radio" name="metodo" className="sr-only" checked={on} onChange={() => cmd({ type: "payment", method: m }, `Forma de pagamento: ${METHOD_LABEL[m]}.`)} />
                  <I className={cx("mt-0.5 size-5 shrink-0", on ? "text-brand" : "text-ink-3")} aria-hidden />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-medium text-ink">
                      {METHOD_LABEL[m]} {on && <Check className="size-4 text-brand" aria-label="selecionado" />}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{METHOD_INFO[m].hint(b.mode)}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          {b.mode === "manual" && <p className="text-xs text-ink-3">Boleto e cartão de crédito chegam em breve.</p>}
          {b.canManage && <BillingInfo key={`${s.billingEmail}-${s.billingDocument}`} email={s.billingEmail} doc={s.billingDocument} />}
        </CardBody>
      </Card>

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
                {b.mode === "simulation" && b.canManage && <Th>Simulação</Th>}
              </tr>
            </thead>
            <tbody>
              {b.invoices.map((inv) => (
                <Tr key={inv.id}>
                  <Td className="whitespace-nowrap font-mono text-xs">{inv.number}</Td>
                  <Td>{inv.description}</Td>
                  <Td className="text-right font-figures">{formatBRL(inv.amountCents)}</Td>
                  <Td className="whitespace-nowrap">{d(inv.dueDate)}</Td>
                  <Td>
                    <Badge tone={INVOICE_TONE[inv.status]}>{INVOICE_LABEL[inv.status]}</Badge>
                    {inv.paidAt && <span className="mt-0.5 block text-xs text-ink-3">em {d(inv.paidAt)}</span>}
                  </Td>
                  {b.mode === "simulation" && b.canManage && (
                    <Td className="whitespace-nowrap">
                      {(inv.status === "ABERTA" || inv.status === "VENCIDA") && (
                        <Button size="sm" variant="secondary" onClick={() => cmd({ type: "simulatePay", invoiceId: inv.id }, `Pagamento de ${inv.number} confirmado (simulado).`)}>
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

      {b.mode === "simulation" && <Notice tone="warning">Modo de simulação: nenhum pagamento é cobrado de verdade. Em produção, use BILLING_MODE=manual (Pix confirmado pela equipe do Jett) ou um provedor de pagamento.</Notice>}

      {b.canManage && s.status !== "CANCELADA" && !s.cancelAtPeriodEnd && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-5">
          <p className="text-sm text-ink-3">Cancelar não tem multa. O acesso continua até o fim do período pago.</p>
          <Button variant="ghost" className="text-bad" onClick={() => setCancelling(true)}>
            Cancelar assinatura
          </Button>
        </div>
      )}

      <ChangePlan key={`${s.plan}-${s.cycle}-${changing}`} open={changing} onClose={() => setChanging(false)} s={s} users={b.usage.users} />
      <CancelModal open={cancelling} onClose={() => setCancelling(false)} s={s} />
    </div>
  );
}

function PixBox({ pix, invoices }: { pix: BillingData["pix"]; invoices: Inv[] }) {
  const toast = useToast();
  const total = invoices.reduce((a, i) => a + i.amountCents, 0);
  return (
    <Card className="border-brand">
      <CardHeader title="Como pagar" icon={<QrCode className="size-4" />} />
      <CardBody className="space-y-3 text-sm text-ink-2">
        <p>
          Em aberto: <strong className="font-figures text-ink">{formatBRL(total)}</strong> ({invoices.map((i) => i.number).join(", ")}).
        </p>
        {pix ? (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
              <span className="text-ink-3">Chave Pix:</span>
              <code className="break-all font-mono text-ink">{pix.key}</code>
              <span className="text-ink-3">({pix.holder})</span>
              <Button
                size="sm"
                variant="ghost"
                icon={<Copy className="size-3.5" />}
                onClick={() => {
                  navigator.clipboard?.writeText(pix.key).then(
                    () => toast("Chave Pix copiada.", "success"),
                    () => toast("Não foi possível copiar.", "danger"),
                  );
                }}
              >
                Copiar
              </Button>
            </div>
            <p className="text-xs text-ink-3">Use o número da fatura na descrição do Pix. A confirmação é feita pela equipe do Jett em até 1 dia útil.{pix.contact ? ` Dúvidas: ${pix.contact}.` : ""}</p>
          </>
        ) : (
          <p className="text-xs text-ink-3">A equipe do Jett envia os dados de pagamento por e-mail.</p>
        )}
      </CardBody>
    </Card>
  );
}

function BillingInfo({ email, doc }: { email: string | null; doc: string | null }) {
  const { cmd, pending } = useBilling();
  const [f, setF] = useState({ email: email ?? "", doc: doc ?? "" });
  const dirty = f.email !== (email ?? "") || f.doc !== (doc ?? "");
  return (
    <form
      className="grid gap-4 border-t border-line-2 pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        cmd({ type: "payment", billingEmail: f.email, billingDocument: f.doc }, "Dados de cobrança salvos.");
      }}
    >
      <Field label="E-mail que recebe as faturas" htmlFor="b-email" hint="Vazio: vai para os administradores.">
        <Input id="b-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </Field>
      <Field label="CPF ou CNPJ de quem paga" htmlFor="b-doc">
        <Input id="b-doc" inputMode="numeric" value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })} />
      </Field>
      <Button type="submit" variant="secondary" disabled={!dirty || pending}>
        Salvar
      </Button>
    </form>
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

function ChangePlan({ open, onClose, s, users }: { open: boolean; onClose: () => void; s: Sub; users: number }) {
  const { cmd, pending } = useBilling();
  const [plan, setPlan] = useState<PlanId>(s.plan);
  const [cycle, setCycle] = useState<Cycle>(s.cycle);
  const limit = PLANS[plan].users;
  const blocked = limit !== null && users > limit;
  const same = plan === s.plan && cycle === s.cycle;
  const paying = s.status === "ATIVA" || s.status === "ATRASADA";
  const up = priceOf(plan, s.cycle) > priceOf(s.plan, s.cycle);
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
            disabled={same || blocked || pending}
            onClick={async () => {
              await cmd({ type: "plan", plan, cycle }, !paying || up ? `Plano ${PLANS[plan].name} ativado.` : "Mudança agendada para a renovação.");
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
            { key: "ANUAL", label: "Anual · 17% menor" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Plano">
          {PLAN_IDS.map((id) => {
            const on = plan === id;
            return (
              <button key={id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(id)} className={cx("rounded-xl border p-3.5 text-left transition-colors", on ? "border-brand bg-brand-50/50" : "border-line hover:bg-canvas")}>
                <span className="flex items-center justify-between font-semibold text-ink">
                  {PLANS[id].name} {id === s.plan && <span className="text-[11px] font-medium text-ink-3">atual</span>}
                </span>
                <span className="mt-1 block font-figures text-ink">
                  {formatBRL(priceOf(id, cycle))}
                  <span className="text-xs text-ink-3">/{cycle === "ANUAL" ? "ano" : "mês"}</span>
                </span>
                <span className="mt-1 block text-xs text-ink-3">
                  {PLANS[id].users === null ? "Equipe sem limite" : `Até ${PLANS[id].users} pessoas`} · {PLANS[id].aiConversations.toLocaleString("pt-BR")} conversas com IA · {PLANS[id].agents ? "agentes" : "assistente único"}
                </span>
              </button>
            );
          })}
        </div>
        {blocked ? (
          <Notice tone="warning">
            A equipe tem {users} pessoas ativas e o plano {PLANS[plan].name} permite {limit}. Desative acessos em Usuários e permissões antes de mudar.
          </Notice>
        ) : same ? null : !paying ? (
          <Notice tone="info">{s.status === "PENDENTE" ? "A fatura em aberto é trocada pela do plano novo." : "Sem cobrança agora: o plano vale para a próxima assinatura."}</Notice>
        ) : up ? (
          <Notice tone="info">Vale na hora. Você paga só a diferença proporcional aos dias que faltam do período atual.{cycle !== s.cycle ? " A troca para cobrança " + (cycle === "ANUAL" ? "anual" : "mensal") + " vale na renovação." : ""}</Notice>
        ) : (
          <Notice tone="info">Vale na renovação ({d(s.periodEnd)}). Até lá você continua com tudo do plano atual.</Notice>
        )}
      </div>
    </Modal>
  );
}

function CancelModal({ open, onClose, s }: { open: boolean; onClose: () => void; s: Sub }) {
  const { cmd, pending } = useBilling();
  const [reason, setReason] = useState("");
  const paying = s.status === "ATIVA" || s.status === "ATRASADA";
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
            disabled={pending}
            onClick={async () => {
              await cmd({ type: "cancel", reason: reason || null }, paying ? "Cancelamento agendado para o fim do período." : "Assinatura cancelada.");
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
          {paying ? <li>Tudo continua funcionando até {d(s.periodEnd)}. Não há multa nem cobrança extra.</li> : <li>A conta fica só para consulta a partir de agora.</li>}
          <li>Depois disso seus dados ficam guardados por 30 dias, caso queira voltar, e então são apagados.</li>
        </ul>
        <Field label="Por que está cancelando? (opcional)" htmlFor="cancel-reason">
          <Select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Prefiro não dizer</option>
            {CANCEL_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
