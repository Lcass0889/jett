"use client";

import Link from "next/link";
import { ArrowRight, Play, PlugZap, RefreshCw } from "lucide-react";
import { Button, Card, CardBody, CardHeader, Notice, Segmented, StatStrip } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { can } from "@/mockup/logic";
import { AUTO_META, AUTO_ORDER, MODE_INFO, autoStats, automationsSummary, openSyncIssues, readAutomations, retrySync, setAutoMode, simulateAutomation, type AutoId, type AutoMode } from "@/mockup/extra-automacoes";
import { AutoIcon, ModeBadge } from "./shared";

export function Central() {
  const { state } = useMock();
  const sum = automationsSummary(state);
  const team = AUTO_ORDER.filter((id) => AUTO_META[id].audience === "EQUIPE");
  const customers = AUTO_ORDER.filter((id) => AUTO_META[id].audience === "CLIENTE");
  return (
    <div className="space-y-6">
      <SyncIssues />
      <StatStrip
        cols="xl:grid-cols-4"
        className="md:grid-cols-4"
        items={[
          { label: "Automações ligadas", value: `${sum.on} de ${AUTO_ORDER.length}` },
          { label: "Mensagens enviadas", value: sum.sent, hint: "últimos 30 dias" },
          { label: "Esperando aprovação", value: sum.waiting, hint: "mensagens das automações", href: `${B}/configuracoes?tab=aprovacoes`, tone: sum.waiting ? "warning" : "neutral" },
          { label: "Vendas trazidas", value: formatBRL(sum.revenueCents), hint: "compras feitas depois de uma mensagem, em 30 dias", tone: sum.revenueCents ? "success" : "neutral" },
        ]}
      />

      <section aria-labelledby="equipe">
        <h2 id="equipe" className="mb-1 text-[15px] font-semibold text-ink">
          Avisos para a equipe
        </h2>
        <p className="mb-3 text-sm text-ink-3">Só a equipe da loja recebe. Nada vai para clientes.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {team.map((id) => (
            <AutoCard key={id} id={id} />
          ))}
        </div>
      </section>

      <section aria-labelledby="clientes">
        <h2 id="clientes" className="mb-1 text-[15px] font-semibold text-ink">
          Mensagens para clientes
        </h2>
        <p className="mb-3 text-sm text-ink-3">
          Em <strong className="text-ink-2">Rascunho para aprovar</strong>, cada mensagem passa por Aprovações. Em <strong className="text-ink-2">Automática</strong>, você aprova o texto uma vez e o Jett envia sempre o mesmo texto.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {customers.map((id) => (
            <AutoCard key={id} id={id} />
          ))}
        </div>
      </section>

      <Notice tone="info" title="O que nunca é automático">
        Desconto, cupom, renegociação de parcela, troca e devolução são sempre decididos por uma pessoa. Mensagens de novidade (carrinho e boas-vindas) só vão para quem aceitou receber. Lembretes de pagamento usam valores e datas calculados pelo Jett, nunca pela IA.
      </Notice>
    </div>
  );
}

function AutoCard({ id }: { id: AutoId }) {
  const { state, run } = useMock();
  const meta = AUTO_META[id];
  const cfg = readAutomations(state).config[id];
  const st = autoStats(state, id);
  const edit = can(state, "settings:write");
  const on = cfg.mode !== "DESLIGADA";
  return (
    <Card className="flex flex-col">
      <CardBody className="flex flex-1 flex-col gap-3">
        <div className="flex items-start gap-3">
          <AutoIcon id={id} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-ink">{meta.name}</h3>
              <ModeBadge mode={cfg.mode} />
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">
              <span className="text-ink-3">Quando:</span> {meta.when}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">
              <span className="text-ink-3">O que faz:</span> {meta.does}
            </p>
          </div>
        </div>

        <p className="text-[13px] text-ink-3">
          {st.last ? `Última vez: ${formatDateTime(st.last.at)}` : "Ainda não rodou"}
          {meta.audience === "CLIENTE" ? ` · ${st.sent} enviada${st.sent === 1 ? "" : "s"} em 30 dias` : st.alerts ? ` · ${st.alerts} aviso${st.alerts === 1 ? "" : "s"} em 30 dias` : ""}
          {st.revenueCents ? ` · ${formatBRL(st.revenueCents)} em vendas` : ""}
        </p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-2 pt-3">
          {edit ? (
            <Segmented
              label={`Modo de ${meta.name}`}
              value={cfg.mode}
              onChange={(k) => run((d) => setAutoMode(d, id, k as AutoMode), (m) => `${meta.name}: ${MODE_INFO[m].label.toLowerCase()}.`)}
              options={meta.modes.map((m) => ({ key: m, label: MODE_INFO[m].short }))}
            />
          ) : (
            <span className="text-[13px] text-ink-3">Só gestão altera o modo.</span>
          )}
          <span className="flex gap-1.5">
            <Button size="sm" variant="ghost" icon={<Play className="size-4" />} disabled={!on} onClick={() => run((d) => simulateAutomation(d, id), (m) => m)}>
              Simular
            </Button>
            <Link href={`${B}/agentes?tab=automacoes&a=${id}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-brand hover:bg-brand-50">
              {meta.audience === "CLIENTE" ? "Textos e regras" : "Detalhes"}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </span>
        </div>
      </CardBody>
    </Card>
  );
}

/** Falhas abertas com a loja virtual, com "Tentar de novo". Aparece aqui, no detalhe e no painel "Hoje na loja". */
export function SyncIssues() {
  const { state, run } = useMock();
  const issues = openSyncIssues(state);
  if (!issues.length) return null;
  return (
    <Card className="border-red-200">
      <CardHeader
        icon={<PlugZap className="size-5 text-bad" />}
        title={<span className="text-bad">{issues.length === 1 ? "Uma falha com a loja virtual" : `${issues.length} falhas com a loja virtual`}</span>}
        subtitle="Enquanto não resolver, a loja e o Jett podem mostrar estoque ou pedidos diferentes."
      />
      <ul className="divide-y divide-line-2 border-t border-line-2">
        {issues.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink first-letter:uppercase">{i.title}</p>
              <p className="text-[13px] text-ink-3">
                {formatDateTime(i.at)} · {i.detail}
              </p>
            </div>
            <Button size="sm" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => run((d) => retrySync(d, i.id), "Sincronização feita de novo: tudo certo agora.")}>
              Tentar de novo
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
