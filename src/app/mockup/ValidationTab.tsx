"use client";

import { useState } from "react";
import { FlaskConical, Plus } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Table, Td, Th, Tr } from "@/components/ui";
import { formatBRL, formatPct } from "@/lib/money";
import { useMock } from "@/mockup/store";
import { inventory } from "@/mockup/selectors";
import { can, nowIso, uid, audit, MockError } from "@/mockup/logic";

function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Seção de validação do MVP (seção 14): distingue piloto real de dados demonstrativos; N/D sem amostra. */
export function ValidationTab() {
  const { state, run } = useMock();
  const [form, setForm] = useState({ taskName: "", condition: "ANTES", durationSec: "", errors: "0" });
  const inv = inventory(state);
  const pilot = state.pilot.filter((p) => p.source === "PILOTO");
  const demo = state.pilot.filter((p) => p.source === "DEMONSTRATIVO");
  const tasks = [...new Set(state.pilot.map((p) => p.taskName))];

  const eligible = state.conversations.filter((c) => c.status === "RESOLVED");
  const aiOnly = eligible.filter((c) => c.resolutionMode === "AI_ONLY").length;
  const forwarded = state.conversations.filter((c) => c.messages.some((m) => m.author === "SYSTEM" && m.content.startsWith("Encaminhado"))).length;
  const sat = state.satisfaction;
  const campaignRecipients = state.campaigns.flatMap((c) => c.recipients.filter((r) => r.state === "ENVIADO_SIMULADO"));
  const attributed = campaignRecipients.filter((r) => r.attributedOrderId).length;
  const usage = state.audit.reduce<Record<string, number>>((acc, a) => {
    const mod = a.action.split(".")[0];
    acc[mod] = (acc[mod] ?? 0) + 1;
    return acc;
  }, {});

  const rows: { name: string; target: string; value: string; denom: string; note: string }[] = [
    {
      name: "Redução de tempo de atendimento",
      target: "50%",
      value: (() => {
        const before = median(pilot.filter((p) => p.condition === "ANTES").map((p) => p.durationSec));
        const after = median(pilot.filter((p) => p.condition === "DEPOIS").map((p) => p.durationSec));
        return before && after != null ? formatPct(1 - after / before) : "N/D";
      })(),
      denom: `${pilot.length} medição(ões) de piloto`,
      note: "Mediana antes vs. depois em tarefas equivalentes. Sem medições de piloto, N/D.",
    },
    { name: "Resolução automática (dashboard)", target: "—", value: formatPct(eligible.length ? aiOnly / eligible.length : null), denom: `${aiOnly}/${eligible.length} conversas resolvidas`, note: "Dados demonstrativos. Não é a taxa elegível do piloto (denominador distinto)." },
    { name: "Resolução automática de dúvidas elegíveis (piloto)", target: "70%", value: "N/D", denom: "0 conversas elegíveis avaliadas", note: "Requer revisão humana de elegibilidade e correção no piloto." },
    { name: "Correção de respostas", target: "95%", value: "N/D", denom: "0 respostas avaliadas", note: "Requer avaliação humana registrada." },
    { name: "Ações que violam regras", target: "0 no conjunto de teste", value: "Ver testes automatizados", denom: "suíte T04, T12, T15–T17, T29, T33", note: "Resultados reportados pela execução dos testes do MVP." },
    { name: "Taxa de encaminhamento", target: "—", value: formatPct(state.conversations.length ? forwarded / state.conversations.length : null), denom: `${forwarded}/${state.conversations.length} conversas`, note: "Dados demonstrativos." },
    { name: "Satisfação", target: "—", value: sat.length ? (sat.reduce((a, s) => a + s.score, 0) / sat.length).toFixed(1) : "N/D", denom: `${sat.length} resposta(s)`, note: "Nota média 1–5; registros manuais/simulados identificados." },
    { name: "Conversão de campanha", target: "—", value: campaignRecipients.length ? formatPct(attributed / campaignRecipients.length) : "N/D", denom: `${attributed}/${campaignRecipients.length} destinatários (envio simulado)`, note: "Somente compras com atribuição informada; envio simulado, sem causalidade presumida." },
    { name: "Capital parado identificado", target: "—", value: formatBRL(inv.cards.stagnantCapital), denom: `${inv.cards.stagnantLots} lote(s), soma deduplicada`, note: "Redução de capital exige comparação entre datas; não há baseline registrado." },
    { name: "Tempo para localizar estoque parado e pago", target: "Redução de 50% (proposta)", value: "N/D", denom: "0 medições", note: "Registrar tarefas cronometradas abaixo." },
    { name: "Precisão de idade, giro e saldos", target: "100% nos casos de referência", value: "Ver teste T21/T22", denom: "casos de referência automatizados", note: "Previsões futuras avaliadas separadamente contra vendas observadas." },
    { name: "Intenção de uso/pagamento", target: "A investigar", value: "N/D", denom: "—", note: "Entrevistas com potenciais clientes; não presumir disposição a pagar." },
  ];

  const add = () =>
    run((d) => {
      if (!can(d, "pilot:write")) throw new MockError("Somente gestor ou administrador registra medições.");
      const dur = Number(form.durationSec);
      if (!form.taskName.trim() || !Number.isFinite(dur) || dur <= 0) throw new MockError("Informe a tarefa e a duração em segundos.");
      d.pilot.unshift({ id: uid("plt"), taskName: form.taskName.trim(), condition: form.condition as "ANTES" | "DEPOIS", durationSec: Math.round(dur), errors: Number(form.errors) || 0, source: "PILOTO", createdAt: nowIso() });
      audit(d, "piloto.medicao", "Validação", `${form.taskName} — ${form.condition} — ${dur}s`);
    }, "Medição registrada.");

  return (
    <div className="space-y-5">
      <Notice tone="warning" title="Dados demonstrativos — não são resultados de negócio">
        A organização está em modo de demonstração. Os indicadores abaixo mostram a instrumentação e os denominadores. Metas são propostas sujeitas à validação do grupo; nenhum ganho é apresentado como comprovado.
      </Notice>
      <Card>
        <CardHeader title="Métricas de validação (seção 14)" subtitle="Valor observado, denominador e observações" icon={<FlaskConical className="size-4" />} />
        <Table>
          <thead>
            <tr>
              <Th>Indicador</Th>
              <Th>Meta inicial</Th>
              <Th>Observado</Th>
              <Th>Amostra / denominador</Th>
              <Th>Observação</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Tr key={r.name}>
                <Td className="font-medium">{r.name}</Td>
                <Td className="whitespace-nowrap text-ink-2">{r.target}</Td>
                <Td className="whitespace-nowrap">{r.value === "N/D" ? <Badge withIcon={false}>N/D</Badge> : r.value}</Td>
                <Td className="text-ink-2">{r.denom}</Td>
                <Td className="max-w-sm text-xs text-ink-3">{r.note}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Tarefas cronometradas" subtitle="Registros de piloto (antes/depois) e exemplos demonstrativos identificados" />
          <Table>
            <thead>
              <tr>
                <Th>Tarefa</Th>
                <Th>Condição</Th>
                <Th align="right">Duração</Th>
                <Th>Origem</Th>
              </tr>
            </thead>
            <tbody>
              {[...pilot, ...demo].map((p) => (
                <Tr key={p.id}>
                  <Td>{p.taskName}</Td>
                  <Td>{p.condition === "ANTES" ? "Antes" : "Depois"}</Td>
                  <Td align="right">{p.durationSec}s</Td>
                  <Td>{p.source === "PILOTO" ? <Badge tone="success">Piloto</Badge> : <Badge tone="warning">Demonstrativo</Badge>}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          {can(state, "pilot:write") && (
            <CardBody className="grid gap-3 border-t border-line-2 sm:grid-cols-4">
              <Field label="Tarefa" htmlFor="pt">
                <Input id="pt" list="tarefas" value={form.taskName} onChange={(e) => setForm({ ...form, taskName: e.target.value })} placeholder="Ex.: localizar estoque pago e parado" />
                <datalist id="tarefas">{tasks.map((t) => <option key={t} value={t} />)}</datalist>
              </Field>
              <Field label="Condição" htmlFor="pc">
                <Select id="pc" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                  <option value="ANTES">Antes (sem Jett)</option>
                  <option value="DEPOIS">Depois (com Jett)</option>
                </Select>
              </Field>
              <Field label="Duração (s)" htmlFor="pd">
                <Input id="pd" type="number" min={1} value={form.durationSec} onChange={(e) => setForm({ ...form, durationSec: e.target.value })} />
              </Field>
              <div className="flex items-end">
                <Button onClick={add} icon={<Plus className="size-4" />} className="w-full">
                  Registrar
                </Button>
              </div>
            </CardBody>
          )}
        </Card>
        <Card>
          <CardHeader title="Utilização por módulo" subtitle="Eventos registrados na auditoria (todas as origens)" />
          <Table>
            <thead>
              <tr>
                <Th>Área</Th>
                <Th align="right">Eventos</Th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(usage)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => (
                  <Tr key={k}>
                    <Td className="font-mono text-xs">{k}</Td>
                    <Td align="right">{v}</Td>
                  </Tr>
                ))}
            </tbody>
          </Table>
          <CardBody className="text-xs text-ink-3">Usuários ativos na demonstração: {state.users.length} contas fictícias (alternáveis no menu do perfil).</CardBody>
        </Card>
      </div>
    </div>
  );
}
