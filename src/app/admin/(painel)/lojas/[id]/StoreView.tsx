"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ArrowLeft, Copy, KeyRound, MessageCircle } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, Input, KeyValue, Modal, Notice, PageHeader, Table, Td, Th, Tr, useToast } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { DEFAULT_PLAN, METHOD_LABEL, monthlyValueOf, priceOf, type Cycle, type PayMethod, type PlanId, planOf } from "@/lib/plans";
import { useAdminEnv } from "../../../_components/env";
import { ACTION_LABEL, InvoiceBadge, StatusBadge, fmtDate, fmtDateTime, useAdminCmd } from "../../../_components/shared";
import { nextStep } from "../StoresView";

export type StoreInvoice = { id: string; number: string; description: string; amountCents: number; status: string; dueDate: string; paidAt: string | null; confirmedBy: string | null; method: string };
export type StoreDetailData = {
  org: { id: string; name: string; slug: string; createdAt: string; dataMode: string };
  chat: { enabled: boolean; greeting: string; autoRegister: boolean };
  sub: { plan: PlanId; cycle: Cycle; status: string; periodStart: string | null; periodEnd: string | null; trialEndsAt: string | null; cancelAtPeriodEnd: boolean; cancelReason: string | null; method: string | null; billingEmail: string | null; billingDocument: string | null; internalNote: string | null; nextPlan: PlanId | null; nextCycle: Cycle | null };
  invoices: StoreInvoice[];
  members: { name: string; email: string; role: string; active: boolean; since: string }[];
  usage: { users: number; aiConversations: number; emails: number };
  events: { id: string; at: string; action: string }[];
  lastAccess: string | null;
  receivedCents: number;
};

const noSubscribe = () => () => {};
const ROLE: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", OPERADOR: "Operador" };

export function StoreView({ d }: { d: StoreDetailData }) {
  const { cmd, pending } = useAdminCmd();
  const { base } = useAdminEnv();
  const toast = useToast();
  const s = d.sub;
  // plano único: as ações sempre usam o plano atual, mensal
  const plan: PlanId = DEFAULT_PLAN;
  const cycle: Cycle = "MENSAL";
  const [amount, setAmount] = useState("");
  const [until, setUntil] = useState("");
  const [note, setNote] = useState(s.internalNote ?? "");
  const [suspending, setSuspending] = useState(false);
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const cents = () => {
    if (!amount.trim()) return undefined;
    const c = Math.round(Number(amount.replace(/\./g, "").replace(",", ".")) * 100);
    return Number.isFinite(c) ? c : undefined;
  };
  const resetOwner = async (email: string) => {
    const r = await cmd<{ tempPassword?: string; message?: string }>({ type: "resetOwnerPassword", orgId: d.org.id, email }, "Senha temporária criada.");
    if (r?.tempPassword) setTemp({ email, password: r.tempPassword });
  };
  const open = d.invoices.filter((i) => i.status === "ABERTA" || i.status === "VENCIDA");

  return (
    <div className="space-y-6">
      <Link href={`${base}/lojas`} className="inline-flex items-center gap-1 text-sm font-medium text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4" /> Lojas
      </Link>
      <PageHeader
        title={d.org.name}
        subtitle={`Cliente desde ${fmtDate(d.org.createdAt)} · chat: /chat/${d.org.slug}${d.org.dataMode !== "REAL" ? " · demonstração" : ""}`}
        actions={<StatusBadge status={s.status} />}
      />

      {open.length > 0 && (
        <Notice tone="warning" title="Pagamento a confirmar">
          <span className="flex flex-wrap items-center gap-2">
            {open.map((i) => (
              <span key={i.id} className="flex items-center gap-2">
                {i.number}: {formatBRL(i.amountCents)} (vence {fmtDate(i.dueDate)})
                <Button size="sm" disabled={pending} onClick={() => cmd({ type: "confirmInvoice", invoiceId: i.id })}>
                  Confirmar pagamento
                </Button>
              </span>
            ))}
          </span>
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Assinatura" />
          <CardBody>
            <KeyValue
              items={[
                ["Plano", `${planOf(s.plan).name} (${s.cycle === "ANUAL" ? "anual" : "mensal"})`],
                ["Valor por mês", formatBRL(monthlyValueOf(s.plan, s.cycle))],
                ["Situação", <StatusBadge key="st" status={s.status} />],
                ["Próximo passo", nextStep(s)],
                ["Forma de pagamento", s.method ? METHOD_LABEL[s.method as PayMethod] ?? s.method : "—"],
                ["Total já recebido", formatBRL(d.receivedCents)],
                ["E-mail de cobrança", s.billingEmail ?? "administradores"],
                ["CPF/CNPJ", s.billingDocument ?? "—"],
                ...(s.nextPlan || s.nextCycle ? [["Na renovação", `${planOf(s.nextPlan ?? s.plan).name} ${(s.nextCycle ?? s.cycle) === "ANUAL" ? "anual" : "mensal"}`] as [string, string]] : []),
                ...(s.cancelReason ? [["Motivo do cancelamento", s.cancelReason] as [string, string]] : []),
                ["Último acesso", fmtDate(d.lastAccess)],
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Uso neste mês" />
          <CardBody className="space-y-3 text-sm">
            {[
              ["Pessoas na equipe", d.usage.users, planOf(s.plan).users],
              ["Conversas com IA", d.usage.aiConversations, planOf(s.plan).aiConversations],
              ["E-mails enviados", d.usage.emails, planOf(s.plan).emails],
            ].map(([label, used, limit]) => (
              <div key={label as string} className="flex justify-between">
                <span className="text-ink-2">{label}</span>
                <span className="font-figures text-ink">
                  {(used as number).toLocaleString("pt-BR")} <span className="text-ink-3">/ {limit === null ? "sem limite" : (limit as number).toLocaleString("pt-BR")}</span>
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Ações" subtitle="Tudo fica registrado no histórico da loja." />
        <CardBody className="space-y-6">
          <section className="space-y-3">
            <h3 className="font-semibold text-ink">Plano e ativação</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-[13px] font-semibold text-ink-2">Plano</p>
                <p className="rounded-lg bg-canvas px-3.5 py-2.5 text-sm text-ink-2">
                  <strong className="text-ink">{planOf(plan).name}</strong> — {formatBRL(priceOf(plan, cycle))}/mês
                </p>
              </div>
              <Field label="Valor recebido (R$)" htmlFor="s-amount" hint="Só para “ativar como paga”. Vazio: preço do plano.">
                <Input id="s-amount" inputMode="decimal" placeholder="ex.: 199,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={pending} onClick={() => cmd({ type: "activatePaid", orgId: d.org.id, plan, cycle, amountCents: cents(), note: note || undefined })}>
                Ativar como paga
              </Button>
              <Button variant="secondary" disabled={pending || (plan === s.plan && cycle === s.cycle)} onClick={() => cmd({ type: "setPlan", orgId: d.org.id, plan, cycle })}>
                Passar para o plano {planOf(plan).name}
              </Button>
            </div>
            <p className="text-xs text-ink-3">“Ativar como paga” abre um período a partir de hoje e registra a fatura como paga (ex.: cliente do beta que pagou por fora).</p>
          </section>

          <section className="grid gap-4 border-t border-line-2 pt-5 md:grid-cols-3">
            <div className="space-y-2">
              <h3 className="font-semibold text-ink">Cortesia</h3>
              <p className="text-xs text-ink-3">Sem cobrança. Deixe a data vazia para não ter fim.</p>
              <div className="flex gap-2">
                <Input type="date" aria-label="Cortesia até" value={until} onChange={(e) => setUntil(e.target.value)} />
                <Button variant="secondary" disabled={pending} onClick={() => cmd({ type: "courtesy", orgId: d.org.id, until: until || null, note: note || undefined })}>
                  Dar
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-ink">Acesso temporário</h3>
              <p className="text-xs text-ink-3">Libera por alguns dias sem pagamento (exceção).</p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={pending} onClick={() => cmd({ type: "extendTrial", orgId: d.org.id, days: 3 })}>
                  +3 dias
                </Button>
                <Button variant="secondary" size="sm" disabled={pending} onClick={() => cmd({ type: "extendTrial", orgId: d.org.id, days: 7 })}>
                  +7 dias
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-ink">Suspender</h3>
              <p className="text-xs text-ink-3">A loja fica só para consulta e o chat dela fecha. Nada é apagado.</p>
              <Button variant="ghost" className="text-bad" disabled={pending || s.status === "SUSPENSA"} onClick={() => setSuspending(true)}>
                Suspender loja
              </Button>
            </div>
          </section>

          <section className="space-y-2 border-t border-line-2 pt-5">
            <Field label="Anotação interna (só a equipe do Jett vê)" htmlFor="s-note">
              <Input id="s-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex.: cliente do beta, paga por Pix todo dia 5" />
            </Field>
            <Button size="sm" variant="ghost" disabled={pending || note === (s.internalNote ?? "")} onClick={() => cmd({ type: "note", orgId: d.org.id, note })}>
              Salvar anotação
            </Button>
          </section>
        </CardBody>
      </Card>

      <ChatCard orgId={d.org.id} slug={d.org.slug} chat={d.chat} />

      <Card>
        <CardHeader title="Faturas" />
        {d.invoices.length === 0 ? (
          <CardBody>
            <p className="text-sm text-ink-3">Nenhuma fatura.</p>
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Fatura</Th>
                <Th>Descrição</Th>
                <Th className="text-right">Valor</Th>
                <Th>Vence</Th>
                <Th>Situação</Th>
                <Th className="w-[1%]">
                  <span className="sr-only">Ações</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {d.invoices.map((i) => (
                <Tr key={i.id}>
                  <Td className="whitespace-nowrap font-mono text-xs">{i.number}</Td>
                  <Td>
                    {i.description}
                    {i.confirmedBy && <span className="block text-xs text-ink-3">confirmada por {i.confirmedBy}</span>}
                  </Td>
                  <Td className="text-right font-figures">{formatBRL(i.amountCents)}</Td>
                  <Td className="whitespace-nowrap">{fmtDate(i.dueDate)}</Td>
                  <Td>
                    <InvoiceBadge status={i.status} />
                    {i.paidAt && <span className="block text-xs text-ink-3">em {fmtDate(i.paidAt)}</span>}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {(i.status === "ABERTA" || i.status === "VENCIDA") && (
                      <span className="flex gap-1">
                        <Button size="sm" disabled={pending} onClick={() => cmd({ type: "confirmInvoice", invoiceId: i.id })}>
                          Confirmar
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => cmd({ type: "cancelInvoice", invoiceId: i.id })}>
                          Cancelar
                        </Button>
                      </span>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Equipe da loja" subtitle="Quem tem acesso. Dados dos clientes da loja não aparecem aqui." />
          <CardBody>
            <ul className="divide-y divide-line-2">
              {d.members.map((m) => (
                <li key={m.email} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{m.name}</span>
                    <span className="text-xs text-ink-3">
                      {m.email} · {ROLE[m.role] ?? m.role}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {!m.active && <Badge tone="neutral">Desativado</Badge>}
                    {m.role === "ADMIN" && m.active && (
                      <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} disabled={pending} onClick={() => resetOwner(m.email)}>
                        Nova senha
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Histórico" />
          <CardBody>
            {d.events.length === 0 ? (
              <p className="text-sm text-ink-3">Nada ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {d.events.map((e) => (
                  <li key={e.id} className="flex gap-3">
                    <span className="w-32 shrink-0 text-xs text-ink-3">{fmtDateTime(e.at)}</span>
                    <span className="text-ink-2">{ACTION_LABEL[e.action] ?? e.action}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={suspending}
        onClose={() => setSuspending(false)}
        onConfirm={async () => {
          await cmd({ type: "suspend", orgId: d.org.id });
          setSuspending(false);
        }}
        title={`Suspender ${d.org.name}?`}
        description="A loja fica só para consulta e o chat do site dela fecha até você ativar de novo. Nada é apagado."
        confirmLabel="Suspender"
        danger
      />
      {temp && (
        <Modal open onClose={() => setTemp(null)} title="Senha temporária criada" footer={<Button onClick={() => setTemp(null)}>Fechar</Button>}>
          <div className="space-y-3 text-sm text-ink-2">
            <p>
              Para <strong>{temp.email}</strong>:
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
              <code className="font-mono text-ink">{temp.password}</code>
              <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard?.writeText(temp.password).then(() => toast("Senha copiada.", "success"))}>
                Copiar
              </Button>
            </div>
            <Notice tone="warning">Envie por um canal privado: ela não aparece de novo. No próximo acesso a pessoa cria a própria senha.</Notice>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Chat do site da loja: ligado e ajustado pela equipe do Jett (a loja só vê o link e o código para o site). */
function ChatCard({ orgId, slug, chat }: { orgId: string; slug: string; chat: StoreDetailData["chat"] }) {
  const { cmd, pending } = useAdminCmd();
  const { demo } = useAdminEnv();
  const toast = useToast();
  const [greeting, setGreeting] = useState(chat.greeting);
  const set = (patch: Partial<StoreDetailData["chat"]>) => cmd({ type: "setChat", orgId, chat: patch });
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const url = `${demo ? "" : origin}/chat/${slug}`;
  return (
    <Card>
      <CardHeader
        title="Chat do site"
        subtitle="Página em que os clientes da loja conversam com a assistente. A loja vê o link e o código para colocar no site dela, mas não mexe aqui."
        icon={<MessageCircle className="size-4" />}
        actions={<Badge tone={chat.enabled ? "success" : "neutral"}>{chat.enabled ? "Ligado" : "Desligado"}</Badge>}
      />
      <CardBody className="space-y-4">
        <Field label="Mensagem de boas-vindas (opcional)" htmlFor="ch-greet" hint="Em branco: a assistente se apresenta com o nome da loja.">
          <div className="flex gap-2">
            <Input id="ch-greet" value={greeting} maxLength={300} onChange={(e) => setGreeting(e.target.value)} />
            <Button variant="secondary" disabled={pending || greeting === chat.greeting} onClick={() => set({ greeting })}>
              Salvar
            </Button>
          </div>
        </Field>
        <Checkbox
          label="Cadastrar clientes automaticamente"
          hint="Quem informar e-mail ou telefone no chat entra em Clientes da loja. Pedidos só aparecem depois que a equipe da loja confirmar a identidade."
          checked={chat.autoRegister}
          onChange={(v) => !pending && set({ autoRegister: v })}
        />
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm">
          <span className="text-ink-3">Link:</span>
          <code className="min-w-0 break-all font-mono text-ink">{url}</code>
          <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => navigator.clipboard?.writeText(url).then(() => toast("Link copiado.", "success"))}>
            Copiar
          </Button>
        </div>
        <div className="flex justify-end">
          {chat.enabled ? (
            <Button variant="danger" disabled={pending} onClick={() => set({ enabled: false })}>
              Desligar chat
            </Button>
          ) : (
            <Button disabled={pending} onClick={() => set({ enabled: true })}>
              Ligar chat do site
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
