"use client";

import { useMailSimulated } from "@/components/shell/RealShell";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, History, Save, Send, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, KeyValue, Notice, PageHeader, Textarea } from "@/components/ui";
import { EMAIL_TYPE_LABEL } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { api, useAction } from "@/lib/api";
import { EmailPreview, EmailStateBadge, KindBadge, localDefault } from "../_components/shared";

type Any = any; // dados serializados do servidor

const ACTION_LABEL: Record<string, string> = {
  "email.rascunho": "Rascunho criado",
  "email.editar": "Conteúdo editado",
  "email.solicitar_aprovacao": "Aprovação solicitada",
  "email.aprovar": "Aprovado",
  "email.rejeitar": "Rejeitado",
  "email.agendar": "Envio agendado",
  "email.envio_simulado": "Envio simulado",
  "email.enviar": "Enviado",
  "email.falha_envio": "Falha no envio",
  "email.bloqueado": "Envio bloqueado",
};

export function EmailEditor({ email, from, canApprove, userNames }: { email: Any; from: string; canApprove: boolean; userNames: Record<string, string> }) {
  const { run, pending } = useAction();
  const [subject, setSubject] = useState(email.subject as string);
  const [body, setBody] = useState(email.body as string);
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(localDefault());
  const [notice, setNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // sincroniza o formulário quando o servidor devolve nova versão
  useEffect(() => {
    setSubject(email.subject);
    setBody(email.body);
  }, [email.id, email.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const customer = email.customer;
  const dirty = subject !== email.subject || body !== email.body;
  const sent = email.state === "ENVIADO";
  const sim = useMailSimulated();
  const consentBlock = email.marketing && !customer?.marketingAllowed;
  const dispatch = email.dispatches?.[0];

  const save = async () => {
    const locked = ["APROVADO", "AGENDADO", "AGUARDANDO_APROVACAO"].includes(email.state);
    const r = await run(() => api(`/api/emails/${email.id}`, { method: "PATCH", body: { subject: subject.trim(), body } }), "Alterações salvas.");
    if (r && locked) setNotice(`O conteúdo mudou após ${email.state === "AGUARDANDO_APROVACAO" ? "a solicitação" : "a aprovação"}: o e-mail voltou para rascunho (nova versão) e exige nova aprovação antes do envio simulado.`);
  };

  const send = async () => {
    setSendError(null);
    try {
      await run(
        async () => {
          try {
            return await api<{ already: boolean }>(`/api/emails/${email.id}/send`, { body: {} });
          } catch (e) {
            setSendError(e instanceof Error ? e.message : "Falha no envio.");
            throw e;
          }
        },
        (r) => (r.already ? "Este e-mail já havia sido enviado. Nenhum novo envio foi feito." : sim ? "Envio simulado registrado." : "E-mail enviado."),
      );
    } catch {
      /* erro exibido pelo toast e no aviso */
    }
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href="/mailx" className="inline-flex items-center gap-1 hover:text-brand-700">
            <ArrowLeft className="size-3.5" /> MailX
          </Link>
        }
        title={email.subject || "(sem assunto)"}
        subtitle={`${EMAIL_TYPE_LABEL[email.type] ?? email.type} para ${customer?.name ?? "—"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <EmailStateBadge state={email.state} />
            <KindBadge marketing={email.marketing} />
            {email.createdByAi && (
              <Badge tone="purple" icon={<Sparkles className="size-3" />}>
                Gerado automaticamente
              </Badge>
            )}
          </div>
        }
      />

      {notice && (
        <Notice tone="warning" className="mb-4" title="Nova aprovação necessária">
          {notice}
        </Notice>
      )}
      {sendError && (
        <Notice tone="danger" className="mb-4" title="Envio não realizado">
          {sendError}
        </Notice>
      )}
      {email.state === "REJEITADO" && (
        <Notice tone="danger" className="mb-4" title="Rejeitado">
          Motivo: {email.rejectionReason}. Edite o conteúdo e solicite aprovação novamente.
        </Notice>
      )}
      {consentBlock && !sent && (
        <Notice tone="warning" className="mb-4" title="Envio será bloqueado">
          {customer?.name ?? "O cliente"} não autorizou comunicações de marketing. A permissão é revalidada no momento do envio.
        </Notice>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_320px]">
        <Card>
          <CardHeader title="Conteúdo" subtitle={sent ? "E-mails enviados (simulação) não podem ser editados." : `Versão atual: v${email.version}${dirty ? " · alterações não salvas" : ""}`} />
          <CardBody className="space-y-4">
            <Field label="Assunto" htmlFor="em-assunto">
              <Input id="em-assunto" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent} maxLength={200} />
            </Field>
            <Field label="Corpo" htmlFor="em-corpo">
              <Textarea id="em-corpo" value={body} onChange={(e) => setBody(e.target.value)} disabled={sent} className="min-h-72" />
            </Field>
            {!sent && (
              <Button onClick={save} loading={pending} disabled={!dirty || !subject.trim() || !body.trim()} icon={<Save className="size-4" />}>
                Salvar
              </Button>
            )}
          </CardBody>
        </Card>

        <div className="min-w-0 space-y-2">
          <p className="text-[13px] font-semibold text-ink-2">Pré-visualização</p>
          <EmailPreview to={email.toEmail} subject={subject} body={body} from={from} marketing={email.marketing} />
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Fluxo de aprovação e envio" icon={<ShieldCheck className="size-4" />} />
            <CardBody className="space-y-3">
              {(email.state === "RASCUNHO" || email.state === "REJEITADO") && (
                <>
                  <p className="text-[13px] text-ink-3">Envie para revisão de um gestor ou administrador.</p>
                  <Button className="w-full" loading={pending} disabled={dirty} onClick={() => run(() => api(`/api/emails/${email.id}/submit`, { body: {} }), "Enviado para aprovação.")}>
                    Solicitar aprovação
                  </Button>
                  {dirty && <p className="text-xs text-warn">Salve as alterações antes de solicitar aprovação.</p>}
                </>
              )}

              {email.state === "AGUARDANDO_APROVACAO" &&
                (canApprove ? (
                  <>
                    <p className="text-[13px] text-ink-3">Revise destinatário, finalidade e conteúdo da versão v{email.version}.</p>
                    <Button
                      className="w-full"
                      loading={pending}
                      disabled={dirty}
                      icon={<CheckCircle2 className="size-4" />}
                      onClick={() => run(() => api(`/api/emails/${email.id}/review`, { body: { approve: true, expectedVersion: email.version } }), `Versão v${email.version} aprovada.`)}
                    >
                      Aprovar v{email.version}
                    </Button>
                    <Field label="Motivo da rejeição" htmlFor="em-motivo">
                      <Input id="em-motivo" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: ajustar tom ou dados do pedido" maxLength={300} />
                    </Field>
                    <Button
                      className="w-full"
                      variant="secondary"
                      loading={pending}
                      icon={<XCircle className="size-4" />}
                      onClick={() => run(() => api(`/api/emails/${email.id}/review`, { body: { approve: false, reason: reason.trim() || undefined, expectedVersion: email.version } }), "E-mail rejeitado.").then((r) => r && setReason(""))}
                    >
                      Rejeitar
                    </Button>
                  </>
                ) : (
                  <Notice tone="info">Aguardando aprovação de um gestor ou administrador. Seu perfil não aprova e-mails.</Notice>
                ))}

              {(email.state === "APROVADO" || email.state === "AGENDADO") && (
                <>
                  <p className="text-[13px] text-ink-3">
                    Aprovado por {email.approverName ?? "—"} (versão v{email.approvedVersion}). Aprovação, versão e permissão de marketing são revalidadas no envio.
                  </p>
                  <Button className="w-full" loading={pending} icon={<Send className="size-4" />} onClick={send}>
                    Enviar agora (simulação)
                  </Button>
                  {email.state === "APROVADO" && (
                    <div className="space-y-2 border-t border-line-2 pt-3">
                      <Field label="Agendar para" htmlFor="em-quando" hint="O agendador local processa itens vencidos ao abrir o MailX ou pelo botão “Processar fila agendada”.">
                        <Input id="em-quando" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                      </Field>
                      <Button
                        className="w-full"
                        variant="secondary"
                        loading={pending}
                        icon={<CalendarClock className="size-4" />}
                        onClick={() => {
                          const d0 = new Date(when);
                          if (Number.isNaN(d0.getTime())) return;
                          run(() => api(`/api/emails/${email.id}/schedule`, { body: { at: d0.toISOString() } }), sim ? "Envio agendado (simulado)." : "Envio agendado.");
                        }}
                      >
                        Agendar envio
                      </Button>
                    </div>
                  )}
                  {email.state === "AGENDADO" && <Notice tone="info">Agendado para {formatDateTime(email.scheduledAt)}. Editar o conteúdo cancela o agendamento e exige nova aprovação.</Notice>}
                </>
              )}

              {sent && (
                <Notice tone="success" title={sim ? "Envio simulado registrado" : "E-mail enviado"}>
                  <KeyValue
                    className="mt-1 sm:grid-cols-1"
                    items={[
                      ["Destinatário", dispatch?.recipientEmail ?? email.toEmail ?? "—"],
                      ["Data", formatDateTime(dispatch?.createdAt)],
                      ["Versão enviada", `v${dispatch?.approvedVersion ?? email.approvedVersion ?? email.version}`],
                      ["Modo", dispatch?.mode === "SIMULATION" || !dispatch ? "Simulação local — nenhum e-mail real foi entregue" : dispatch.mode],
                    ]}
                  />
                </Notice>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Detalhes" />
            <CardBody>
              <KeyValue
                className="sm:grid-cols-1"
                items={[
                  ["Tipo", EMAIL_TYPE_LABEL[email.type] ?? email.type],
                  ["Versão / aprovada", `v${email.version} / ${email.approvedVersion ? `v${email.approvedVersion}` : "—"}`],
                  ["Aprovador", email.approverName ?? "—"],
                  [
                    "Cliente",
                    customer ? (
                      <Link href={`/crm/clientes/${customer.id}`} className="text-brand-700 hover:underline">
                        {customer.name}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  [
                    "Pedido",
                    email.order ? (
                      <Link href={`/vendas/${email.order.id}`} className="text-brand-700 hover:underline">
                        #{email.order.number}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Natureza", email.marketing ? "Marketing (exige permissão)" : "Operacional"],
                  ["Permissão de marketing do cliente", customer ? customer.marketingAllowed ? <Badge tone="success">Permitida</Badge> : <Badge tone="danger">Não permitida</Badge> : "—"],
                  ["Criado em", formatDateTime(email.createdAt)],
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Histórico de versões" icon={<History className="size-4" />} />
            <CardBody className="space-y-3">
              <ol className="space-y-1.5 text-sm">
                {Array.from({ length: email.version }, (_, i) => i + 1).map((v) => (
                  <li key={v} className="flex items-center justify-between gap-2">
                    <span>v{v}</span>
                    <span className="text-xs text-ink-3">{v === email.approvedVersion ? (sent ? "aprovada e enviada (simulação)" : "aprovada") : v === email.version ? "atual" : "substituída"}</span>
                  </li>
                ))}
              </ol>
              {email.history.length > 0 && (
                <ul className="space-y-2 border-t border-line-2 pt-3">
                  {(email.history as Any[]).map((h) => {
                    let meta: Record<string, unknown> = {};
                    try {
                      meta = JSON.parse(h.metadata);
                    } catch {}
                    return (
                      <li key={h.id} className="text-xs">
                        <span className="font-medium text-ink-2">{ACTION_LABEL[h.action] ?? h.action}</span>
                        {meta.versao != null && <span className="text-ink-3"> · v{String(meta.versao)}</span>} · {h.actorType === "AI" ? "IA" : h.actorType === "SYSTEM" ? "Sistema" : userNames[h.actorId] ?? "—"} ·{" "}
                        <span className="text-ink-3">{formatDateTime(h.createdAt)}</span>
                        {typeof meta.motivo === "string" && meta.motivo && <span className="block text-ink-3">Motivo: {meta.motivo}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
