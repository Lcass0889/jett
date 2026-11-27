"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, PageHeader, Segmented, Table, Td, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { InvoiceBadge, fmtDate, useAdminCmd } from "../../_components/shared";
import { useAdminEnv } from "../../_components/env";

export type PaymentRow = { id: string; number: string; organizationId: string; orgName: string; description: string; amountCents: number; status: string; dueDate: string; paidAt: string | null; confirmedBy: string | null };

export function PaymentsView({ rows, status }: { rows: PaymentRow[]; status: string }) {
  const router = useRouter();
  const { cmd, pending } = useAdminCmd();
  const { base } = useAdminEnv();
  const total = rows.reduce((a, r) => a + r.amountCents, 0);
  return (
    <div className="space-y-5">
      <PageHeader title="Pagamentos" subtitle="Faturas de todas as lojas. Confira o Pix no banco antes de confirmar." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="overflow-x-auto">
          <Segmented
            label="Situação das faturas"
            value={status}
            onChange={(k) => router.push(`${base}/pagamentos?situacao=${k}`)}
            options={[
              { key: "PENDENTES", label: "A confirmar" },
              { key: "PAGA", label: "Pagas" },
              { key: "CANCELADA", label: "Canceladas" },
              { key: "TODAS", label: "Todas" },
            ]}
          />
        </div>
        <p className="text-sm text-ink-3">
          {rows.length} fatura(s) · <span className="font-figures text-ink">{formatBRL(total)}</span>
        </p>
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={status === "PENDENTES" ? "Nada para confirmar" : "Nenhuma fatura"} />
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
              {rows.map((i) => (
                <Tr key={i.id}>
                  <Td>
                    <Link href={`${base}/lojas/${i.organizationId}`} className="font-medium text-ink hover:underline">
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
                    {i.paidAt && <span className="block text-xs text-ink-3">em {fmtDate(i.paidAt)}{i.confirmedBy ? ` · ${i.confirmedBy}` : ""}</span>}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {(i.status === "ABERTA" || i.status === "VENCIDA") && (
                      <span className="flex gap-1">
                        <Button size="sm" disabled={pending} onClick={() => cmd({ type: "confirmInvoice", invoiceId: i.id })}>
                          Confirmar pagamento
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
    </div>
  );
}
