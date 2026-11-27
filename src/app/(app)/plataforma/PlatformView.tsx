"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Receipt } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, KeyValue, Modal, Notice, PageHeader, Segmented, Select, StatStrip, Table, Td, Th, Tr, type Tone } from "@/components/ui";
import { api, useAction } from "@/lib/api";
import { formatBRL } from "@/lib/money";
import { INVOICE_LABEL, PLANS, PLAN_IDS, STATUS_LABEL, monthlyValueOf, type Cycle, type InvoiceStatus, type PlanId, type SubStatus } from "@/lib/plans";

type Inv = { id: string; number: string; description: string; amountCents: number; status: InvoiceStatus; dueDate: string; paidAt: string | null; confirmedBy: string | null; orgName?: string };
type Row = {
  id: string;
  name: string;
  slug: string;
  dataMode: string;
  createdAt: string;
  owner: { name: string; email: string } | null;
  subscription: { plan: PlanId; cycle: Cycle; status: SubStatus; trialEndsAt: string | null; periodEnd: string | null; cancelAtPeriodEnd: boolean; internalNote: string | null; method: string | null };
  usage: { users: number; aiConversations: number; emails: number };
  invoices: Inv[];
  lastAccess: string | null;
};
type Data = { rows: Row[]; mrrCents: number; pendingInvoices: Inv[] };

const TONE: Record<SubStatus, Tone> = { PENDENTE: "warning", TESTE: "info", ATIVA: "success", ATRASADA: "danger", SUSPENSA: "danger", CANCELADA: "neutral", CORTESIA: "purple" };
const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const FILTERS = [
  { key: "TODAS", label: "Todas" },
  { key: "PENDENTE", label: "Aguardando pagamento" },
  { key: "PAGANTES", label: "Pagantes" },
  { key: "PROBLEMA", label: "Atrasadas/suspensas" },
  { key: "CANCELADA", label: "Canceladas" },
];

export function PlatformView({ data, mode, pixConfigured }: { data: Data; mode: string; pixConfigured: boolean }) {
  const [filter, setFilter] = useState("TODAS");
  const [openId, setOpenId] = useState<string | null>(null);
  const { run, pending } = useAction();
  const cmd = (body: Record<string, unknown>) => run(() => api<{ message: string }>("/api/platform", { body }), (r) => r.message);
  const real = data.rows.filter((r) => r.dataMode === "REAL");
  const count = (f: (r: Row) => boolean) => real.filter(f).length;
  const shown = data.rows.filter((r) =>
    filter === "TODAS" ? true : filter === "PAGANTES" ? r.subscription.status === "ATIVA" : filter === "PROBLEMA" ? ["ATRASADA", "SUSPENSA"].includes(r.subscription.status) : r.subscription.status === filter,
  );
  const selected = data.rows.find((r) => r.id === openId) ?? null;
  return (
    <div className="mx-auto max-w-[1300px] space-y-5">
      <PageHeader title="Plataforma" subtitle="Só para a equipe do Jett: as lojas que assinam, quem está em teste e os pagamentos a confirmar." />
      {mode === "simulation" && <Notice tone="warning">Cobrança em modo de simulação (BILLING_MODE). Em produção use BILLING_MODE=manual.</Notice>}
      {mode === "manual" && !pixConfigured && <Notice tone="warning">Configure BILLING_PIX_KEY e BILLING_PIX_HOLDER no servidor para a chave Pix aparecer nas faturas das lojas.</Notice>}

      <StatStrip
        cols="md:grid-cols-5"
        items={[
          { label: "Receita mensal recorrente", value: formatBRL(data.mrrCents), hint: "anuais contam 1/12" },
          { label: "Lojas pagantes", value: String(count((r) => r.subscription.status === "ATIVA" || r.subscription.status === "ATRASADA")) },
          { label: "Aguardando 1º pagamento", value: String(count((r) => r.subscription.status === "PENDENTE")), tone: "warning" },
          { label: "Atrasadas ou suspensas", value: String(count((r) => ["ATRASADA", "SUSPENSA"].includes(r.subscription.status))), tone: "danger" },
          { label: "Pagamentos a confirmar", value: String(data.pendingInvoices.length), tone: data.pendingInvoices.length ? "warning" : "neutral" },
        ]}
      />

      <Card>
        <CardHeader title="Pagamentos a confirmar" subtitle="Confira o Pix recebido no banco e confirme aqui. A loja é liberada na hora." icon={<Receipt className="size-4" />} />
        {data.pendingInvoices.length === 0 ? (
          <CardBody>
            <p className="text-sm text-ink-3">Nenhuma fatura em aberto.</p>
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Loja</Th>
                <Th>Fatura</Th>
                <Th className="text-right">Valor</Th>
                <Th>Vencimento</Th>
                <Th>Situação</Th>
                <Th className="w-[1%]">
                  <span className="sr-only">Ações</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.pendingInvoices.map((i) => (
                <Tr key={i.id}>
                  <Td className="font-medium text-ink">{i.orgName}</Td>
                  <Td>
                    <span className="font-mono text-xs">{i.number}</span>
                    <span className="block text-xs text-ink-3">{i.description}</span>
                  </Td>
                  <Td className="text-right font-figures">{formatBRL(i.amountCents)}</Td>
                  <Td className="whitespace-nowrap">{d(i.dueDate)}</Td>
                  <Td>
                    <Badge tone={i.status === "VENCIDA" ? "danger" : "warning"}>{INVOICE_LABEL[i.status]}</Badge>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <Button size="sm" icon={<CheckCircle2 className="size-4" />} disabled={pending} onClick={() => cmd({ type: "confirmInvoice", invoiceId: i.id })}>
                      Confirmar pagamento
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Lojas" />
        <div className="-mt-1 overflow-x-auto px-5 pb-3">
          <Segmented label="Filtrar lojas" value={filter} onChange={setFilter} options={FILTERS} />
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Loja</Th>
              <Th>Plano</Th>
              <Th>Situação</Th>
              <Th>Próximo passo</Th>
              <Th className="text-right">Equipe</Th>
              <Th className="text-right">Conversas IA no mês</Th>
              <Th className="w-[1%]">
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <p className="font-medium text-ink">
                    {r.name} {r.dataMode !== "REAL" && <span className="text-xs font-normal text-ink-3">(demonstração)</span>}
                  </p>
                  <p className="text-xs text-ink-3">{r.owner ? `${r.owner.name} · ${r.owner.email}` : "sem administrador"}</p>
                </Td>
                <Td>
                  {PLANS[r.subscription.plan].name}
                  <span className="block text-xs text-ink-3">{r.subscription.cycle === "ANUAL" ? "anual" : "mensal"}</span>
                </Td>
                <Td>
                  <Badge tone={TONE[r.subscription.status]}>{STATUS_LABEL[r.subscription.status]}</Badge>
                </Td>
                <Td className="text-sm text-ink-2">{next(r)}</Td>
                <Td className="text-right font-figures">
                  {r.usage.users}
                  {PLANS[r.subscription.plan].users ? `/${PLANS[r.subscription.plan].users}` : ""}
                </Td>
                <Td className="text-right font-figures">{r.usage.aiConversations.toLocaleString("pt-BR")}</Td>
                <Td>
                  <Button size="sm" variant="ghost" onClick={() => setOpenId(r.id)}>
                    Gerenciar
                  </Button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {selected && <ManageModal key={selected.id + selected.subscription.status + selected.subscription.plan} row={selected} onClose={() => setOpenId(null)} cmd={cmd} pending={pending} />}
    </div>
  );
}

function next(r: Row) {
  const s = r.subscription;
  if (s.status === "PENDENTE") return "Aguardando 1º pagamento";
  if (s.status === "TESTE") return `Acesso temporário até ${d(s.trialEndsAt)}`;
  if (s.status === "CORTESIA") return `Cortesia até ${d(s.periodEnd)}`;
  if (s.status === "ATRASADA") return "Fatura vencida";
  if (s.status === "SUSPENSA") return "Só consulta";
  if (s.status === "ATIVA") return `${s.cancelAtPeriodEnd ? "Termina em" : "Renova em"} ${d(s.periodEnd)}`;
  return "—";
}

function ManageModal({ row, onClose, cmd, pending }: { row: Row; onClose: () => void; cmd: (b: Record<string, unknown>) => Promise<unknown>; pending: boolean }) {
  const s = row.subscription;
  const [plan, setPlan] = useState<PlanId>(s.plan);
  const [cycle, setCycle] = useState<Cycle>(s.cycle);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState(s.internalNote ?? "");
  const [until, setUntil] = useState("");
  const act = async (body: Record<string, unknown>) => {
    await cmd(body);
  };
  return (
    <Modal open onClose={onClose} title={row.name} description={row.owner ? `${row.owner.name} · ${row.owner.email}` : undefined} size="lg" footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="space-y-5">
        <KeyValue
          items={[
            ["Situação", <Badge key="s" tone={TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>],
            ["Plano", `${PLANS[s.plan].name} (${s.cycle === "ANUAL" ? "anual" : "mensal"}) · ${formatBRL(monthlyValueOf(s.plan, s.cycle))}/mês`],
            ["Próximo passo", next(row)],
            ["Cliente desde", d(row.createdAt)],
            ["Último acesso", d(row.lastAccess)],
            ["Endereço do chat", `/chat/${row.slug}`],
          ]}
        />

        <section className="space-y-3 rounded-xl border border-line p-4">
          <h3 className="font-semibold text-ink">Ativar como paga</h3>
          <p className="text-xs text-ink-3">Para quem já pagou por fora (ex.: clientes do beta). Abre um período a partir de hoje e registra a fatura como paga.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Plano" htmlFor="p-plan">
              <Select id="p-plan" value={plan} onChange={(e) => setPlan(e.target.value as PlanId)}>
                {PLAN_IDS.map((id) => (
                  <option key={id} value={id}>
                    {PLANS[id].name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cobrança" htmlFor="p-cycle">
              <Select id="p-cycle" value={cycle} onChange={(e) => setCycle(e.target.value as Cycle)}>
                <option value="MENSAL">Mensal</option>
                <option value="ANUAL">Anual</option>
              </Select>
            </Field>
            <Field label="Valor recebido (R$)" htmlFor="p-amount" hint="Vazio: preço do plano.">
              <Input id="p-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex.: 199,00" />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pending}
              onClick={() => {
                const cents = amount.trim() ? Math.round(Number(amount.replace(/\./g, "").replace(",", ".")) * 100) : undefined;
                act({ type: "activatePaid", orgId: row.id, plan, cycle, amountCents: Number.isFinite(cents) ? cents : undefined, note: note || undefined });
              }}
            >
              Ativar como paga
            </Button>
            <Button variant="secondary" disabled={pending || (plan === s.plan && cycle === s.cycle)} onClick={() => act({ type: "setPlan", orgId: row.id, plan, cycle })}>
              Só trocar o plano
            </Button>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-line p-4">
            <h3 className="font-semibold text-ink">Acesso temporário</h3>
            <p className="text-xs text-ink-3">Libera a loja por alguns dias sem pagamento (exceção; o normal é confirmar o Pix).</p>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => act({ type: "extendTrial", orgId: row.id, days: 7 })}>
                +7 dias
              </Button>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => act({ type: "extendTrial", orgId: row.id, days: 14 })}>
                +14 dias
              </Button>
            </div>
          </div>
          <div className="space-y-2 rounded-xl border border-line p-4">
            <h3 className="font-semibold text-ink">Cortesia</h3>
            <p className="text-xs text-ink-3">Sem cobrança até a data escolhida.</p>
            <div className="flex gap-2">
              <Input type="date" aria-label="Cortesia até" value={until} onChange={(e) => setUntil(e.target.value)} />
              <Button size="sm" variant="secondary" disabled={pending || !until} onClick={() => act({ type: "courtesy", orgId: row.id, until, note: note || undefined })}>
                Dar
              </Button>
            </div>
          </div>
        </section>

        <section className="space-y-2">
          <Field label="Anotação interna (só a equipe do Jett vê)" htmlFor="p-note">
            <Input id="p-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex.: cliente do beta, paga por Pix todo dia 5" />
          </Field>
          <Button size="sm" variant="ghost" disabled={pending || note === (s.internalNote ?? "")} onClick={() => act({ type: "note", orgId: row.id, note })}>
            Salvar anotação
          </Button>
        </section>

        {row.invoices.length > 0 && (
          <section>
            <h3 className="mb-2 font-semibold text-ink">Faturas</h3>
            <ul className="divide-y divide-line-2 rounded-xl border border-line">
              {row.invoices.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-mono text-xs">{i.number}</span> · {formatBRL(i.amountCents)} · vence {d(i.dueDate)}
                    {i.confirmedBy && <span className="block text-xs text-ink-3">confirmada por {i.confirmedBy}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={i.status === "PAGA" ? "success" : i.status === "CANCELADA" ? "neutral" : i.status === "VENCIDA" ? "danger" : "warning"}>{INVOICE_LABEL[i.status]}</Badge>
                    {(i.status === "ABERTA" || i.status === "VENCIDA") && (
                      <>
                        <Button size="sm" disabled={pending} onClick={() => act({ type: "confirmInvoice", invoiceId: i.id })}>
                          Confirmar
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => act({ type: "cancelInvoice", invoiceId: i.id })}>
                          Cancelar
                        </Button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="flex items-center gap-1.5 text-xs text-ink-3">
          <AlertTriangle className="size-3.5" /> Este painel não mostra dados dos clientes das lojas, só assinatura e uso.
        </p>
      </div>
    </Modal>
  );
}
