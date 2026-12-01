"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button, Card, CardBody, CardHeader, Notice, PageHeader, StatStrip, Table, Td, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { type PlanId, planOf } from "@/lib/plans";
import { useAdminEnv } from "../_components/env";
import { ACTION_LABEL, InvoiceBadge, StatusBadge, fmtDate, fmtDateTime, useAdminCmd } from "../_components/shared";

export type OverviewData = {
  /** itens obrigatórios da Prontidão que faltam (só no sistema real) */
  setup?: { missing: string[] };
  mrrCents: number;
  receivedThisMonthCents: number;
  paymentsThisMonth: number;
  counts: { total: number; paying: number; pending: number; problem: number; courtesy: number; canceled: number; new30: number; canceled30: number };
  byPlan: { plan: PlanId; stores: number; mrrCents: number }[];
  pendingInvoices: { id: string; number: string; orgId: string; orgName: string; description: string; amountCents: number; dueDate: string; status: string }[];
  recentStores: { id: string; name: string; createdAt: string; status: string; plan: PlanId }[];
  activity: { id: string; at: string; action: string; orgName: string }[];
  mode: string;
};

export function OverviewView({ d }: { d: OverviewData }) {
  const { cmd, pending } = useAdminCmd();
  const { base, demo } = useAdminEnv();
  const totalMrr = d.mrrCents || 1;
  return (
    <div className="space-y-6">
      <PageHeader title="Visão geral" subtitle="Como está o negócio do Jett hoje." />
      {!demo && d.mode === "simulation" && <Notice tone="warning">Cobrança em modo de simulação (BILLING_MODE). Em produção ela é manual por Pix.</Notice>}
      {!!d.setup?.missing.length && (
        <Notice tone="warning" title={`Falta configurar: ${d.setup.missing.join(", ")}`}>
          Sem isso, o Jett não funciona por completo para as lojas.{" "}
          <Link href={`${base}/configuracoes`} className="font-semibold underline">
            Abrir Configurações → Prontidão
          </Link>
        </Notice>
      )}

      <StatStrip
        cols="md:grid-cols-4"
        items={[
          { label: "Receita mensal recorrente", value: formatBRL(d.mrrCents), hint: "anuais contam 1/12" },
          { label: "Recebido neste mês", value: formatBRL(d.receivedThisMonthCents), hint: `${d.paymentsThisMonth} pagamento(s)` },
          { label: "Lojas pagantes", value: String(d.counts.paying), hint: `${d.counts.total} lojas no total` },
          { label: "Pagamentos a confirmar", value: String(d.pendingInvoices.length), tone: d.pendingInvoices.length ? "warning" : "neutral", href: `${base}/pagamentos?situacao=PENDENTES` },
          { label: "Aguardando 1º pagamento", value: String(d.counts.pending), tone: d.counts.pending ? "warning" : "neutral", href: `${base}/lojas?situacao=PENDENTE` },
          { label: "Atrasadas ou suspensas", value: String(d.counts.problem), tone: d.counts.problem ? "danger" : "neutral", href: `${base}/lojas?situacao=PROBLEMA` },
          { label: "Lojas novas (30 dias)", value: String(d.counts.new30) },
          { label: "Cancelamentos (30 dias)", value: String(d.counts.canceled30), hint: `${d.counts.canceled} no total` },
        ]}
      />

      <Card>
        <CardHeader
          title="Pagamentos a confirmar"
          subtitle="Confira o Pix no banco e confirme. A loja é liberada na hora."
          actions={
            <Link href={`${base}/pagamentos`} className="text-sm font-medium text-brand-700 hover:underline">
              Todos os pagamentos
            </Link>
          }
        />
        {d.pendingInvoices.length === 0 ? (
          <CardBody>
            <p className="flex items-center gap-2 text-sm text-ink-3">
              <CheckCircle2 className="size-4 text-ok" /> Nada para confirmar agora.
            </p>
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Loja</Th>
                <Th>Fatura</Th>
                <Th className="text-right">Valor</Th>
                <Th>Vence</Th>
                <Th>Situação</Th>
                <Th className="w-[1%]">
                  <span className="sr-only">Ações</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {d.pendingInvoices.slice(0, 8).map((i) => (
                <Tr key={i.id}>
                  <Td>
                    <Link href={`${base}/lojas/${i.orgId}`} className="font-medium text-ink hover:underline">
                      {i.orgName}
                    </Link>
                  </Td>
                  <Td>
                    <span className="font-mono text-xs">{i.number}</span>
                    <span className="block text-xs text-ink-3">{i.description}</span>
                  </Td>
                  <Td className="text-right font-figures">{formatBRL(i.amountCents)}</Td>
                  <Td className="whitespace-nowrap">{fmtDate(i.dueDate)}</Td>
                  <Td>
                    <InvoiceBadge status={i.status} />
                  </Td>
                  <Td>
                    <Button size="sm" disabled={pending} onClick={() => cmd({ type: "confirmInvoice", invoiceId: i.id })}>
                      Confirmar pagamento
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Receita por plano" />
          <CardBody className="space-y-3">
            {d.byPlan.map((p) => (
              <div key={p.plan}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-ink-2">
                    {planOf(p.plan).name} <span className="text-ink-3">· {p.stores} loja(s)</span>
                  </span>
                  <span className="font-figures text-ink">{formatBRL(p.mrrCents)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-line-2">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${Math.round((p.mrrCents / totalMrr) * 100)}%` }} />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Lojas mais recentes"
            actions={
              <Link href={`${base}/lojas`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
                Ver lojas <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <CardBody>
            {d.recentStores.length === 0 ? (
              <p className="text-sm text-ink-3">Nenhuma loja ainda. Crie em Lojas → Nova loja.</p>
            ) : (
              <ul className="divide-y divide-line-2">
                {d.recentStores.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <Link href={`${base}/lojas/${s.id}`} className="min-w-0">
                      <span className="block truncate font-medium text-ink hover:underline">{s.name}</span>
                      <span className="text-xs text-ink-3">
                        {planOf(s.plan)?.name} · desde {fmtDate(s.createdAt)}
                      </span>
                    </Link>
                    <StatusBadge status={s.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Atividade recente" subtitle="Cadastros, pagamentos e mudanças de assinatura." />
        <CardBody>
          {d.activity.length === 0 ? (
            <p className="text-sm text-ink-3">Nada ainda.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.activity.map((e) => (
                <li key={e.id} className="flex flex-wrap gap-x-3">
                  <span className="w-32 shrink-0 text-xs text-ink-3">{fmtDateTime(e.at)}</span>
                  <span className="font-medium text-ink">{e.orgName}</span>
                  <span className="text-ink-2">{ACTION_LABEL[e.action] ?? e.action}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
