"use client";

import { useState } from "react";
import { Bot, Check, Copy, ExternalLink, FlaskConical, Globe, KeyRound, Link2, Lock, Mail, MessageCircle, RefreshCw, Send, ShieldCheck, Store, UserPlus, Users, X } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Field, Input, Modal, Notice, Select, Table, Td, Textarea, Th, Tr, cx, useToast, type Tone } from "@/components/ui";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { can } from "@/mockup/logic";
import { setUserRole } from "@/mockup/extra-atendimento";
import {
  AI_MODELS,
  CONSENT_LABEL,
  CONSENT_SOURCE_LABEL,
  PRIVACY_TYPE_LABEL,
  adminPasswordReset,
  aiIsLive,
  cancelInvite,
  changeOwnPassword,
  checkDns,
  customerDataSummary,
  inviteStatus,
  inviteUser,
  isUserActive,
  mailIsLive,
  passwordProblems,
  publishPolicy,
  readReal,
  resendInvite,
  resolvePrivacyRequest,
  saveAi,
  saveChat,
  saveMail,
  savePrivacy,
  setUserActive,
  simulateAiKey,
  simulateMailKey,
  testAi,
  testMail,
  type MPrivacyRequest,
  type MReal,
  type MTest,
} from "@/mockup/extra-real";

import { StoreCard, StoreStatusPill } from "./store-tab";
import { readStore } from "@/mockup/extra-loja";

const PUB = "/mockup-publico";

function absolute(path: string) {
  if (typeof window === "undefined") return path;
  // Na demonstração publicada (sem servidor) mostra um endereço de exemplo da loja.
  if ((window as unknown as { __XITERS_SPA__?: boolean }).__XITERS_SPA__) return `https://sualoja.com.br${path.replace(/^\/mockup-publico/, "")}`;
  return `${window.location.origin}${path}`;
}

function CopyButton({ text, label = "Copiar link" }: { text: string; label?: string }) {
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<Copy className="size-4" />}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => toast("Copiado.", "success"),
          () => toast("Não foi possível copiar. Selecione e copie manualmente.", "warning"),
        );
      }}
    >
      {label}
    </Button>
  );
}

function SimNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 rounded-lg border border-dashed border-amber-300 bg-warn-50 px-3 py-2 text-xs text-warn">
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{children}</span>
    </p>
  );
}

function TestResult({ t }: { t: MTest | null }) {
  if (!t) return <p className="text-xs text-ink-3">Ainda não testado.</p>;
  return (
    <Notice tone={t.ok ? "success" : "danger"} title={t.ok ? "Teste concluído" : "Teste falhou"}>
      {t.detail} <span className="text-ink-3">({formatDateTime(t.at)})</span>
    </Notice>
  );
}

function PasswordChecklist({ pw, email }: { pw: string; email?: string }) {
  const problems = passwordProblems(pw, email);
  const rules = ["pelo menos 10 caracteres", "letras e números", "não usar senhas comuns", ...(email ? ["não conter o seu e-mail"] : [])];
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      {rules.map((r) => {
        const ok = pw.length > 0 && !problems.includes(r);
        return (
          <li key={r} className={cx("flex items-center gap-1.5", ok ? "text-ok" : "text-ink-3")}>
            {ok ? <Check className="size-3.5" aria-hidden /> : <span className="inline-block size-3.5 rounded-full border border-line" aria-hidden />}
            {r}
          </li>
        );
      })}
    </ul>
  );
}

// ================================================================== Equipe

export function TeamSection() {
  const { state, run } = useMock();
  const r = readReal(state);
  const admin = can(state, "users:manage");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "OPERADOR" as Role });
  const [linkModal, setLinkModal] = useState<{ title: string; text: string; href: string } | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const me = state.users.find((u) => u.id === state.currentUserId)!;

  const submitInvite = () => {
    const inv = run((d) => inviteUser(d, form), "Convite criado.");
    if (!inv) return;
    setInviteOpen(false);
    setForm({ name: "", email: "", role: "OPERADOR" });
    setLinkModal({ title: "Convite enviado", text: `${inv.name} vai receber um e-mail em ${inv.email} com o link abaixo, válido por 72 horas. Na demonstração, nenhum e-mail sai: abra o link para ver o que a pessoa verá.`, href: `${PUB}/convite/${inv.id}` });
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Pessoas com acesso"
          subtitle="Cada pessoa entra com o próprio e-mail e senha. Ninguém vê ou define a senha de outra pessoa."
          icon={<Users className="size-4" />}
          actions={
            admin && (
              <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviteOpen(true)}>
                Convidar pessoa
              </Button>
            )
          }
        />
        {!admin && (
          <CardBody className="pb-0">
            <Notice tone="info" title="Somente leitura para o seu perfil">
              Somente administradores convidam pessoas, mudam funções e bloqueiam acessos. Troque de perfil no menu do usuário para ver.
            </Notice>
          </CardBody>
        )}
        <Table>
          <thead>
            <tr>
              <Th>Nome</Th>
              <Th>E-mail</Th>
              <Th>Função</Th>
              <Th>Acesso</Th>
              {admin && <Th align="right">Ações</Th>}
            </tr>
          </thead>
          <tbody>
            {state.users.map((u) => {
              const active = isUserActive(state, u.id);
              const self = u.id === state.currentUserId;
              return (
                <Tr key={u.id}>
                  <Td className="font-medium">
                    {u.name} {self && <Badge tone="purple" withIcon={false}>você</Badge>}
                  </Td>
                  <Td className="text-ink-2">{u.email}</Td>
                  <Td>
                    {admin && !self ? (
                      <Select aria-label={`Função de ${u.name}`} value={u.role} onChange={(e) => run((d) => setUserRole(d, u.id, e.target.value as Role), `Função de ${u.name} atualizada.`)} className="h-8 w-44">
                        {ROLES.map((ro) => (
                          <option key={ro} value={ro}>
                            {ROLE_LABEL[ro]}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      ROLE_LABEL[u.role]
                    )}
                  </Td>
                  <Td>{active ? <Badge tone="success">Ativo</Badge> : <Badge tone="danger">Bloqueado</Badge>}</Td>
                  {admin && (
                    <Td align="right">
                      {!self && (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<KeyRound className="size-4" />}
                            disabled={!active}
                            onClick={() => {
                              const l = run((d) => adminPasswordReset(d, u.id), "Link de redefinição criado.");
                              if (l) setLinkModal({ title: "Redefinição de senha enviada", text: `${u.name} vai receber em ${u.email} um link para criar uma nova senha, válido por 1 hora. Você não vê nem escolhe a senha dela.`, href: `${PUB}/redefinir/${l.id}` });
                            }}
                          >
                            Redefinir senha
                          </Button>
                          <Button size="sm" variant={active ? "ghost" : "subtle"} icon={active ? <Lock className="size-4" /> : <RefreshCw className="size-4" />} onClick={() => run((d) => setUserActive(d, u.id, !active), active ? `Acesso de ${u.name} bloqueado.` : `Acesso de ${u.name} reativado.`)}>
                            {active ? "Bloquear" : "Reativar"}
                          </Button>
                        </div>
                      )}
                    </Td>
                  )}
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      <Card>
        <CardHeader title="Convites" subtitle="Links individuais, válidos por 72 horas e usados uma única vez" icon={<Link2 className="size-4" />} />
        {r.invites.length === 0 ? (
          <CardBody>
            <EmptyState icon={<UserPlus className="size-5" />} title="Nenhum convite ainda" description={admin ? "Use “Convidar pessoa” para chamar alguém da equipe." : "O administrador ainda não convidou ninguém."} />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Pessoa</Th>
                <Th>Função</Th>
                <Th>Situação</Th>
                <Th>Validade</Th>
                <Th align="right">Ações</Th>
              </tr>
            </thead>
            <tbody>
              {r.invites.map((inv) => {
                const st = inviteStatus(inv);
                const tone: Tone = st === "ACEITO" ? "success" : st === "PENDENTE" ? "info" : st === "EXPIRADO" ? "warning" : "neutral";
                return (
                  <Tr key={inv.id}>
                    <Td>
                      <span className="block font-medium">{inv.name}</span>
                      <span className="block text-xs text-ink-3">{inv.email}</span>
                    </Td>
                    <Td>{ROLE_LABEL[inv.role]}</Td>
                    <Td>
                      <Badge tone={tone}>{{ PENDENTE: "Aguardando", ACEITO: "Aceito", CANCELADO: "Cancelado", EXPIRADO: "Expirado" }[st]}</Badge>
                    </Td>
                    <Td className="text-ink-2">{st === "ACEITO" ? `Aceito em ${formatDateTime(inv.acceptedAt)}` : st === "PENDENTE" ? `Até ${formatDateTime(inv.expiresAt)}` : "—"}</Td>
                    <Td align="right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {st === "PENDENTE" && (
                          <a href={`${PUB}/convite/${inv.id}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-brand-700 hover:bg-brand-50">
                            <ExternalLink className="size-4" /> Abrir convite
                          </a>
                        )}
                        {admin && (st === "PENDENTE" || st === "EXPIRADO") && (
                          <Button size="sm" variant="ghost" icon={<Send className="size-4" />} onClick={() => run((d) => resendInvite(d, inv.id), "Convite reenviado (simulado).")} disabled={st === "EXPIRADO" && inv.state !== "PENDENTE"}>
                            Reenviar
                          </Button>
                        )}
                        {admin && st === "PENDENTE" && (
                          <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => run((d) => cancelInvite(d, inv.id), "Convite cancelado.")}>
                            Cancelar
                          </Button>
                        )}
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Sua senha" subtitle={`${me.name} · ${me.email}`} icon={<KeyRound className="size-4" />} actions={<Button size="sm" variant="secondary" onClick={() => setPwOpen(true)}>Trocar senha</Button>} />
        <CardBody>
          <p className="text-sm text-ink-2">Ao trocar a senha, as outras sessões abertas com a sua conta são encerradas. Esqueceu a senha? Na tela de entrada há o link “Esqueci minha senha”.</p>
        </CardBody>
      </Card>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Convidar pessoa"
        description="A pessoa recebe um e-mail com um link pessoal e cria a própria senha."
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Voltar
            </Button>
            <Button icon={<Send className="size-4" />} onClick={submitInvite}>
              Enviar convite
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nome" htmlFor="inv-nome" required>
            <Input id="inv-nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="E-mail" htmlFor="inv-email" required>
            <Input id="inv-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Função" htmlFor="inv-funcao" hint="Dá para mudar depois. Operadores não veem custos nem aprovam envios.">
            <Select id="inv-funcao" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {ROLES.map((ro) => (
                <option key={ro} value={ro}>
                  {ROLE_LABEL[ro]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Trocar senha"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPwOpen(false)}>
              Voltar
            </Button>
            <Button
              onClick={() => {
                const ok = run((d) => changeOwnPassword(d, pw.current, pw.next, pw.confirm), "Senha alterada. As outras sessões foram encerradas.");
                if (ok !== undefined) {
                  setPwOpen(false);
                  setPw({ current: "", next: "", confirm: "" });
                }
              }}
            >
              Salvar nova senha
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Senha atual" htmlFor="pw-atual">
            <Input id="pw-atual" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label="Nova senha" htmlFor="pw-nova" hint={<PasswordChecklist pw={pw.next} email={me.email} />}>
            <Input id="pw-nova" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="Repita a nova senha" htmlFor="pw-conf">
            <Input id="pw-conf" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
          <SimNote>Na demonstração a senha atual não é conferida e nada é guardado. No sistema real, a senha é guardada só como código irreversível (hash).</SimNote>
        </div>
      </Modal>

      <Modal
        open={!!linkModal}
        onClose={() => setLinkModal(null)}
        title={linkModal?.title ?? ""}
        footer={
          <Button variant="secondary" onClick={() => setLinkModal(null)}>
            Fechar
          </Button>
        }
      >
        {linkModal && (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">{linkModal.text}</p>
            <div className="break-all rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs">{absolute(linkModal.href)}</div>
            <div className="flex flex-wrap gap-2">
              <a href={linkModal.href} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600">
                <ExternalLink className="size-4" /> Abrir como a pessoa veria
              </a>
              <CopyButton text={absolute(linkModal.href)} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ================================================================== Integrações

function StatusPill({ live, on, off }: { live: boolean; on: string; off: string }) {
  return <Badge tone={live ? "success" : "warning"}>{live ? on : off}</Badge>;
}

export function IntegrationsTab() {
  const { state } = useMock();
  const r = readReal(state);
  const admin = can(state, "rules:write");
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3">
          <span className="flex items-center gap-2 whitespace-nowrap text-sm font-medium text-ink">
            <Store className="size-4" /> Loja virtual
          </span>
          <StoreStatusPill link={readStore(state)} />
        </div>
        {[
          { label: "IA no atendimento", icon: <Bot className="size-4" />, live: aiIsLive(r), on: "Conectada", off: "Modo demonstração" },
          { label: "Envio de e-mail", icon: <Mail className="size-4" />, live: mailIsLive(r), on: "Enviando de verdade", off: "Simulação" },
          { label: "Chat do site", icon: <MessageCircle className="size-4" />, live: r.chat.enabled, on: "Aberto para clientes", off: "Fechado" },
        ].map((x) => (
          <div key={x.label} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-3">
            <span className="flex items-center gap-2 whitespace-nowrap text-sm font-medium text-ink">
              {x.icon} {x.label}
            </span>
            <StatusPill live={x.live} on={x.on} off={x.off} />
          </div>
        ))}
      </div>
      {!admin && (
        <Notice tone="info" title="IA e e-mail só são alterados por administradores">
          Seu perfil pode consultar a situação deles. A loja virtual pode ser conectada e ajustada por gestores. Troque para a administradora no menu do usuário para configurar o resto.
        </Notice>
      )}
      <StoreCard />
      <AiCard r={r} admin={admin} />
      <MailCard r={r} admin={admin} />
      <ChatCard r={r} />
    </div>
  );
}

function AiCard({ r, admin }: { r: MReal; admin: boolean }) {
  const { run } = useMock();
  const [limit, setLimit] = useState(formatBRL(r.ai.monthlyLimitCents).replace("R$", "").trim());
  const usedPct = r.ai.monthlyLimitCents ? Math.min(100, Math.round((r.ai.usedCents / r.ai.monthlyLimitCents) * 100)) : 0;
  return (
    <Card>
      <CardHeader title="IA real" subtitle="Usada para redigir respostas a clientes e ao assistente interno, sempre dentro das regras da loja" icon={<Bot className="size-4" />} actions={<StatusPill live={aiIsLive(r)} on="Conectada" off="Modo demonstração" />} />
      <CardBody className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Provedor" htmlFor="ai-prov">
            <Select id="ai-prov" value={r.ai.provider} disabled={!admin} onChange={(e) => run((d) => saveAi(d, { provider: e.target.value as MReal["ai"]["provider"] }), "Provedor alterado. Teste a conexão.")}>
              <option value="DEMO">Demonstração (sem custo)</option>
              <option value="ANTHROPIC">Anthropic (Claude)</option>
              <option value="OPENAI">Compatível com OpenAI</option>
            </Select>
          </Field>
          <Field label="Modelo" htmlFor="ai-model">
            <Select id="ai-model" value={r.ai.model} disabled={!admin || r.ai.provider === "DEMO"} onChange={(e) => run((d) => saveAi(d, { model: e.target.value }), "Modelo alterado.")}>
              {AI_MODELS[r.ai.provider].map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Limite de gasto por mês (R$)" htmlFor="ai-lim" hint="Ao atingir o limite, as conversas vão para a equipe.">
            <div className="flex gap-2">
              <Input id="ai-lim" inputMode="decimal" value={limit} disabled={!admin} onChange={(e) => setLimit(e.target.value)} />
              {admin && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    const c = parseBRL(limit);
                    run((d) => saveAi(d, { monthlyLimitCents: c ?? -1 }), "Limite salvo.");
                  }}
                >
                  Salvar
                </Button>
              )}
            </div>
          </Field>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span>Gasto neste mês</span>
            <span>
              {formatBRL(r.ai.usedCents)} de {formatBRL(r.ai.monthlyLimitCents)}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-line-2" role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Gasto de IA no mês">
            <div className="h-full rounded-full bg-brand" style={{ width: `${usedPct}%` }} />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="size-4" /> Chave de acesso
              <Badge tone={r.ai.keyStatus === "CONFIGURADA" ? "success" : "warning"}>{r.ai.keyStatus === "CONFIGURADA" ? "Encontrada no servidor" : "Não encontrada"}</Badge>
            </p>
            <p className="text-[13px] text-ink-2">
              Por segurança, a chave <strong>não é digitada nesta tela</strong>. Ela fica guardada no servidor, na variável <code className="rounded bg-canvas px-1">AI_API_KEY</code>, colocada por quem configura a hospedagem. Ninguém da equipe consegue vê-la depois.
            </p>
            {admin && r.ai.provider !== "DEMO" && (
              <Button size="sm" variant="subtle" icon={<FlaskConical className="size-4" />} onClick={() => run((d) => simulateAiKey(d, r.ai.keyStatus !== "CONFIGURADA"))}>
                {r.ai.keyStatus === "CONFIGURADA" ? "Simular chave removida" : "Simular chave colocada no servidor"}
              </Button>
            )}
          </div>
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="text-sm font-semibold text-ink">Testar conexão</p>
            <TestResult t={r.ai.lastTest} />
            {admin && (
              <Button size="sm" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => run((d) => testAi(d), (t) => (t.ok ? "Conexão testada." : null))}>
                Testar agora
              </Button>
            )}
          </div>
        </div>

        <Checkbox
          label="Deixar a IA responder clientes no chat do site"
          hint="Desligado: toda mensagem de cliente vai direto para a equipe."
          checked={r.ai.customerChatEnabled}
          onChange={(v) => admin && run((d) => saveAi(d, { customerChatEnabled: v }), v ? "A IA voltará a responder clientes." : "Mensagens de clientes irão direto para a equipe.")}
        />

        <div className="grid gap-3 md:grid-cols-2">
          <Notice tone="info" title="O que a IA real faz">
            Redige respostas com base só nos dados que o sistema libera: preço de venda, estoque, prazos, políticas e pedidos de quem confirmou o e-mail. Os números continuam calculados pelo sistema, não pelo modelo.
          </Notice>
          <Notice tone="warning" title="O que ela nunca faz">
            Dar desconto, confirmar troca ou reembolso, revelar custos e fornecedores, comprar ou pagar algo, ou informar pedido de quem não confirmou o e-mail. Se o provedor falhar, a conversa vai para a equipe sem prometer nada.
          </Notice>
        </div>
      </CardBody>
    </Card>
  );
}

function MailCard({ r, admin }: { r: MReal; admin: boolean }) {
  const { run } = useMock();
  const [f, setF] = useState({ fromName: r.mail.fromName, fromEmail: r.mail.fromEmail, replyTo: r.mail.replyTo, dailyLimit: String(r.mail.dailyLimit) });
  return (
    <Card>
      <CardHeader title="Envio de e-mail" subtitle="Confirmações, pós-venda e campanhas do MailX saem do seu domínio" icon={<Mail className="size-4" />} actions={<StatusPill live={mailIsLive(r)} on="Enviando de verdade" off="Simulação" />} />
      <CardBody className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Como enviar" htmlFor="ml-prov">
            <Select id="ml-prov" value={r.mail.provider} disabled={!admin} onChange={(e) => run((d) => saveMail(d, { provider: e.target.value as MReal["mail"]["provider"] }), "Forma de envio alterada.")}>
              <option value="SIMULACAO">Simulação (nada é enviado)</option>
              <option value="RESEND">Serviço de envio por API (ex.: Resend)</option>
              <option value="SMTP">SMTP do seu provedor de e-mail</option>
            </Select>
          </Field>
          <Field label="Limite de envios por dia" htmlFor="ml-lim" hint="Protege a reputação do domínio contra envios em massa por engano.">
            <Input id="ml-lim" inputMode="numeric" value={f.dailyLimit} disabled={!admin} onChange={(e) => setF({ ...f, dailyLimit: e.target.value })} />
          </Field>
          <Field label="Nome do remetente" htmlFor="ml-nome">
            <Input id="ml-nome" value={f.fromName} disabled={!admin} onChange={(e) => setF({ ...f, fromName: e.target.value })} />
          </Field>
          <Field label="E-mail do remetente" htmlFor="ml-de" hint={`Precisa ser do domínio ${r.mail.domain}.`}>
            <Input id="ml-de" type="email" value={f.fromEmail} disabled={!admin} onChange={(e) => setF({ ...f, fromEmail: e.target.value })} />
          </Field>
          <Field label="Respostas dos clientes vão para" htmlFor="ml-resp">
            <Input id="ml-resp" type="email" value={f.replyTo} disabled={!admin} onChange={(e) => setF({ ...f, replyTo: e.target.value })} />
          </Field>
          {admin && (
            <div className="flex items-end">
              <Button variant="secondary" onClick={() => run((d) => saveMail(d, { fromName: f.fromName, fromEmail: f.fromEmail, replyTo: f.replyTo, dailyLimit: Number(f.dailyLimit) }), "Dados de envio salvos.")}>
                Salvar remetente
              </Button>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Globe className="size-4" /> Registros no DNS do domínio {r.mail.domain}
            </p>
            {admin && (
              <Button size="sm" variant="secondary" icon={<RefreshCw className="size-4" />} onClick={() => run((d) => checkDns(d), "Domínio verificado (simulado).")}>
                Verificar domínio
              </Button>
            )}
          </div>
          <p className="mb-2 text-[13px] text-ink-2">Quem cuida do seu domínio adiciona estes registros uma vez. Sem eles, os e-mails tendem a cair no spam.</p>
          <div className="overflow-x-auto rounded-xl border border-line-2">
            <Table>
              <thead>
                <tr>
                  <Th>Tipo</Th>
                  <Th>Nome</Th>
                  <Th>Valor</Th>
                  <Th>Para quê</Th>
                  <Th>Situação</Th>
                </tr>
              </thead>
              <tbody>
                {r.mail.dns.map((d) => (
                  <Tr key={d.name}>
                    <Td className="font-mono text-xs">{d.type}</Td>
                    <Td className="break-all font-mono text-xs">{d.name}</Td>
                    <Td className="break-all font-mono text-xs">{d.value}</Td>
                    <Td className="text-xs text-ink-2">{d.purpose}</Td>
                    <Td>{d.status === "VERIFICADO" ? <Badge tone="success">Ok</Badge> : <Badge tone="warning">Pendente</Badge>}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="size-4" /> Chave do provedor
              <Badge tone={r.mail.keyStatus === "CONFIGURADA" ? "success" : "warning"}>{r.mail.keyStatus === "CONFIGURADA" ? "Encontrada no servidor" : "Não encontrada"}</Badge>
            </p>
            <p className="text-[13px] text-ink-2">
              Também fica só no servidor (<code className="rounded bg-canvas px-1">MAIL_API_KEY</code>), nunca nesta tela.
            </p>
            {admin && r.mail.provider !== "SIMULACAO" && (
              <Button size="sm" variant="subtle" icon={<FlaskConical className="size-4" />} onClick={() => run((d) => simulateMailKey(d, r.mail.keyStatus !== "CONFIGURADA"))}>
                {r.mail.keyStatus === "CONFIGURADA" ? "Simular chave removida" : "Simular chave colocada no servidor"}
              </Button>
            )}
          </div>
          <div className="space-y-3 rounded-xl border border-line-2 p-4">
            <p className="text-sm font-semibold text-ink">E-mail de teste</p>
            <TestResult t={r.mail.lastTest} />
            {admin && (
              <Button size="sm" variant="secondary" icon={<Send className="size-4" />} onClick={() => run((d) => testMail(d), (t) => (t.ok ? "Teste concluído." : null))}>
                Enviar teste para mim
              </Button>
            )}
          </div>
        </div>
        <Notice tone="info" title="Regras que continuam valendo com envio real">
          Todo e-mail passa pela aprovação no MailX. E-mails de marketing saem com link de descadastro, e clientes sem permissão são bloqueados automaticamente. E-mails sobre pedidos continuam chegando para quem se descadastrou do marketing.
        </Notice>
      </CardBody>
    </Card>
  );
}

function ChatCard({ r }: { r: MReal }) {
  const { state, run } = useMock();
  const editable = can(state, "settings:write");
  const [f, setF] = useState({ slug: r.chat.slug, greeting: r.chat.greeting });
  const publicPath = `${PUB}/chat/${r.chat.slug}`;
  const embed = `<script src="https://SEU-DOMINIO/chat.js" data-loja="${r.chat.slug}" async></script>`;
  return (
    <Card>
      <CardHeader title="Chat do site" subtitle="Clientes conversam com a loja pelo navegador, sem instalar nada" icon={<MessageCircle className="size-4" />} actions={<StatusPill live={r.chat.enabled} on="Aberto" off="Fechado" />} />
      <CardBody className="space-y-5">
        {!r.privacy.published && (
          <Notice tone="warning" title="Falta a política de privacidade">
            O chat coleta nome e e-mail, então só abre depois que a política de privacidade for publicada na aba Privacidade (LGPD).
          </Notice>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Endereço do chat" htmlFor="ch-slug" hint="Só letras minúsculas, números e hífen.">
            <Input id="ch-slug" value={f.slug} disabled={!editable} onChange={(e) => setF({ ...f, slug: e.target.value })} />
          </Field>
          <Field label="Primeira mensagem" htmlFor="ch-greet">
            <Textarea id="ch-greet" rows={3} value={f.greeting} disabled={!editable} onChange={(e) => setF({ ...f, greeting: e.target.value })} />
          </Field>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => run((d) => saveChat(d, { slug: f.slug, greeting: f.greeting }), "Chat salvo.")}>
              Salvar
            </Button>
            <Button variant={r.chat.enabled ? "secondary" : "primary"} onClick={() => run((d) => saveChat(d, { enabled: !r.chat.enabled }), r.chat.enabled ? "Chat fechado para clientes." : "Chat aberto para clientes.")}>
              {r.chat.enabled ? "Fechar chat" : "Abrir chat para clientes"}
            </Button>
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-line-2 p-4">
            <p className="text-sm font-semibold text-ink">Link para divulgar</p>
            <p className="break-all rounded-lg bg-canvas px-3 py-2 font-mono text-xs">{absolute(publicPath)}</p>
            <div className="flex flex-wrap gap-2">
              <a href={publicPath} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[13px] font-medium text-white hover:bg-brand-600">
                <ExternalLink className="size-4" /> Abrir como cliente
              </a>
              <CopyButton text={absolute(publicPath)} />
            </div>
          </div>
          <div className="space-y-2 rounded-xl border border-line-2 p-4">
            <p className="text-sm font-semibold text-ink">Botão de chat no seu site</p>
            <p className="text-[13px] text-ink-2">Quem cuida do site cola este código uma vez.</p>
            <p className="break-all rounded-lg bg-canvas px-3 py-2 font-mono text-xs">{embed}</p>
            <CopyButton text={embed} label="Copiar código" />
          </div>
        </div>
        <SimNote>Na demonstração, converse como cliente e depois responda pelo Atendimento: a conversa aparece dos dois lados. WhatsApp exige conta comercial na Meta e ficou para depois.</SimNote>
      </CardBody>
    </Card>
  );
}

// ================================================================== Privacidade

export function PrivacyTab() {
  const { state, run } = useMock();
  const r = readReal(state);
  const admin = can(state, "users:manage");
  const responder = can(state, "settings:write");
  const [f, setF] = useState({ controllerName: r.privacy.controllerName, dpoName: r.privacy.dpoName, dpoEmail: r.privacy.dpoEmail, retentionMonths: String(r.privacy.retentionMonths) });
  const [open, setOpen] = useState<MPrivacyRequest | null>(null);
  const [note, setNote] = useState("");
  const todayIso = new Date().toISOString().slice(0, 10);
  const openCount = r.privacyRequests.filter((x) => x.state === "ABERTO").length;

  const resolve = (approve: boolean) => {
    if (!open) return;
    const ok = run((d) => resolvePrivacyRequest(d, open.id, approve, note), approve ? "Pedido concluído e titular avisado (simulado)." : "Pedido recusado e titular avisado (simulado).");
    if (ok !== undefined) {
      setOpen(null);
      setNote("");
    }
  };
  const summary = open ? customerDataSummary(state, open.customerId) : null;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Política de privacidade"
          subtitle="Exigida pela LGPD antes de coletar dados de clientes pelo chat ou por e-mail"
          icon={<ShieldCheck className="size-4" />}
          actions={r.privacy.published ? <Badge tone="success">Versão {r.privacy.policyVersion} publicada</Badge> : <Badge tone="warning">Não publicada</Badge>}
        />
        <CardBody className="space-y-4">
          {!admin && (
            <Notice tone="info" title="Somente administradores alteram a política">
              Gestores respondem os pedidos dos titulares logo abaixo.
            </Notice>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Empresa responsável pelos dados" htmlFor="pv-ctrl">
              <Input id="pv-ctrl" value={f.controllerName} disabled={!admin} onChange={(e) => setF({ ...f, controllerName: e.target.value })} />
            </Field>
            <Field label="Por quanto tempo guardar dados de clientes inativos (meses)" htmlFor="pv-ret">
              <Input id="pv-ret" inputMode="numeric" value={f.retentionMonths} disabled={!admin} onChange={(e) => setF({ ...f, retentionMonths: e.target.value })} />
            </Field>
            <Field label="Encarregado de dados (nome)" htmlFor="pv-dpo" hint="Pessoa que responde aos clientes sobre os dados deles. Pode ser alguém da própria loja.">
              <Input id="pv-dpo" value={f.dpoName} disabled={!admin} onChange={(e) => setF({ ...f, dpoName: e.target.value })} />
            </Field>
            <Field label="E-mail para assuntos de privacidade" htmlFor="pv-dpoe">
              <Input id="pv-dpoe" type="email" value={f.dpoEmail} disabled={!admin} onChange={(e) => setF({ ...f, dpoEmail: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 pt-4">
            <a href={`${PUB}/privacidade`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
              <ExternalLink className="size-4" /> Ver página pública de privacidade
            </a>
            {admin && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => run((d) => savePrivacy(d, { controllerName: f.controllerName, dpoName: f.dpoName, dpoEmail: f.dpoEmail, retentionMonths: Number(f.retentionMonths) }), "Dados salvos.")}>
                  Salvar
                </Button>
                <Button
                  onClick={() =>
                    run(
                      (d) => {
                        savePrivacy(d, { controllerName: f.controllerName, dpoName: f.dpoName, dpoEmail: f.dpoEmail, retentionMonths: Number(f.retentionMonths) });
                        publishPolicy(d);
                      },
                      "Política publicada.",
                    )
                  }
                >
                  {r.privacy.published ? "Publicar nova versão" : "Publicar política"}
                </Button>
              </div>
            )}
          </div>
          <SimNote>O texto da política é um modelo para revisão. Antes de usar com clientes reais, peça a um advogado ou contador que confira.</SimNote>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Pedidos dos titulares" subtitle="A LGPD dá ao cliente o direito de saber, corrigir e apagar os próprios dados. Prazo de resposta usado aqui: 15 dias." icon={<Users className="size-4" />} actions={openCount ? <Badge tone="warning">{openCount} em aberto</Badge> : null} />
        {r.privacyRequests.length === 0 ? (
          <CardBody>
            <EmptyState icon={<ShieldCheck className="size-5" />} title="Nenhum pedido recebido" description="Pedidos feitos na página pública de privacidade aparecem aqui e geram uma notificação." />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>Titular</Th>
                <Th>Pedido</Th>
                <Th>Prazo</Th>
                <Th>Situação</Th>
                <Th align="right">Ação</Th>
              </tr>
            </thead>
            <tbody>
              {r.privacyRequests.map((q) => (
                <Tr key={q.id}>
                  <Td className="font-mono text-xs">#{q.number}</Td>
                  <Td>
                    <span className="block font-medium">{q.name}</span>
                    <span className="block text-xs text-ink-3">
                      {q.email} · {q.customerId ? "cliente encontrado" : "sem cadastro"}
                    </span>
                  </Td>
                  <Td>{PRIVACY_TYPE_LABEL[q.type]}</Td>
                  <Td>{q.state === "ABERTO" && q.dueAt < todayIso ? <Badge tone="danger">Atrasado</Badge> : formatDate(q.dueAt)}</Td>
                  <Td>
                    <Badge tone={q.state === "ABERTO" ? "warning" : q.state === "CONCLUIDO" ? "success" : "neutral"}>{{ ABERTO: "Em aberto", CONCLUIDO: "Concluído", RECUSADO: "Recusado" }[q.state]}</Badge>
                  </Td>
                  <Td align="right">
                    <Button size="sm" variant={q.state === "ABERTO" && responder ? "subtle" : "ghost"} onClick={() => setOpen(q)}>
                      {q.state === "ABERTO" && responder ? "Responder" : "Ver"}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Registro de consentimentos" subtitle="Quem aceitou o quê, quando e por qual canal — prova exigida pela LGPD" icon={<Check className="size-4" />} />
        {r.consents.length === 0 ? (
          <CardBody>
            <p className="text-sm text-ink-3">Nenhum registro ainda. Eles aparecem quando um cliente usa o chat ou o link de descadastro.</p>
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>E-mail</Th>
                <Th>O quê</Th>
                <Th>Onde</Th>
                <Th>Política</Th>
              </tr>
            </thead>
            <tbody>
              {r.consents.slice(0, 50).map((c) => (
                <Tr key={c.id}>
                  <Td className="whitespace-nowrap text-ink-2">{formatDateTime(c.at)}</Td>
                  <Td>{c.email || "—"}</Td>
                  <Td>{CONSENT_LABEL[c.kind]}</Td>
                  <Td className="text-ink-2">{CONSENT_SOURCE_LABEL[c.source]}</Td>
                  <Td className="text-ink-2">v{c.policyVersion}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        size="lg"
        title={open ? `Pedido #${open.number} — ${PRIVACY_TYPE_LABEL[open.type]}` : ""}
        description={open ? `${open.name} · ${open.email} · recebido em ${formatDateTime(open.createdAt)}` : undefined}
        footer={
          open?.state === "ABERTO" && responder ? (
            <>
              <Button variant="secondary" onClick={() => resolve(false)}>
                Recusar
              </Button>
              <Button variant={open.type === "EXCLUSAO" ? "danger" : "primary"} onClick={() => resolve(true)}>
                {open.type === "EXCLUSAO" ? "Apagar dados e concluir" : "Concluir pedido"}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Fechar
            </Button>
          )
        }
      >
        {open && (
          <div className="space-y-4 text-sm">
            {open.detail && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Mensagem do titular</p>
                <p className="mt-1 whitespace-pre-wrap text-ink-2">{open.detail}</p>
              </div>
            )}
            {summary ? (
              <div className="rounded-xl border border-line-2 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Dados encontrados</p>
                <ul className="mt-1 space-y-0.5 text-ink-2">
                  <li>
                    {summary.cadastro.nome} · {summary.cadastro.email ?? "sem e-mail"} · marketing {summary.cadastro.marketing}
                  </li>
                  <li>
                    {summary.pedidos} pedido(s), {summary.conversas} conversa(s), {summary.emails} e-mail(s), {summary.consentimentos} registro(s) de consentimento
                  </li>
                </ul>
              </div>
            ) : (
              <Notice tone="info">Nenhum cliente com esse e-mail. Ao concluir, o titular é avisado de que não há dados dele.</Notice>
            )}
            {open.type === "EXCLUSAO" && open.state === "ABERTO" && (
              <Notice tone="danger" title="Não dá para desfazer">
                Nome, e-mail, telefone, observações e mensagens do cliente são apagados. As vendas continuam nos relatórios sem identificar a pessoa, porque a lei fiscal exige guardar esses registros.
              </Notice>
            )}
            {open.state === "ABERTO" && responder ? (
              <Field label="Resposta ao titular" htmlFor="pv-note" hint="Obrigatória ao recusar. Ao concluir, um texto padrão é usado se ficar em branco.">
                <Textarea id="pv-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            ) : (
              open.state !== "ABERTO" && (
                <p className="text-ink-2">
                  <strong>Resposta:</strong> {open.note} <span className="text-ink-3">— {open.resolvedBy}, {formatDateTime(open.resolvedAt)}</span>
                </p>
              )
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
