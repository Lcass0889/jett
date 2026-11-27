"use client";

import Link from "next/link";
import { Badge, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Pagination, Select, Table, Td, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { AppliedFilters, InventoryFilterBar, appliedFilters, type FilterOptions } from "./filters";
import { FlagBadges, flagsOf, fmtNum, useUrl, type Any } from "./shared";

const SIGNALS = ["REPOSICAO", "RUPTURA", "EXCESSO_COBERTURA", "ESTOQUE_BAIXO", "HISTORICO_INCOMPLETO"];

export function TurnoverTab({ stock, settings, refDate: ref, options }: { stock: Any; settings: Any; refDate: string; options: FilterOptions }) {
  const { get, set } = useUrl();
  const sort = get("ordem", "cobertura");
  const dir = get("dir", "asc");
  const th = (label: string, key: string, num = true) => (
    <Th align={num ? "right" : "left"} onClick={() => set({ ordem: key, dir: sort === key ? (dir === "asc" ? "desc" : "asc") : "asc" })} sorted={sort === key ? (dir as "asc" | "desc") : null}>
      {label}
    </Th>
  );
  return (
    <div className="space-y-5">
      <Card>
        <CardBody className="space-y-3 py-4">
          <InventoryFilterBar options={options}>
            <div className="w-52">
              <Field label="Sinal" htmlFor="gi-sig">
                <Select id="gi-sig" value={get("filtro", "TODOS")} onChange={(e) => set({ filtro: e.target.value === "TODOS" ? null : e.target.value })}>
                  <option value="TODOS">Todos os SKUs</option>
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
                <Select id="gi-win" value={String(settings.salesWindowDays)} disabled>
                  <option value={String(settings.salesWindowDays)}>{settings.salesWindowDays} dias</option>
                </Select>
              </Field>
            </div>
            <ButtonLink size="sm" href="/configuracoes?tab=inventario" className="mb-1">
              Alterar janela (30/60/90)
            </ButtonLink>
          </InventoryFilterBar>
          <AppliedFilters applied={appliedFilters(options, get)} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Giro e cobertura por SKU" subtitle={`Referência ${formatDate(ref)}. Vendas confirmadas líquidas de cancelamentos e devoluções (ajustes e transferências não contam). Projeção linear sob ritmo constante.`} />
        <Table>
          <thead>
            <tr>
              {th("SKU", "sku", false)}
              <Th>Produto</Th>
              {th("Saldo", "saldo")}
              <Th align="right">Vendidas ({settings.salesWindowDays}d)</Th>
              {th("Vendas/dia", "velocidade")}
              {th("Cobertura", "cobertura")}
              <Th>Esgotamento estimado</Th>
              {th("Giro (período)", "giro")}
              <Th align="right">CMV janela</Th>
              <Th>Histórico</Th>
              <Th>Sinais</Th>
            </tr>
          </thead>
          <tbody>
            {(stock.items as Any[]).map((p) => (
              <Tr key={p.id}>
                <Td className="whitespace-nowrap font-medium">
                  <Link href={`/inventario/sku/${p.productId}`} className="text-brand-700 hover:underline">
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
                  <FlagBadges flags={flagsOf(p.flags)} only={SIGNALS} />
                </Td>
              </Tr>
            ))}
            {!stock.items.length && (
              <tr>
                <Td colSpan={11}>
                  <EmptyState title="Nenhum SKU para os filtros" />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <Pagination page={stock.page} pageSize={stock.pageSize} total={stock.total} onPage={(p) => set({ pagina: String(p) })} />
        <CardBody className="space-y-1 border-t border-line-2 text-xs text-ink-3">
          <p>
            <strong className="text-ink-2">Velocidade</strong> = unidades líquidas vendidas na janela ÷ {settings.salesWindowDays} dias. <strong className="text-ink-2">Cobertura</strong> = saldo ÷ velocidade; saldo zero → 0; sem vendas na janela → “sem previsão” (nunca 0 nem data inventada).
          </p>
          <p>
            <strong className="text-ink-2">Giro</strong> = CMV da janela ÷ estoque médio a custo (média dos saldos diários reconstruídos); N/D quando faltam custos ou não há vendas. Rupturas e histórico incompleto podem subestimar a demanda.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
