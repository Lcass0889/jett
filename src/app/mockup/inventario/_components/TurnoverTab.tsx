"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Select, Table, Td, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/MockShell";
import { AppliedFilters, InventoryFilterBar, useInventoryFilters } from "./filters";
import { FlagBadges, fmtNum } from "./shared";

const SIGNALS = ["REPOSICAO", "RUPTURA", "EXCESSO_COBERTURA", "ESTOQUE_BAIXO", "HISTORICO_INCOMPLETO"];

export function TurnoverTab() {
  const { state } = useMock();
  const f = useInventoryFilters();
  const [signal, setSignal] = useQueryParam("sinal", "");
  const cfg = state.settings.inventory;
  const rows = useMemo(
    () =>
      f.products
        .filter((p) => !signal || p.flags.includes(signal))
        .sort((a, b) => (a.coverageDays ?? Number.POSITIVE_INFINITY) - (b.coverageDays ?? Number.POSITIVE_INFINITY) || b.unitsSoldWindow - a.unitsSoldWindow),
    [f.products, signal],
  );
  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar f={f}>
            <div className="w-52">
              <Field label="Sinal" htmlFor="gi-sig">
                <Select id="gi-sig" value={signal} onChange={(e) => setSignal(e.target.value)}>
                  <option value="">Todos os SKUs</option>
                  <option value="REPOSICAO">Reposição de item com giro</option>
                  <option value="RUPTURA">Ruptura (sem saldo com demanda)</option>
                  <option value="EXCESSO_COBERTURA">Excesso de cobertura</option>
                  <option value="ESTOQUE_BAIXO">Estoque baixo</option>
                  <option value="HISTORICO_INCOMPLETO">Histórico incompleto</option>
                </Select>
              </Field>
            </div>
            <div className="w-44">
              <Field label="Janela de vendas" htmlFor="gi-win" hint="Definida em Configurações">
                <Select id="gi-win" value={String(cfg.salesWindowDays)} disabled>
                  <option value={String(cfg.salesWindowDays)}>{cfg.salesWindowDays} dias</option>
                </Select>
              </Field>
            </div>
            <ButtonLink size="sm" href={`${B}/configuracoes?tab=inventario`} className="mb-1">
              Alterar janela (30/60/90)
            </ButtonLink>
          </InventoryFilterBar>
          <AppliedFilters applied={f.applied} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title="Giro e cobertura por SKU"
          subtitle={`Referência ${formatDate(f.inv.ref)}. Vendas confirmadas líquidas de cancelamentos e devoluções (ajustes e transferências não contam). Projeção linear sob ritmo constante.`}
        />
        <Table>
          <thead>
            <tr>
              <Th>SKU</Th>
              <Th>Produto</Th>
              <Th align="right">Saldo</Th>
              <Th align="right">Vendidas ({cfg.salesWindowDays}d)</Th>
              <Th align="right">Vendas/dia</Th>
              <Th align="right">Cobertura</Th>
              <Th>Esgotamento estimado</Th>
              <Th align="right">Giro (período)</Th>
              <Th align="right">CMV janela</Th>
              <Th>Histórico</Th>
              <Th>Sinais</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <Tr key={`${p.productId}-${p.warehouseKey}`}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`${B}/inventario/sku/${p.productId}`} className="text-brand-700 hover:underline">
                    {p.sku}
                  </Link>
                </Td>
                <Td className="min-w-40">{p.productName}</Td>
                <Td align="right">{p.balance}</Td>
                <Td align="right">{p.unitsSoldWindow}</Td>
                <Td align="right">{fmtNum(p.velocity)}</Td>
                <Td align="right">{p.coverageDays == null ? <span className="text-ink-3">sem previsão</span> : `${fmtNum(p.coverageDays, 1)} dias`}</Td>
                <Td className="whitespace-nowrap">{p.depletionDate ? formatDate(p.depletionDate) : <span className="text-ink-3">sem previsão</span>}</Td>
                <Td align="right">{p.turnover == null ? <span className="text-ink-3">N/D</span> : `${fmtNum(p.turnover)}×`}</Td>
                <Td align="right">{formatBRL(p.cogsWindowCents)}</Td>
                <Td>{p.historyComplete ? <Badge tone="success">Completo</Badge> : <Badge tone="warning">Incompleto</Badge>}</Td>
                <Td>
                  <FlagBadges flags={p.flags} only={SIGNALS} />
                </Td>
              </Tr>
            ))}
            {!rows.length && (
              <tr>
                <Td colSpan={11}>
                  <EmptyState title="Nenhum SKU para os filtros" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <CardBody className="space-y-1 border-t border-line-2 text-xs text-ink-3">
          <p>
            <strong className="text-ink-2">Velocidade</strong> = unidades líquidas vendidas na janela ÷ {cfg.salesWindowDays} dias. <strong className="text-ink-2">Cobertura</strong> = saldo ÷ velocidade; saldo zero → 0; sem vendas na janela → “sem previsão” (nunca 0 nem data inventada).
          </p>
          <p>
            <strong className="text-ink-2">Giro</strong> = CMV da janela ÷ estoque médio a custo (média dos saldos diários reconstruídos); N/D quando faltam custos ou não há vendas. Rupturas e histórico incompleto podem subestimar a demanda.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
