"use client";

import Link from "next/link";
import { CalendarClock, Gift, PackageMinus, PackageX, PlugZap, QrCode, ShoppingCart, Sunrise, type LucideIcon } from "lucide-react";
import { Badge, EmptyState, Table, Td, Th, Tr, cx, type Tone } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { AUTO_META, MODE_INFO, OUTCOME_LABEL, type AutoId, type AutoMode, type AutoOutcome, type MAutoRun } from "@/mockup/extra-automacoes";
import { withBase } from "@/mockup/base";

export const AUTO_ICON: Record<AutoId, LucideIcon> = { SYNC_FALHA: PlugZap, RESUMO_DIARIO: Sunrise, ESTOQUE_ACABANDO: PackageMinus, ESTOQUE_PARADO: PackageX, PIX_PENDENTE: QrCode, CARRINHO: ShoppingCart, BOAS_VINDAS: Gift, PARCELA: CalendarClock };

export function AutoIcon({ id, size = "md" }: { id: AutoId; size?: "md" | "lg" }) {
  const Icon = AUTO_ICON[id];
  const team = AUTO_META[id].audience === "EQUIPE";
  return (
    <span className={cx("grid shrink-0 place-items-center rounded-xl", size === "lg" ? "size-12" : "size-10", team ? "bg-line-2 text-ink-2" : "bg-brand-50 text-brand")} aria-hidden>
      <Icon className={size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}

const MODE_TONE: Record<AutoMode, Tone> = { DESLIGADA: "neutral", LIGADA: "success", RASCUNHO: "warning", REGRA: "success" };
export function ModeBadge({ mode }: { mode: AutoMode }) {
  return (
    <Badge tone={MODE_TONE[mode]} withIcon={false}>
      {MODE_INFO[mode].short}
    </Badge>
  );
}

const OUTCOME_TONE: Record<AutoOutcome, Tone> = { ENVIADO: "success", AGENDADO: "info", RASCUNHO: "warning", ALERTA: "danger", RESOLVIDO: "success", IGNORADO: "neutral" };

export function RunsTable({ runs, showName = true }: { runs: MAutoRun[]; showName?: boolean }) {
  if (!runs.length) return <EmptyState title="Nada aconteceu ainda" description="Quando a automação rodar, cada envio, rascunho ou aviso aparece aqui." />;
  return (
    <Table>
      <thead>
        <tr>
          <Th>Quando</Th>
          {showName && <Th>Automação</Th>}
          <Th>Resultado</Th>
          <Th>O que aconteceu</Th>
          <Th align="right">Venda trazida</Th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => (
          <Tr key={r.id}>
            <Td className="whitespace-nowrap text-ink-3">{formatDateTime(r.at)}</Td>
            {showName && <Td className="whitespace-nowrap font-medium">{AUTO_META[r.auto].name}</Td>}
            <Td>
              <Badge tone={OUTCOME_TONE[r.outcome]} withIcon={false}>
                {OUTCOME_LABEL[r.outcome]}
              </Badge>
            </Td>
            <Td className="min-w-[260px] text-ink-2">
              {r.detail}
              {r.href && (
                <>
                  {" "}
                  <Link href={withBase(r.href)} className="font-medium text-brand underline-offset-2 hover:underline">
                    Abrir
                  </Link>
                </>
              )}
            </Td>
            <Td align="right" className="tabular">
              {r.revenueCents ? formatBRL(r.revenueCents) : "—"}
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}
