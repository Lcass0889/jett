"use client";

import { useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, KeyValue, Modal, Segmented, StatStrip, Table, Td, Th, Tr, type Tone } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { useMock } from "@/mockup/store";
import { today } from "@/mockup/logic";
import { PLANS, PLAN_IDS, STATUS_LABEL, daysBetween, extendTrial, fmtDate, mrrCents, readBilling, remindPayment, tenants, type SubStatus, type Tenant } from "@/mockup/billing";
import { PublicFrame, SimHint } from "../_components/PublicFrame";

const TONE: Record<SubStatus, Tone> = { TESTE: "info", ATIVA: "success", ATRASADA: "danger", CANCELADA: "neutral", SUSPENSA: "danger" };
const FILTERS = [
  { key: "TODAS", label: "Todas" },
  { key: "TESTE", label: "Em teste" },
  { key: "ATIVA", label: "Pagantes" },
  { key: "ATRASADA", label: "Atrasadas" },
  { key: "CANCELADA", label: "Canceladas" },
];

export default function PlataformaPage() {
  const { state } = useMock();
  const list = tenants(state);
  const t = today(state);
  const [filter, setFilter] = useState("TODAS");
  const [open, setOpen] = useState<string | null>(null);
  const paying = list.filter((x) => x.status === "ATIVA" || x.status === "ATRASADA");
  const trial = list.filter((x) => x.status === "TESTE");
  const late = list.filter((x) => x.status === "ATRASADA");
  const attention = [
    ...trial.filter((x) => x.trialEndsAt && daysBetween(t, x.trialEndsAt) <= 3).map((x) => ({ x, text: `teste termina em ${Math.max(0, daysBetween(t, x.trialEndsAt!))} dia(s)` })),
    ...late.map((x) => ({ x, text: `fatura vencida${x.nextCharge ? ` em ${fmtDate(x.nextCharge)}` : ""}` })),
  ];
  const shown = list.filter((x) => filter === "TODAS" || x.status === filter);
  const selected = list.find((x) => x.id === open) ?? null;

  return (
    <PublicFrame brand="xiters" wide footer={false}>
      <div className="mb-5">
        <h1 className="text-2xl font-semibold text-ink">Painel da plataforma</h1>
        <p className="mt-1 text-sm text-ink-3">Só para a equipe do Jett: as lojas que assinam o sistema, quem está em teste e quem precisa de atenção.</p>
      </div>
      <SimHint className="mb-5">Lojas fictícias. A primeira linha é a loja desta demonstração e muda conforme o plano escolhido em Configurações → Plano e cobrança.</SimHint>

      <StatStrip
        className="mb-5"
        cols="md:grid-cols-5"
        items={[
          { label: "Receita mensal recorrente", value: formatBRL(mrrCents(list)), hint: "planos anuais contam 1/12" },
          { label: "Lojas pagantes", value: String(paying.length) },
          { label: "Em teste grátis", value: String(trial.length), tone: "info" },
          { label: "Pagamento atrasado", value: String(late.length), tone: late.length ? "danger" : "neutral" },
          { label: "Canceladas", value: String(list.filter((x) => x.status === "CANCELADA").length) },
        ]}
      />

      <div className="mb-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Precisam de atenção" icon={<AlertTriangle className="size-4" />} />
          <CardBody>
            {attention.length === 0 ? (
              <p className="text-sm text-ink-3">Nada pendente agora.</p>
            ) : (
              <ul className="divide-y divide-line-2">
                {attention.map(({ x, text }) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{x.name}</span>
                      <span className="text-xs text-ink-3">
                        {PLANS[x.plan].name} · {text}
                      </span>
                    </span>
                    <Button size="sm" variant="secondary" onClick={() => setOpen(x.id)}>
                      Abrir
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Receita por plano" />
          <CardBody className="space-y-3">
            {PLAN_IDS.map((id) => {
              const ofPlan = paying.filter((x) => x.plan === id);
              const cents = mrrCents(ofPlan);
              const total = mrrCents(paying) || 1;
              return (
                <div key={id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-ink-2">
                      {PLANS[id].name} <span className="text-ink-3">· {ofPlan.length} loja(s)</span>
                    </span>
                    <span className="font-figures text-ink">{formatBRL(cents)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line-2">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((cents / total) * 100)}%` }} />
                  </div>
                </div>
              );
            })}
          </CardBody>
        </Card>
      </div>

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
              <Th className="text-right">Conversas IA no mês</Th>
              <Th className="w-[1%]">
                <span className="sr-only">Ações</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((x) => (
              <Tr key={x.id}>
                <Td>
                  <p className="font-medium text-ink">
                    {x.name} {x.you && <span className="text-xs font-normal text-ink-3">(esta demonstração)</span>}
                  </p>
                  <p className="text-xs text-ink-3">
                    {x.city} · {x.owner}
                  </p>
                </Td>
                <Td>
                  {PLANS[x.plan].name}
                  <span className="block text-xs text-ink-3">{x.cycle === "ANUAL" ? "anual" : "mensal"}</span>
                </Td>
                <Td>
                  <Badge tone={TONE[x.status]}>{STATUS_LABEL[x.status]}</Badge>
                </Td>
                <Td className="text-sm text-ink-2">{next(x)}</Td>
                <Td className="text-right font-figures">{x.aiUse.toLocaleString("pt-BR")}</Td>
                <Td>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(x.id)}>
                    Detalhes
                  </Button>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <TenantModal tenant={selected} onClose={() => setOpen(null)} />
    </PublicFrame>
  );
}

function next(x: Tenant) {
  if (x.status === "TESTE" && x.trialEndsAt) return `Teste até ${fmtDate(x.trialEndsAt)}`;
  if (x.status === "ATRASADA") return `Venceu em ${x.nextCharge ? fmtDate(x.nextCharge) : "—"}`;
  if (x.status === "ATIVA" && x.nextCharge) return `${x.ending ? "Cancelada; termina em" : "Cobrança em"} ${fmtDate(x.nextCharge)}`;
  return "—";
}

function TenantModal({ tenant, onClose }: { tenant: Tenant | null; onClose: () => void }) {
  const { state, run } = useMock();
  if (!tenant) return null;
  const reminded = readBilling(state).platform[tenant.id]?.reminded;
  const price = tenant.cycle === "ANUAL" ? PLANS[tenant.plan].yearlyMonthlyCents : PLANS[tenant.plan].monthlyCents;
  return (
    <Modal
      open
      onClose={onClose}
      title={tenant.name}
      description={`${tenant.city} · responsável: ${tenant.owner}`}
      footer={
        <>
          {tenant.status === "TESTE" && (
            <Button variant="secondary" icon={<Clock className="size-4" />} onClick={() => run((d) => extendTrial(d, tenant.id, 7), "Teste estendido por mais 7 dias.")}>
              Estender teste em 7 dias
            </Button>
          )}
          {tenant.status === "ATRASADA" && (
            <Button variant="secondary" disabled={!!reminded} onClick={() => run((d) => remindPayment(d, tenant.id), "Lembrete de pagamento registrado (simulado).")}>
              {reminded ? "Lembrete enviado" : "Enviar lembrete de pagamento"}
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
        </>
      }
    >
      <KeyValue
        items={[
          ["Plano", `${PLANS[tenant.plan].name} (${tenant.cycle === "ANUAL" ? "anual" : "mensal"})`],
          ["Situação", <Badge key="s" tone={TONE[tenant.status]}>{STATUS_LABEL[tenant.status]}</Badge>],
          ["Valor por mês", formatBRL(price)],
          ["Cliente desde", fmtDate(tenant.since)],
          ["Próximo passo", next(tenant)],
          ["Último acesso", fmtDate(tenant.lastSeen)],
          ["Pessoas na equipe", `${tenant.users}${PLANS[tenant.plan].users ? ` de ${PLANS[tenant.plan].users}` : ""}`],
          ["Conversas com IA no mês", `${tenant.aiUse.toLocaleString("pt-BR")} de ${PLANS[tenant.plan].aiConversations.toLocaleString("pt-BR")}`],
        ]}
      />
      <p className="mt-4 text-xs text-ink-3">O painel não mostra dados dos clientes das lojas, só a assinatura e o uso.</p>
    </Modal>
  );
}
