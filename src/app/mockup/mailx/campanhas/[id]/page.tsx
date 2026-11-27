"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, Save, Send, ShieldCheck, Users, XCircle } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Select, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { can, customerName, previewRecipients, reviewCampaign, saveCampaign, scheduleCampaign, sendCampaign, submitCampaign } from "@/mockup/logic";
import { inventory } from "@/mockup/selectors";
import type { MCampaign } from "@/mockup/types";
import { CampaignStateBadge, EmailPreview, segmentLabel } from "../../_components/shared";

type Form = { name: string; productId: string; segType: MCampaign["segment"]["type"]; segProduct: string; segDays: string; segTag: string; discountNote: string; subject: string; body: string };

function toForm(c: MCampaign): Form {
  return {
    name: c.name,
    productId: c.productId ?? "",
    segType: c.segment.type,
    segProduct: c.segment.productId ?? c.productId ?? "",
    segDays: String(c.segment.days ?? 90),
    segTag: c.segment.tag ?? "Inativo",
    discountNote: c.discountNote,
    subject: c.subject,
    body: c.body,
  };
}
function toSegment(f: Form): MCampaign["segment"] {
  if (f.segType === "INTERESSE_PRODUTO") return { type: "INTERESSE_PRODUTO", productId: f.segProduct };
  if (f.segType === "INATIVOS") return { type: "INATIVOS", days: Math.max(1, Number(f.segDays) || 90) };
  if (f.segType === "TAG") return { type: "TAG", tag: f.segTag };
  return { type: "TODOS_COM_PERMISSAO" };
}
function localDefault() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const c = state.campaigns.find((x) => x.id === id);
  const [form, setForm] = useState<Form | null>(c ? toForm(c) : null);
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(localDefault());
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSend, setLastSend] = useState<{ sent: number; blocked: number; already: boolean } | null>(null);

  useEffect(() => {
    if (c) setForm(toForm(c));
  }, [c?.id, c?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const segment = form ? toSegment(form) : null;
  const preview = useMemo(() => (segment ? previewRecipients(state, segment) : { eligible: [], blocked: [] }), [state, JSON.stringify(segment)]); // eslint-disable-line react-hooks/exhaustive-deps
  const inv = inventory(state);

  if (!c || !form || !segment)
    return (
      <Card>
        <EmptyState title="Campanha não encontrada" action={<Link href={`${B}/mailx?tab=campanhas`} className="text-sm font-medium text-brand-700 hover:underline">Voltar às campanhas</Link>} />
      </Card>
    );

  const sent = c.state === "ENVIADA_SIMULADA";
  const canApprove = can(state, "mail:approve");
  const costs = can(state, "inventory:costs");
  const dirty =
    form.name !== c.name ||
    (form.productId || null) !== (c.productId ?? null) ||
    form.subject !== c.subject ||
    form.body !== c.body ||
    form.discountNote !== c.discountNote ||
    JSON.stringify(segment) !== JSON.stringify(c.segment);

  const product = state.products.find((p) => p.id === (form.productId || c.productId));
  const lots = product ? inv.lots.filter((l) => l.productId === product.id) : [];
  const capital = lots.reduce((a, l) => a + (l.capitalCents ?? 0), 0);
  const unitCost = [...lots].reverse().find((l) => l.unitCostCents != null)?.unitCostCents ?? null;
  const margin = product && unitCost != null ? product.priceCents - unitCost : null;
  const sampleName = preview.eligible[0]?.name.split(" ")[0] ?? "cliente";

  const save = () => {
    const wasApproved = ["APROVADA", "AGENDADA", "AGUARDANDO_APROVACAO"].includes(c.state);
    const r = run(
      (d) => saveCampaign(d, { id: c.id, name: form.name, subject: form.subject, body: form.body, discountNote: form.discountNote, productId: form.productId || null, segment }),
      "Campanha salva.",
    );
    if (r && wasApproved) setNotice("A campanha foi alterada após a aprovação/solicitação: voltou para rascunho com nova versão e exige nova aprovação.");
  };

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href={`${B}/mailx?tab=campanhas`} className="inline-flex items-center gap-1 hover:text-brand-700">
            <ArrowLeft className="size-3.5" /> Campanhas
          </Link>
        }
        title={c.name}
        subtitle={`${segmentLabel(state, c.segment)} · versão v${c.version}${c.approvedVersion ? ` (aprovada: v${c.approvedVersion})` : ""}`}
        actions={<CampaignStateBadge state={c.state} />}
      />
      {notice && (
        <Notice tone="warning" className="mb-4" title="Nova aprovação necessária">
          {notice}
        </Notice>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Configuração" subtitle={sent ? "Campanha enviada (simulação) — somente leitura." : "Alterações após aprovação geram nova versão e exigem nova aprovação."} />
            <CardBody className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome" htmlFor="cp-nome">
                  <Input id="cp-nome" value={form.name} onChange={(e) => set({ name: e.target.value })} disabled={sent} />
                </Field>
                <Field label="Produto relacionado" htmlFor="cp-prod">
                  <Select id="cp-prod" value={form.productId} onChange={(e) => set({ productId: e.target.value })} disabled={sent}>
                    <option value="">Nenhum</option>
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Segmento" htmlFor="cp-seg">
                  <Select id="cp-seg" value={form.segType} onChange={(e) => set({ segType: e.target.value as Form["segType"] })} disabled={sent}>
                    <option value="INTERESSE_PRODUTO">Interesse em produto</option>
                    <option value="INATIVOS">Clientes inativos</option>
                    <option value="TAG">Por etiqueta</option>
                    <option value="TODOS_COM_PERMISSAO">Todos com permissão de marketing</option>
                  </Select>
                </Field>
                {form.segType === "INTERESSE_PRODUTO" && (
                  <Field label="Produto de interesse" htmlFor="cp-segprod" hint="Clientes que compraram na mesma categoria/linha ou citaram o produto em conversas. Nenhum atributo sensível é inferido.">
                    <Select id="cp-segprod" value={form.segProduct} onChange={(e) => set({ segProduct: e.target.value })} disabled={sent}>
                      <option value="">Selecione…</option>
                      {state.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {form.segType === "INATIVOS" && (
                  <Field label="Sem compra há mais de (dias)" htmlFor="cp-dias">
                    <Input id="cp-dias" type="number" min={1} value={form.segDays} onChange={(e) => set({ segDays: e.target.value })} disabled={sent} />
                  </Field>
                )}
                {form.segType === "TAG" && (
                  <Field label="Etiqueta" htmlFor="cp-tag">
                    <Select id="cp-tag" value={form.segTag} onChange={(e) => set({ segTag: e.target.value })} disabled={sent}>
                      {["Novo", "Recorrente", "Inativo", "VIP"].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label="Condição comercial / desconto" htmlFor="cp-desc" hint="Informativo para o aprovador; nenhum preço é alterado automaticamente.">
                  <Input id="cp-desc" value={form.discountNote} onChange={(e) => set({ discountNote: e.target.value })} disabled={sent} />
                </Field>
              </div>
              <Field label="Assunto" htmlFor="cp-assunto">
                <Input id="cp-assunto" value={form.subject} onChange={(e) => set({ subject: e.target.value })} disabled={sent} />
              </Field>
              <Field label="Conteúdo" htmlFor="cp-corpo" hint="{{cliente}} é substituído pelo primeiro nome de cada destinatário.">
                <Textarea id="cp-corpo" value={form.body} onChange={(e) => set({ body: e.target.value })} disabled={sent} className="min-h-48" />
              </Field>
              {!sent && (
                <Button onClick={save} disabled={!dirty} icon={<Save className="size-4" />}>
                  Salvar
                </Button>
              )}
            </CardBody>
          </Card>

          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-ink-2">Pré-visualização (exemplo para “{sampleName}”)</p>
            <EmailPreview
              from={`${state.settings.company.displayName || state.org.name} <${state.settings.company.email || "contato@exemplo.example"}>`}
              to={preview.eligible[0]?.email ?? null}
              subject={form.subject.replace(/\{\{cliente\}\}/g, sampleName)}
              body={form.body.replace(/\{\{cliente\}\}/g, sampleName)}
              unsubscribeHref={preview.eligible[0] ? `/mockup-publico/descadastro/${preview.eligible[0].id}` : "/mockup-publico/privacidade"}
            />
          </div>

          {!sent ? (
            <Card>
              <CardHeader title="Prévia de destinatários" subtitle="Calculada agora; o consentimento é revalidado de novo no momento do envio." icon={<Users className="size-4" />} actions={<Badge tone="success">{preview.eligible.length} elegível(is)</Badge>} />
              <Table>
                <thead>
                  <tr>
                    <Th>Cliente</Th>
                    <Th>E-mail</Th>
                    <Th>Situação</Th>
                  </tr>
                </thead>
                <tbody>
                  {preview.eligible.map((cu) => (
                    <Tr key={cu.id}>
                      <Td>
                        <Link href={`${B}/crm/clientes/${cu.id}`} className="text-brand-700 hover:underline">
                          {cu.name}
                        </Link>
                      </Td>
                      <Td className="text-ink-2">{cu.email}</Td>
                      <Td>
                        <Badge tone="success">Elegível</Badge>
                      </Td>
                    </Tr>
                  ))}
                  {preview.blocked.map(({ customer, reason: r }) => (
                    <Tr key={customer.id}>
                      <Td>{customer.name}</Td>
                      <Td className="text-ink-2">{customer.email ?? "—"}</Td>
                      <Td>
                        <Badge tone="danger">{r}</Badge>
                      </Td>
                    </Tr>
                  ))}
                  {!preview.eligible.length && !preview.blocked.length && (
                    <tr>
                      <Td colSpan={3}>
                        <EmptyState title="Nenhum cliente no segmento" description="Ajuste o segmento para encontrar destinatários." />
                      </Td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Resultado do envio simulado" subtitle={`Enviada em ${formatDateTime(c.sentAt)} · vendas atribuídas: informadas pelo vendedor, sem presumir causalidade`} icon={<Send className="size-4" />} />
              <Table>
                <thead>
                  <tr>
                    <Th>Cliente</Th>
                    <Th>Situação</Th>
                    <Th>Motivo</Th>
                    <Th>Venda atribuída</Th>
                  </tr>
                </thead>
                <tbody>
                  {c.recipients.map((r) => {
                    const o = r.attributedOrderId ? state.orders.find((x) => x.id === r.attributedOrderId) : null;
                    return (
                      <Tr key={r.customerId}>
                        <Td>{customerName(state, r.customerId)}</Td>
                        <Td>{r.state === "ENVIADO_SIMULADO" ? <Badge tone="success">Envio simulado</Badge> : <Badge tone="danger">Bloqueado</Badge>}</Td>
                        <Td className="text-ink-2">{r.reason ?? "—"}</Td>
                        <Td>
                          {o ? (
                            <Link href={`${B}/vendas/${o.id}`} className="text-brand-700 hover:underline">
                              #{o.number} · {formatBRL(o.totalCents)}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </Td>
                      </Tr>
                    );
                  })}
                  {!c.recipients.length && (
                    <tr>
                      <Td colSpan={4}>
                        <EmptyState title="Nenhum destinatário no momento do envio" />
                      </Td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Aprovação e envio" icon={<ShieldCheck className="size-4" />} />
            <CardBody className="space-y-3">
              {(c.state === "RASCUNHO" || c.state === "REJEITADA") && (
                <>
                  <p className="text-[13px] text-ink-3">O gestor confere produto, margem, desconto, conteúdo e público antes de aprovar.</p>
                  <Button className="w-full" disabled={dirty} onClick={() => run((d) => submitCampaign(d, c.id), "Campanha enviada para aprovação.")}>
                    Solicitar aprovação
                  </Button>
                  {dirty && <p className="text-xs text-warn">Salve as alterações antes de solicitar aprovação.</p>}
                </>
              )}
              {c.state === "AGUARDANDO_APROVACAO" &&
                (canApprove ? (
                  <>
                    <KeyValue
                      className="sm:grid-cols-1"
                      items={[
                        ["Público", `${preview.eligible.length} elegível(is) · ${preview.blocked.length} bloqueado(s)`],
                        ["Desconto / condição", c.discountNote || "Nenhuma"],
                        ["Versão em revisão", `v${c.version}`],
                      ]}
                    />
                    <Button className="w-full" disabled={dirty} icon={<CheckCircle2 className="size-4" />} onClick={() => run((d) => reviewCampaign(d, c.id, true), `Campanha aprovada (v${c.version}).`)}>
                      Aprovar v{c.version}
                    </Button>
                    <Field label="Motivo da rejeição" htmlFor="cp-motivo">
                      <Input id="cp-motivo" value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
                    <Button className="w-full" variant="secondary" icon={<XCircle className="size-4" />} onClick={() => run((d) => reviewCampaign(d, c.id, false, reason.trim() || undefined), "Campanha rejeitada.")}>
                      Rejeitar
                    </Button>
                  </>
                ) : (
                  <Notice tone="info">Aguardando aprovação de gestor ou administrador.</Notice>
                ))}
              {(c.state === "APROVADA" || c.state === "AGENDADA") && (
                <>
                  <p className="text-[13px] text-ink-3">
                    Aprovada por {c.approvedBy ?? "—"} (v{c.approvedVersion}). No envio, cada destinatário tem o consentimento revalidado; quem revogou é bloqueado.
                  </p>
                  <Button className="w-full" icon={<Send className="size-4" />} onClick={() => setLastSend(run((d) => sendCampaign(d, c.id), (r) => `${r.sent} envio(s) simulado(s), ${r.blocked} bloqueado(s).`) ?? null)}>
                    Enviar agora (simulação)
                  </Button>
                  {c.state === "APROVADA" && (
                    <div className="space-y-2 border-t border-line-2 pt-3">
                      <Field label="Agendar para" htmlFor="cp-quando" hint="Processado pelo agendador local (a cada 30 s com a demonstração aberta).">
                        <Input id="cp-quando" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                      </Field>
                      <Button
                        className="w-full"
                        variant="secondary"
                        icon={<CalendarClock className="size-4" />}
                        onClick={() => {
                          const d0 = new Date(when);
                          if (!Number.isNaN(d0.getTime())) run((d) => scheduleCampaign(d, c.id, d0.toISOString()), "Campanha agendada.");
                        }}
                      >
                        Agendar
                      </Button>
                    </div>
                  )}
                  {c.state === "AGENDADA" && <Notice tone="info">Agendada para {formatDateTime(c.scheduledAt)}.</Notice>}
                </>
              )}
              {sent && (
                <Notice tone="success" title="Envio simulado concluído">
                  {c.recipients.filter((r) => r.state === "ENVIADO_SIMULADO").length} envio(s) simulado(s) e {c.recipients.filter((r) => r.state === "BLOQUEADO").length} bloqueio(s). Reenviar não duplica destinatários.
                  {lastSend?.already && " (Nova tentativa ignorada: campanha já enviada.)"}
                </Notice>
              )}
            </CardBody>
          </Card>

          {product && (
            <Card>
              <CardHeader title="Dados do produto" subtitle={product.sku} />
              <CardBody>
                {costs ? (
                  <KeyValue
                    className="sm:grid-cols-1"
                    items={[
                      ["Produto", <Link key="p" href={`${B}/inventario/sku/${product.id}`} className="text-brand-700 hover:underline">{product.name}</Link>],
                      ["Estoque", product.tracksStock ? `${product.quantity} un.` : "Não se aplica"],
                      ["Capital a custo", lots.length ? formatBRL(capital) : "N/D"],
                      ["Custo unitário (último lote)", unitCost != null ? formatBRL(unitCost) : "N/D"],
                      ["Preço de venda", formatBRL(product.priceCents)],
                      ["Margem bruta unitária", margin != null ? `${formatBRL(margin)} (${Math.round((margin / product.priceCents) * 100)}%)` : "N/D (custo desconhecido)"],
                      ["Situação no inventário", lots.some((l) => l.flags.includes("PAGO_PARADO")) ? <Badge key="s" tone="warning">Pago e parado</Badge> : lots.some((l) => l.flags.includes("PARADO_IDADE") || l.flags.includes("PARADO_SEM_VENDA")) ? <Badge key="s" tone="warning">Parado</Badge> : "—"],
                    ]}
                  />
                ) : (
                  <KeyValue className="sm:grid-cols-1" items={[["Produto", product.name], ["Preço", formatBRL(product.priceCents)], ["Custos e margem", "Visíveis apenas para gestor/administrador"]]} />
                )}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
