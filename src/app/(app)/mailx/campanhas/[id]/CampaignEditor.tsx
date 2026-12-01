"use client";

import { useMailSimulated } from "@/components/shell/RealShell";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, Save, Send, ShieldCheck, Users, XCircle } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Select, Table, Td, Textarea, Th, Tr } from "@/components/ui";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { CampaignStateBadge, EmailPreview, localDefault, segmentLabel, type ProductOpt, type Segment } from "../../_components/shared";

type Any = any; // dados serializados do servidor
type Preview = { eligible: { id: string; name: string; email: string | null }[]; blocked: { id: string; name: string; email: string | null; reason: string }[] };
type Form = { name: string; productId: string; segType: Segment["type"]; segProduct: string; segDays: string; segTag: string; discountNote: string; subject: string; body: string };

function toForm(c: Any): Form {
  const seg = c.segment as Any;
  return {
    name: c.name,
    productId: c.relatedProductId ?? "",
    segType: seg.type,
    segProduct: seg.productId ?? c.relatedProductId ?? "",
    segDays: String(seg.days ?? 90),
    segTag: seg.tag ?? "Inativo",
    discountNote: c.discountNote ?? "",
    subject: c.subject,
    body: c.body,
  };
}
function toSegment(f: Form): Segment | null {
  if (f.segType === "INTERESSE_PRODUTO") return f.segProduct ? { type: "INTERESSE_PRODUTO", productId: f.segProduct } : null;
  if (f.segType === "INATIVOS") return { type: "INATIVOS", days: Math.max(1, Number(f.segDays) || 90) };
  if (f.segType === "TAG") return { type: "TAG", tag: f.segTag };
  return { type: "TODOS_COM_PERMISSAO" };
}

export function CampaignEditor({
  campaign: c,
  initialPreview,
  products,
  productInfo,
  attributed,
  from,
  canApprove,
  costs,
}: {
  campaign: Any;
  initialPreview: Preview;
  products: ProductOpt[];
  productInfo: Any;
  attributed: { id: string; number: number; totalCents: number }[];
  from: string;
  canApprove: boolean;
  costs: boolean;
}) {
  const { run, pending } = useAction();
  const [form, setForm] = useState<Form>(toForm(c));
  const [preview, setPreview] = useState<Preview>(initialPreview);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(localDefault());
  const [notice, setNotice] = useState<string | null>(null);
  const [lastSend, setLastSend] = useState<{ sent: number; blocked: number; already: boolean } | null>(null);

  useEffect(() => {
    setForm(toForm(c));
    setPreview(initialPreview);
  }, [c.id, c.version, c.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const segment = toSegment(form);
  const segKey = JSON.stringify(segment);
  // prévia de destinatários recalculada no servidor quando o segmento muda
  useEffect(() => {
    if (!segment) return;
    if (segKey === JSON.stringify(c.segment)) {
      setPreview(initialPreview);
      return;
    }
    const t = setTimeout(() => {
      api<Preview>("/api/campaigns/preview", { body: { segment } })
        .then((r) => {
          setPreview(r);
          setPreviewError(null);
        })
        .catch((e) => setPreviewError(e instanceof Error ? e.message : "Falha ao calcular a prévia."));
    }, 300);
    return () => clearTimeout(t);
  }, [segKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const sent = c.state === "ENVIADA";
  const sim = useMailSimulated();
  const dirty =
    form.name !== c.name ||
    (form.productId || null) !== (c.relatedProductId ?? null) ||
    form.subject !== c.subject ||
    form.body !== c.body ||
    form.discountNote !== (c.discountNote ?? "") ||
    segKey !== JSON.stringify(c.segment);
  const sampleName = preview.eligible[0]?.name.split(" ")[0] ?? "cliente";
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const orderById = new Map(attributed.map((o) => [o.id, o]));

  const save = async () => {
    if (!segment) return;
    const wasLocked = ["APROVADA", "AGENDADA", "AGUARDANDO_APROVACAO"].includes(c.state);
    const r = await run(
      () =>
        api<{ version: number }>(`/api/campaigns/${c.id}`, {
          method: "PATCH",
          body: { name: form.name, relatedProductId: form.productId || null, segment, subject: form.subject, body: form.body, discountNote: form.discountNote || null },
        }),
      "Campanha salva.",
    );
    if (r && wasLocked && r.version !== c.version) setNotice("A campanha foi alterada após a aprovação/solicitação: voltou para rascunho com nova versão e exige nova aprovação.");
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href="/mailx?tab=campanhas" className="inline-flex items-center gap-1 hover:text-brand-700">
            <ArrowLeft className="size-3.5" /> Campanhas
          </Link>
        }
        title={c.name}
        subtitle={`${segmentLabel(products, c.segment)} · versão v${c.version}${c.approvedVersion ? ` (aprovada: v${c.approvedVersion})` : ""}`}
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
                  <Input id="cp-nome" value={form.name} onChange={(e) => set({ name: e.target.value })} disabled={sent} maxLength={120} />
                </Field>
                <Field label="Produto relacionado" htmlFor="cp-prod">
                  <Select id="cp-prod" value={form.productId} onChange={(e) => set({ productId: e.target.value })} disabled={sent}>
                    <option value="">Nenhum</option>
                    {products.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.sku} — {x.name}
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
                      {products.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.sku} — {x.name}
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
                  <Input id="cp-desc" value={form.discountNote} onChange={(e) => set({ discountNote: e.target.value })} disabled={sent} maxLength={300} />
                </Field>
              </div>
              <Field label="Assunto" htmlFor="cp-assunto">
                <Input id="cp-assunto" value={form.subject} onChange={(e) => set({ subject: e.target.value })} disabled={sent} maxLength={200} />
              </Field>
              <Field label="Conteúdo" htmlFor="cp-corpo" hint="{{cliente}} é substituído pelo primeiro nome de cada destinatário.">
                <Textarea id="cp-corpo" value={form.body} onChange={(e) => set({ body: e.target.value })} disabled={sent} className="min-h-48" />
              </Field>
              {!segment && !sent && <Notice tone="warning">Selecione o produto de interesse para definir o segmento.</Notice>}
              {!sent && (
                <Button onClick={save} loading={pending} disabled={!dirty || !segment} icon={<Save className="size-4" />}>
                  Salvar
                </Button>
              )}
            </CardBody>
          </Card>

          <div className="space-y-2">
            <p className="text-[13px] font-semibold text-ink-2">Pré-visualização (exemplo para “{sampleName}”)</p>
            <EmailPreview from={from} to={preview.eligible[0]?.email ?? null} subject={form.subject.replace(/\{\{cliente\}\}/g, sampleName)} body={form.body.replace(/\{\{cliente\}\}/g, sampleName)} marketing />
          </div>

          {!sent ? (
            <Card>
              <CardHeader
                title="Prévia de destinatários"
                subtitle="Calculada no servidor agora; o consentimento é revalidado de novo no momento do envio."
                icon={<Users className="size-4" />}
                actions={
                  <>
                    <Badge tone="success">{preview.eligible.length} elegível(is)</Badge>
                    {preview.blocked.length > 0 && <Badge tone="danger">{preview.blocked.length} bloqueado(s)</Badge>}
                  </>
                }
              />
              {previewError && <Notice tone="danger" className="m-4">{previewError}</Notice>}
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
                        <Link href={`/crm/clientes/${cu.id}`} className="text-brand-700 hover:underline">
                          {cu.name}
                        </Link>
                      </Td>
                      <Td className="text-ink-2">{cu.email}</Td>
                      <Td>
                        <Badge tone="success">Elegível</Badge>
                      </Td>
                    </Tr>
                  ))}
                  {preview.blocked.map((b) => (
                    <Tr key={b.id}>
                      <Td>{b.name}</Td>
                      <Td className="text-ink-2">{b.email ?? "—"}</Td>
                      <Td>
                        <Badge tone="danger">{b.reason}</Badge>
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
              <CardHeader title={sim ? "Resultado do envio simulado" : "Resultado do envio"} subtitle={`Enviada em ${formatDateTime(c.sentAt)} · vendas atribuídas: informadas pelo vendedor, sem presumir causalidade`} icon={<Send className="size-4" />} />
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
                  {(c.recipients as Any[]).map((r) => {
                    const o = r.attributedOrderId ? orderById.get(r.attributedOrderId) : null;
                    return (
                      <Tr key={r.id}>
                        <Td>{r.customer?.name ?? "—"}</Td>
                        <Td>{r.dispatchState === "ENVIADO" ? <Badge tone="success">{sim ? "Envio simulado" : "Enviado"}</Badge> : r.dispatchState === "BLOQUEADO" ? <Badge tone="danger">Bloqueado</Badge> : <Badge>Pendente</Badge>}</Td>
                        <Td className="text-ink-2">{r.blockReason ?? "—"}</Td>
                        <Td>
                          {o ? (
                            <Link href={`/vendas/${o.id}`} className="text-brand-700 hover:underline">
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
                  <Button className="w-full" loading={pending} disabled={dirty} onClick={() => run(() => api(`/api/campaigns/${c.id}/submit`, { body: {} }), "Campanha enviada para aprovação.")}>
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
                    <Button className="w-full" loading={pending} disabled={dirty} icon={<CheckCircle2 className="size-4" />} onClick={() => run(() => api(`/api/campaigns/${c.id}/review`, { body: { approve: true } }), `Campanha aprovada (v${c.version}).`)}>
                      Aprovar v{c.version}
                    </Button>
                    <Field label="Motivo da rejeição" htmlFor="cp-motivo">
                      <Input id="cp-motivo" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                    </Field>
                    <Button
                      className="w-full"
                      variant="secondary"
                      loading={pending}
                      icon={<XCircle className="size-4" />}
                      onClick={() => run(() => api(`/api/campaigns/${c.id}/review`, { body: { approve: false, reason: reason.trim() || undefined } }), "Campanha rejeitada.").then((r) => r && setReason(""))}
                    >
                      Rejeitar
                    </Button>
                  </>
                ) : (
                  <Notice tone="info">Aguardando aprovação de gestor ou administrador.</Notice>
                ))}
              {(c.state === "APROVADA" || c.state === "AGENDADA") && (
                <>
                  <p className="text-[13px] text-ink-3">Aprovada por {c.approverName ?? "—"} (v{c.approvedVersion}). No envio, cada destinatário tem o consentimento revalidado; quem revogou é bloqueado.</p>
                  <Button
                    className="w-full"
                    loading={pending}
                    icon={<Send className="size-4" />}
                    onClick={() =>
                      run(() => api<{ sent: number; blocked: number; failed?: number; already: boolean }>(`/api/campaigns/${c.id}/send`, { body: {} }), (r) => (r.already ? "Campanha já enviada; nenhum envio duplicado." : `${r.sent} envio(s)${sim ? " simulado(s)" : ""}, ${r.blocked} bloqueado(s)${r.failed ? `, ${r.failed} com falha — envie de novo para tentar só esses` : ""}.`)).then((r) => r && setLastSend(r))
                    }
                  >
                    {sim ? "Enviar agora (simulação)" : "Enviar agora"}
                  </Button>
                  {c.state === "APROVADA" && (
                    <div className="space-y-2 border-t border-line-2 pt-3">
                      <Field label="Agendar para" htmlFor="cp-quando" hint="Processado pelo agendador local ao abrir o MailX ou pelo botão “Processar fila agendada”.">
                        <Input id="cp-quando" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                      </Field>
                      <Button
                        className="w-full"
                        variant="secondary"
                        loading={pending}
                        icon={<CalendarClock className="size-4" />}
                        onClick={() => {
                          const d0 = new Date(when);
                          if (!Number.isNaN(d0.getTime())) run(() => api(`/api/campaigns/${c.id}/schedule`, { body: { at: d0.toISOString() } }), "Campanha agendada.");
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
                <Notice tone="success" title={sim ? "Envio simulado concluído" : "Envio concluído"}>
                  {(c.recipients as Any[]).filter((r) => r.dispatchState === "ENVIADO").length} envio(s){sim ? " simulado(s)" : ""} e {(c.recipients as Any[]).filter((r) => r.dispatchState === "BLOQUEADO").length} bloqueio(s). Reenviar não duplica destinatários.
                  {lastSend?.already && " (Nova tentativa ignorada: campanha já enviada.)"}
                </Notice>
              )}
            </CardBody>
          </Card>

          {productInfo && (
            <Card>
              <CardHeader title="Dados do produto" subtitle={productInfo.sku} />
              <CardBody>
                {costs ? (
                  <KeyValue
                    className="sm:grid-cols-1"
                    items={[
                      [
                        "Produto",
                        <Link key="p" href={`/inventario/sku/${productInfo.id}`} className="text-brand-700 hover:underline">
                          {productInfo.name}
                        </Link>,
                      ],
                      ["Estoque", productInfo.tracksStock ? `${productInfo.quantity} un.` : "Não se aplica"],
                      ["Capital a custo", productInfo.capitalCents != null ? formatBRL(productInfo.capitalCents) : "N/D"],
                      ["Custo unitário (lote mais recente)", productInfo.unitCostCents != null ? formatBRL(productInfo.unitCostCents) : "N/D"],
                      ["Preço de venda", formatBRL(productInfo.priceCents)],
                      ["Margem bruta unitária", productInfo.marginCents != null ? `${formatBRL(productInfo.marginCents)} (${Math.round((productInfo.marginCents / productInfo.priceCents) * 100)}%)` : "N/D (custo desconhecido)"],
                      [
                        "Situação no inventário",
                        productInfo.paidStagnant ? (
                          <Badge key="s" tone="warning">
                            Pago e parado
                          </Badge>
                        ) : productInfo.stagnant ? (
                          <Badge key="s" tone="warning">
                            Parado
                          </Badge>
                        ) : (
                          "—"
                        ),
                      ],
                    ]}
                  />
                ) : (
                  <KeyValue
                    className="sm:grid-cols-1"
                    items={[
                      ["Produto", productInfo.name],
                      ["Preço", formatBRL(productInfo.priceCents)],
                      ["Custos e margem", "Visíveis apenas para gestor/administrador"],
                    ]}
                  />
                )}
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
