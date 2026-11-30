"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, Play, RotateCcw, Save } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Notice, Segmented, Select, Textarea, cx } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/base";
import { can } from "@/mockup/logic";
import {
  AUTO_META,
  MODE_INFO,
  approveAutoText,
  dailyDigest,
  fill,
  previewVars,
  readAutomations,
  resetAutoSteps,
  saveAutoSteps,
  setAutoMode,
  setAutoParam,
  simulateAutomation,
  simulateOverdue,
  type AutoId,
  type AutoMode,
  type AutoStep,
} from "@/mockup/extra-automacoes";
import { lowStockNotice, stuckNotice } from "@/mockup/extra-estoque-inteligente";
import { AutoIcon, ModeBadge, RunsTable } from "./shared";
import { SyncIssues } from "./central";

export function AutoDetail({ id }: { id: AutoId }) {
  const { state, run } = useMock();
  const meta = AUTO_META[id];
  const a = readAutomations(state);
  const cfg = a.config[id];
  const edit = can(state, "settings:write");
  const on = cfg.mode !== "DESLIGADA";
  const runs = a.runs.filter((r) => r.auto === id);
  return (
    <div className="space-y-5">
      <Link href={`${B}/agentes?tab=automacoes`} className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        Automações
      </Link>

      <div className="flex flex-wrap items-start gap-4">
        <AutoIcon id={id} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-tight text-ink sm:text-[26px]">{meta.name}</h1>
            <ModeBadge mode={cfg.mode} />
          </div>
          <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-ink-2">{meta.does}</p>
        </div>
        <span className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Play className="size-4" />} disabled={!on} onClick={() => run((d) => simulateAutomation(d, id), (m) => m)}>
            {id === "SYNC_FALHA" ? "Simular uma falha" : id === "RESUMO_DIARIO" ? "Enviar resumo agora" : id === "ESTOQUE_ACABANDO" || id === "ESTOQUE_PARADO" ? "Conferir o estoque agora" : "Simular agora"}
          </Button>
          {id === "PARCELA" && (
            <Button variant="secondary" icon={<Play className="size-4" />} disabled={!on} onClick={() => run((d) => simulateOverdue(d), (m) => m)}>
              Simular parcela atrasada
            </Button>
          )}
        </span>
      </div>

      {id === "SYNC_FALHA" && <SyncIssues />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card>
          <CardHeader title="Como funciona" />
          <CardBody className="space-y-4 text-sm leading-relaxed text-ink-2">
            <p>
              <span className="font-medium text-ink">Quando: </span>
              {meta.when}
            </p>
            <p>
              <span className="font-medium text-ink">Por que vale a pena: </span>
              {meta.why}
            </p>
            {meta.needsConsent && <p className="text-[13px] text-ink-3">Só vai para clientes que aceitaram receber novidades da loja. Quem não aceitou fica de fora, sem exceção.</p>}
            {meta.depends && (
              <Notice tone="warning" title="Depende da loja virtual">
                {meta.depends}
              </Notice>
            )}

            <div className="space-y-3 border-t border-line-2 pt-4">
              <p className="font-medium text-ink">Modo</p>
              {edit ? (
                <Segmented
                  label="Modo da automação"
                  value={cfg.mode}
                  onChange={(k) => run((d) => setAutoMode(d, id, k as AutoMode), (m) => `${meta.name}: ${MODE_INFO[m].label.toLowerCase()}.`)}
                  options={meta.modes.map((m) => ({ key: m, label: MODE_INFO[m].short }))}
                />
              ) : (
                <p className="text-[13px] text-ink-3">Só gestor ou administrador altera o modo.</p>
              )}
              <p className="text-[13px] text-ink-3">{MODE_INFO[cfg.mode].hint}</p>
              {meta.param && (
                <Field label={meta.param.label} htmlFor="auto-param">
                  <Select id="auto-param" value={String(cfg.param)} disabled={!edit} onChange={(e) => run((d) => setAutoParam(d, id, Number(e.target.value)), "Ajuste salvo.")}>
                    {meta.param.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </CardBody>
        </Card>

        {meta.audience === "CLIENTE" ? <Texts key={`${id}-${cfg.approvedAt}-${JSON.stringify(cfg.steps)}`} id={id} /> : id === "RESUMO_DIARIO" ? <DigestPreview /> : id === "ESTOQUE_ACABANDO" || id === "ESTOQUE_PARADO" ? <StockPreview kind={id} /> : <SyncHow />}
      </div>

      <Card>
        <CardHeader title="Histórico" subtitle="Tudo o que esta automação fez, do mais recente para o mais antigo." />
        <RunsTable runs={runs} showName={false} />
      </Card>
    </div>
  );
}

function Texts({ id }: { id: AutoId }) {
  const { state, run } = useMock();
  const meta = AUTO_META[id];
  const cfg = readAutomations(state).config[id];
  const [steps, setSteps] = useState<AutoStep[]>(() => structuredClone(cfg.steps));
  const [open, setOpen] = useState(0);
  const edit = can(state, "settings:write");
  const approver = can(state, "mail:approve");
  const dirty = JSON.stringify(steps) !== JSON.stringify(cfg.steps);
  const v = previewVars(state, id);
  const set = (i: number, patch: Partial<AutoStep>) => setSteps((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const fields = ["nome", "loja", ...(id === "CARRINHO" ? ["produto", "valor", "link"] : id === "PIX_PENDENTE" ? ["pedido", "valor", "link"] : id === "PARCELA" ? ["pedido", "valor", "vencimento"] : ["horario", "maisVendidos"])];
  return (
    <Card>
      <CardHeader
        title={meta.stepWhen.length > 1 ? `As ${meta.stepWhen.length} mensagens` : "A mensagem"}
        subtitle={`Campos trocados automaticamente: ${fields.map((f) => `{${f}}`).join(", ")}.`}
        actions={
          cfg.approvedAt ? (
            <Badge tone="success">Texto aprovado</Badge>
          ) : (
            <Badge tone="warning" withIcon={false}>
              Texto não aprovado
            </Badge>
          )
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Mensagens da sequência">
          {meta.stepWhen.map((w, i) => (
            <button
              key={w}
              type="button"
              role="tab"
              aria-selected={open === i}
              onClick={() => setOpen(i)}
              className={cx("rounded-full border px-3 py-1 text-[13px] font-medium transition-colors", open === i ? "border-brand bg-brand-50 text-brand-700" : "border-line text-ink-3 hover:text-ink")}
            >
              {i + 1}. {w}
            </button>
          ))}
        </div>
        {meta.alwaysDraft?.includes(open) && (
          <Notice tone="info" title="Sempre para aprovar">
            Lembrete de atraso vai sempre para Aprovações, mesmo no modo automático. Juros, prazo e renegociação são combinados por uma pessoa.
          </Notice>
        )}
        <Field label="Assunto" htmlFor={`sub-${open}`}>
          <Input id={`sub-${open}`} value={steps[open]?.subject ?? ""} disabled={!edit} onChange={(e) => set(open, { subject: e.target.value })} />
        </Field>
        <Field label="Texto" htmlFor={`body-${open}`}>
          <Textarea id={`body-${open}`} rows={7} value={steps[open]?.body ?? ""} disabled={!edit} onChange={(e) => set(open, { body: e.target.value })} />
        </Field>
        <div className="rounded-xl border border-line-2 bg-canvas p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Como o cliente vê</p>
          <p className="mt-2 font-semibold text-ink">{fill(steps[open]?.subject ?? "", v)}</p>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-2">{fill(steps[open]?.body ?? "", v)}</p>
        </div>

        {cfg.approvedAt ? (
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <CheckCircle2 className="size-4 text-ok" aria-hidden />
            Aprovado por {cfg.approvedBy} em {formatDateTime(cfg.approvedAt)}. Se mudar o texto, a aprovação cai e a automação volta para rascunho.
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <AlertTriangle className="size-4 text-warn" aria-hidden />
            Para ligar o modo automático, alguém da gestão precisa aprovar este texto. Desconto e cupom não podem ir no automático.
          </p>
        )}

        {edit && (
          <div className="flex flex-wrap gap-2 border-t border-line-2 pt-4">
            <Button
              icon={<Save className="size-4" />}
              disabled={!dirty}
              onClick={() =>
                run(
                  (d) => saveAutoSteps(d, id, steps),
                  (r) => (r.downgraded ? "Texto salvo. A automação voltou para rascunho até alguém aprovar o texto novo." : "Texto salvo."),
                )
              }
            >
              Salvar texto
            </Button>
            {approver && (
              <Button variant="secondary" icon={<CheckCircle2 className="size-4" />} disabled={dirty || !!cfg.approvedAt} onClick={() => run((d) => approveAutoText(d, id), "Texto aprovado. Agora dá para ligar o modo automático.")}>
                Aprovar texto
              </Button>
            )}
            <Button variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => run((d) => resetAutoSteps(d, id), "Texto sugerido restaurado.")}>
              Restaurar sugerido
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function DigestPreview() {
  const { state } = useMock();
  const d = dailyDigest(state);
  return (
    <Card>
      <CardHeader title="Prévia do resumo de hoje" subtitle={`Vai para ${d.to.join(", ")}. Os números são calculados pelo Jett; a IA não mexe neles.`} />
      <CardBody className="space-y-1">
        <p className="mb-3 font-semibold text-ink first-letter:uppercase">{d.subject}</p>
        {d.sections.map((s) => (
          <div key={s.title} className="border-t border-line-2 py-3">
            <p className="text-[13px] font-semibold text-ink">{s.title}</p>
            {s.items.length ? (
              <ul className="mt-1.5 space-y-1">
                {s.items.map((it, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink-2">
                    <span className={cx("mt-2 size-1.5 shrink-0 rounded-full", it.tone === "danger" ? "bg-bad" : it.tone === "warning" ? "bg-warn" : "bg-ink-3")} aria-hidden />
                    {it.href ? (
                      <Link href={it.href} className="hover:text-ink hover:underline">
                        {it.text}
                      </Link>
                    ) : (
                      it.text
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-ink-3">{s.empty}</p>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function StockPreview({ kind }: { kind: "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO" }) {
  const { state } = useMock();
  const n = kind === "ESTOQUE_ACABANDO" ? lowStockNotice(state) : stuckNotice(state);
  const to = state.users.filter((u) => u.role !== "OPERADOR").map((u) => u.email);
  return (
    <Card>
      <CardHeader
        title={kind === "ESTOQUE_ACABANDO" ? "Prévia do aviso de hoje" : "Prévia da lista desta semana"}
        subtitle={`Vai para ${to.join(", ")}. Os números vêm das vendas e das compras registradas; a IA não mexe neles.`}
        actions={
          <Link href={`${B}/inventario?tab=avisos${kind === "ESTOQUE_PARADO" ? "&ver=empacados" : ""}`} className="text-[13px] font-medium text-brand hover:underline">
            Abrir avisos de estoque
          </Link>
        }
      />
      <CardBody>
        <p className="mb-3 font-semibold text-ink first-letter:uppercase">{n.subject}</p>
        {n.lines.length ? (
          <ul className="space-y-2 border-t border-line-2 pt-3">
            {n.lines.map((l, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-ink-2">
                <span className={cx("mt-2 size-1.5 shrink-0 rounded-full", l.tone === "danger" ? "bg-bad" : l.tone === "warning" ? "bg-warn" : "bg-ink-3")} aria-hidden />
                <Link href={l.href} className="hover:text-ink hover:underline">
                  {l.text}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">{kind === "ESTOQUE_ACABANDO" ? "Nada novo e urgente. Produtos já avisados não recebem aviso de novo até a situação mudar." : "Nenhum produto empacado nesta semana."}</p>
        )}
        {"later" in n && (n as { later: number }).later > 0 && <p className="mt-3 text-[13px] text-ink-2">Mais {(n as { later: number }).later} produto(s) sem urgência vão no resumo do dia, não na hora.</p>}
        <p className="mt-4 text-[13px] text-ink-3">
          {kind === "ESTOQUE_ACABANDO"
            ? "Na hora, só o urgente: o que acabou e vende, ou o que vai faltar mesmo comprando hoje. Cada produto é avisado uma vez por episódio. Adiar, “Já comprei” e “Isso está errado” param o aviso."
            : "Promoção e oferta a clientes passam por Aprovações. Nada muda sozinho."}
        </p>
      </CardBody>
    </Card>
  );
}

function SyncHow() {
  return (
    <Card>
      <CardHeader title="O que o Jett confere" />
      <CardBody>
        <ul className="space-y-3 text-sm leading-relaxed text-ink-2">
          <li>
            <span className="font-medium text-ink">Pedidos pagos que não entraram.</span> O estoque não baixa e a venda some dos relatórios.
          </li>
          <li>
            <span className="font-medium text-ink">Saldo que a loja recusou.</span> A loja pode vender uma peça que já acabou.
          </li>
          <li>
            <span className="font-medium text-ink">Cancelamentos que não chegaram.</span> As peças não voltam para o estoque.
          </li>
          <li>
            <span className="font-medium text-ink">Loja sem responder.</span> Chave vencida ou instabilidade da plataforma: tudo fica parado até voltar.
          </li>
        </ul>
        <p className="mt-4 text-[13px] text-ink-3">O aviso nunca muda nada sozinho. “Tentar de novo” é sempre um clique de alguém da equipe.</p>
      </CardBody>
    </Card>
  );
}
