"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2, History, Save, Send, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, KeyValue, Notice, PageHeader, Textarea } from "@/components/ui";
import { EMAIL_TYPE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { B } from "@/mockup/MockShell";
import { approveEmail, can, customerName, scheduleEmail, sendEmail, submitEmail, updateEmail } from "@/mockup/logic";
import { EmailPreview, EmailStateBadge, KindBadge } from "../_components/shared";

function localDefault() {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function EmailEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { state, run } = useMock();
  const email = state.emails.find((e) => e.id === id);
  const [subject, setSubject] = useState(email?.subject ?? "");
  const [body, setBody] = useState(email?.body ?? "");
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(localDefault());
  const [notice, setNotice] = useState<string | null>(null);

  // sincroniza o formulário quando a versão muda (ex.: após salvar)
  useEffect(() => {
    if (!email) return;
    setSubject(email.subject);
    setBody(email.body);
  }, [email?.id, email?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const history = useMemo(() => {
    if (!email) return [];
    return state.audit.filter((a) => a.entity.startsWith("E-mail ") && (a.entity.includes(email.subject) || a.detail.includes(customerName(state, email.customerId)))).slice(0, 12);
  }, [state, email]);

  if (!email)
    return (
      <Card>
        <EmptyState title="E-mail não encontrado" description="Ele pode ter sido removido ao restaurar os dados de demonstração." action={<Link href={`${B}/mailx`} className="text-sm font-medium text-brand-700 hover:underline">Voltar ao MailX</Link>} />
      </Card>
    );

  const customer = email.customerId ? state.customers.find((c) => c.id === email.customerId) : null;
  const order = email.orderId ? state.orders.find((o) => o.id === email.orderId) : null;
  const dirty = subject !== email.subject || body !== email.body;
  const sent = email.state === "ENVIADO_SIMULADO";
  const canApprove = can(state, "mail:approve");
  const consentBlock = email.marketing && !customer?.marketingAllowed;
  const from = `${state.settings.company.displayName || state.org.name} <${state.settings.company.email || "contato@exemplo.example"}>`;

  const save = () => {
    const wasLocked = ["APROVADO", "AGENDADO", "AGUARDANDO_APROVACAO"].includes(email.state);
    const ok = run((d) => updateEmail(d, email.id, { subject: subject.trim(), body }), "Alterações salvas.");
    if (ok !== undefined && wasLocked) setNotice(`O conteúdo mudou após ${email.state === "AGUARDANDO_APROVACAO" ? "a solicitação" : "a aprovação"}: o e-mail voltou para rascunho (nova versão) e exige nova aprovação antes do envio simulado.`);
  };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        breadcrumb={
          <Link href={`${B}/mailx`} className="inline-flex items-center gap-1 hover:text-brand-700">
            <ArrowLeft className="size-3.5" /> MailX
          </Link>
        }
        title={email.subject || "(sem assunto)"}
        subtitle={`${EMAIL_TYPE_LABEL[email.type] ?? email.type} para ${customerName(state, email.customerId)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <EmailStateBadge state={email.state} />
            <KindBadge marketing={email.marketing} />
            {email.createdByAi && (
              <Badge tone="purple" icon={<Sparkles className="size-3" />}>
                Gerado pela IA (simulada)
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
              <Input id="em-assunto" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={sent} />
            </Field>
            <Field label="Corpo" htmlFor="em-corpo">
              <Textarea id="em-corpo" value={body} onChange={(e) => setBody(e.target.value)} disabled={sent} className="min-h-72" />
            </Field>
            {!sent && (
              <Button onClick={save} disabled={!dirty || !subject.trim() || !body.trim()} icon={<Save className="size-4" />}>
                Salvar
              </Button>
            )}
          </CardBody>
        </Card>

        <div className="min-w-0 space-y-2">
          <p className="text-[13px] font-semibold text-ink-2">Pré-visualização</p>
          <EmailPreview to={email.toEmail} subject={subject} body={body} from={from} unsubscribeHref={email.marketing && email.customerId ? `/mockup-publico/descadastro/${email.customerId}` : null} />
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Fluxo de aprovação e envio" icon={<ShieldCheck className="size-4" />} />
            <CardBody className="space-y-3">
              {(email.state === "RASCUNHO" || email.state === "REJEITADO") && (
                <>
                  <p className="text-[13px] text-ink-3">Envie para revisão de um gestor ou administrador.</p>
                  <Button className="w-full" disabled={dirty} onClick={() => run((d) => submitEmail(d, email.id), "Enviado para aprovação.")}>
                    Solicitar aprovação
                  </Button>
                  {dirty && <p className="text-xs text-warn">Salve as alterações antes de solicitar aprovação.</p>}
                </>
              )}

              {email.state === "AGUARDANDO_APROVACAO" &&
                (canApprove ? (
                  <>
                    <p className="text-[13px] text-ink-3">Revise destinatário, finalidade e conteúdo da versão v{email.version}.</p>
                    <Button className="w-full" disabled={dirty} icon={<CheckCircle2 className="size-4" />} onClick={() => run((d) => approveEmail(d, email.id, true), `Versão v${email.version} aprovada.`)}>
                      Aprovar v{email.version}
                    </Button>
                    <Field label="Motivo da rejeição" htmlFor="em-motivo">
                      <Input id="em-motivo" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: ajustar tom ou dados do pedido" />
                    </Field>
                    <Button
                      className="w-full"
                      variant="secondary"
                      icon={<XCircle className="size-4" />}
                      onClick={() => {
                        if (run((d) => approveEmail(d, email.id, false, reason.trim() || undefined), "E-mail rejeitado.") !== undefined) setReason("");
                      }}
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
                    Aprovado por {email.approvedBy ?? "—"} (versão v{email.approvedVersion}). Permissões e versão são revalidadas no envio.
                  </p>
                  <Button className="w-full" icon={<Send className="size-4" />} onClick={() => run((d) => sendEmail(d, email.id), "Envio simulado registrado.")}>
                    Enviar agora (simulação)
                  </Button>
                  {email.state === "APROVADO" && (
                    <div className="space-y-2 border-t border-line-2 pt-3">
                      <Field label="Agendar para" htmlFor="em-quando" hint="O agendador local processa itens vencidos a cada 30 s enquanto a demonstração estiver aberta.">
                        <Input id="em-quando" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                      </Field>
                      <Button
                        className="w-full"
                        variant="secondary"
                        icon={<CalendarClock className="size-4" />}
                        onClick={() => {
                          const d0 = new Date(when);
                          if (Number.isNaN(d0.getTime())) return;
                          run((d) => scheduleEmail(d, email.id, d0.toISOString()), "Envio agendado (simulado).");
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
                <Notice tone="success" title="Envio simulado registrado">
                  <KeyValue
                    className="mt-1 sm:grid-cols-1"
                    items={[
                      ["Destinatário", email.toEmail ?? "—"],
                      ["Data", formatDateTime(email.sentAt)],
                      ["Versão enviada", `v${email.approvedVersion ?? email.version}`],
                      ["Modo", "Simulação local — nenhum e-mail real foi entregue"],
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
                  ["Aprovador", email.approvedBy ?? "—"],
                  [
                    "Cliente",
                    customer ? (
                      <Link href={`${B}/crm/clientes/${customer.id}`} className="text-brand-700 hover:underline">
                        {customer.name}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  [
                    "Pedido",
                    order ? (
                      <Link href={`${B}/vendas/${order.id}`} className="text-brand-700 hover:underline">
                        #{order.number} · {formatBRL(order.totalCents)}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Natureza", email.marketing ? "Marketing (exige permissão)" : "Operacional"],
                  ["Permissão de marketing do cliente", customer ? (customer.marketingAllowed ? <Badge tone="success">Permitida</Badge> : <Badge tone="danger">Não permitida</Badge>) : "—"],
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
                    <span className="text-xs text-ink-3">
                      {v === email.approvedVersion ? (sent ? "aprovada e enviada (simulação)" : "aprovada") : v === email.version ? "atual" : "substituída"}
                    </span>
                  </li>
                ))}
              </ol>
              {history.length > 0 && (
                <ul className="space-y-2 border-t border-line-2 pt-3">
                  {history.map((h) => (
                    <li key={h.id} className="text-xs">
                      <span className="font-mono text-ink-2">{h.action}</span> · {h.actor} · <span className="text-ink-3">{formatDateTime(h.at)}</span>
                      {h.detail && <span className="block text-ink-3">{h.detail}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
