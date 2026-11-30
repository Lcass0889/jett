"use client";

import { useState } from "react";
import { Bot, Check, Copy, ExternalLink, FlaskConical, KeyRound, Link2, Lock, Mail, MessageCircle, RefreshCw, Send, ShieldCheck, Store, UserPlus, Users, X } from "lucide-react";
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, Field, Input, Modal, Notice, Select, SubTabs, Table, Td, Textarea, Th, Tr, cx, useToast, type Tone } from "@/components/ui";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useMock } from "@/mockup/store";
import { can } from "@/mockup/logic";
import { setUserRole } from "@/mockup/extra-atendimento";
import {
  CONSENT_LABEL,
  CONSENT_SOURCE_LABEL,
  PRIVACY_TYPE_LABEL,
  adminPasswordReset,
  cancelInvite,
  changeOwnPassword,
  customerDataSummary,
  inviteStatus,
  inviteUser,
  isUserActive,
  passwordProblems,
  publishPolicy,
  readReal,
  resendInvite,
  resolvePrivacyRequest,
  savePrivacy,
  setUserActive,
  type MPrivacyRequest,
  type MReal,
} from "@/mockup/extra-real";

import { StoreCard, StoreStatusPill } from "./store-tab";
import { STORE_PLATFORMS, readStore } from "@/mockup/extra-loja";
import { useQueryParam, useTopic } from "@/mockup/hooks";
import { B } from "@/mockup/base";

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

export function TeamTab() {
  const [topic, setTopic] = useTopic(["pessoas", "convites"] as const, "pessoas");
  const { state, run } = useMock();
  const r = readReal(state);
  const admin = can(state, "users:manage");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", role: "OPERADOR" as Role });
  const [linkModal, setLinkModal] = useState<{ title: string; text: string; href: string } | null>(null);
  const pendingInvites = r.invites.filter((i) => inviteStatus(i) === "PENDENTE").length;

  const submitInvite = () => {
    const inv = run((d) => inviteUser(d, form), "Convite criado.");
    if (!inv) return;
    setInviteOpen(false);
    setForm({ name: "", email: "", role: "OPERADOR" });
    setTopic("convites");
    setLinkModal({ title: "Convite enviado", text: `${inv.name} vai receber um e-mail em ${inv.email} com o link abaixo, válido por 72 horas. Na demonstração, nenhum e-mail sai: abra o link para ver o que a pessoa verá.`, href: `${PUB}/convite/${inv.id}` });
  };

  const inviteButton = admin && (
    <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviteOpen(true)}>
      Convidar pessoa
    </Button>
  );

  return (
    <div className="space-y-5">
      <SubTabs
        label="Tópicos da equipe"
        active={topic}
        onChange={(k) => setTopic(k as typeof topic)}
        items={[
          { key: "pessoas", label: "Pessoas", count: state.users.length },
          { key: "convites", label: "Convites", count: pendingInvites || undefined },
        ]}
      />
      {topic === "pessoas" && (
      <Card>
        <CardHeader
          title="Pessoas da equipe"
          subtitle="Cada pessoa entra com o próprio e-mail e senha. Ninguém vê ou define a senha de outra pessoa."
          icon={<Users className="size-4" />}
          actions={inviteButton}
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
      )}

      {topic === "convites" && (
      <Card>
        <CardHeader title="Convites" subtitle="Links individuais, válidos por 72 horas e usados uma única vez" icon={<Link2 className="size-4" />} actions={inviteButton} />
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
      )}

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

// ================================================================== Acesso

const MATRIX: [string, Role[]][] = [
  ["Configurar organização, usuários e regras da IA", ["ADMIN"]],
  ["Editar dados da empresa, parâmetros e base de conhecimento", ["ADMIN", "GESTOR"]],
  ["Aprovar descontos, devoluções, e-mails e campanhas", ["ADMIN", "GESTOR"]],
  ["Ver custos, compras, pagamentos e capital imobilizado", ["ADMIN", "GESTOR"]],
  ["Cadastrar produtos, compras, ajustes e transferências", ["ADMIN", "GESTOR"]],
  ["Cancelar venda confirmada", ["ADMIN", "GESTOR"]],
  ["Atender clientes, registrar vendas e recebimentos", ["ADMIN", "GESTOR", "OPERADOR"]],
  ["Criar rascunhos de e-mail, tarefas e solicitações", ["ADMIN", "GESTOR", "OPERADOR"]],
  ["Consultar estoque (sem custos) e clientes", ["ADMIN", "GESTOR", "OPERADOR"]],
];

export function AccessTab() {
  const { state, run } = useMock();
  const [topic, setTopic] = useTopic(["permissoes", "senha"] as const, "permissoes");
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const me = state.users.find((u) => u.id === state.currentUserId)!;
  const count = (ro: Role) => state.users.filter((u) => u.role === ro && isUserActive(state, u.id)).length;
  return (
    <div className="space-y-5">
      <SubTabs
        label="Tópicos de acesso"
        active={topic}
        onChange={(k) => setTopic(k as typeof topic)}
        items={[
          { key: "permissoes", label: "Permissões por função" },
          { key: "senha", label: "Sua senha" },
        ]}
      />
      {topic === "permissoes" && (
        <Card>
          <CardHeader title="Permissões por função" subtitle="O que cada função pode fazer. A função de cada pessoa é escolhida na aba Equipe." icon={<ShieldCheck className="size-4" />} />
          <Table>
            <thead>
              <tr>
                <Th>Capacidade</Th>
                {ROLES.map((ro) => (
                  <Th key={ro} align="center">
                    {ROLE_LABEL[ro]}
                    <span className="block text-[11px] font-normal normal-case tracking-normal text-ink-3">{count(ro) === 1 ? "1 pessoa" : `${count(ro)} pessoas`}</span>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MATRIX.map(([cap, roles]) => (
                <Tr key={cap}>
                  <Td>{cap}</Td>
                  {ROLES.map((ro) => (
                    <Td key={ro} align="center">
                      {roles.includes(ro) ? (
                        <span className="inline-flex items-center gap-1 text-ok">
                          <Check className="size-4" aria-hidden /> <span className="text-xs">Sim</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-ink-3">
                          <X className="size-4" aria-hidden /> <span className="text-xs">Não</span>
                        </span>
                      )}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {topic === "senha" && (
        <Card>
          <CardHeader title="Sua senha" subtitle={`${me.name} · ${me.email}`} icon={<KeyRound className="size-4" />} actions={<Button size="sm" variant="secondary" onClick={() => setPwOpen(true)}>Trocar senha</Button>} />
          <CardBody>
            <p className="text-sm text-ink-2">Ao trocar a senha, as outras sessões abertas com a sua conta são encerradas. Esqueceu a senha? Na tela de entrada há o link “Esqueci minha senha”.</p>
          </CardBody>
        </Card>
      )}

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
    </div>
  );
}

// ================================================================== Integrações

function StatusPill({ live, on, off }: { live: boolean; on: string; off: string }) {
  return <Badge tone={live ? "success" : "warning"}>{live ? on : off}</Badge>;
}

type IntegrationKey = "loja" | "chat" | "ia" | "email";

export function IntegrationsTab() {
  const { state } = useMock();
  const r = readReal(state);
  const store = readStore(state);
  const [sec, setSec] = useQueryParam("sec", "loja");
  const items: { key: IntegrationKey; label: string; desc: string; icon: React.ReactNode; status: React.ReactNode }[] = [
    { key: "loja", label: "Loja virtual", desc: store ? `${STORE_PLATFORMS[store.platform].name} · pedidos, estoque e clientes` : "Conecte a sua loja na internet", icon: <Store className="size-4" />, status: <StoreStatusPill link={store} /> },
    { key: "chat", label: "Chat do site", desc: "Clientes falam com a loja pelo navegador", icon: <MessageCircle className="size-4" />, status: <StatusPill live={r.chat.enabled} on="Aberto" off="Fechado" /> },
    { key: "ia", label: "IA no atendimento", desc: "Responde clientes com os dados liberados", icon: <Bot className="size-4" />, status: <StatusPill live on="Incluída no plano" off="" /> },
    { key: "email", label: "Envio de e-mail", desc: "Confirmações, convites e lembretes", icon: <Mail className="size-4" />, status: <StatusPill live on="Incluído no plano" off="" /> },
  ];
  const active = (items.find((x) => x.key === sec)?.key ?? "loja") as IntegrationKey;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="tablist" aria-label="Integrações">
        {items.map((x) => {
          const on = x.key === active;
          return (
            <button
              key={x.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSec(x.key)}
              className={cx(
                "flex min-w-0 flex-col gap-2 rounded-xl border bg-surface px-4 py-3 text-left transition-colors",
                on ? "border-brand ring-1 ring-brand" : "border-line hover:border-brand/50",
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className={cx("flex items-center gap-2 whitespace-nowrap text-sm font-semibold", on ? "text-brand-700" : "text-ink")}>
                  {x.icon} {x.label}
                </span>
              </span>
              <span className="truncate text-xs text-ink-3">{x.desc}</span>
              <span>{x.status}</span>
            </button>
          );
        })}
      </div>
      {active === "loja" && <StoreCard />}
      {active === "chat" && <ChatCard r={r} />}
      {active === "ia" && <AiCard r={r} />}
      {active === "email" && <MailCard r={r} />}
    </div>
  );
}

function IncludedNote() {
  return <p className="text-sm text-ink-2">Já vem no plano. A equipe do Jett deixa tudo ligado e cuida da parte técnica; não há nada para instalar ou pagar à parte.</p>;
}

/** IA: a loja só acompanha. Regras e base de conhecimento ficam nas abas próprias. */
function AiCard({ r }: { r: MReal }) {
  return (
    <Card>
      <CardHeader title="IA no atendimento" subtitle="Responde clientes no chat do site e prepara respostas para a sua equipe" icon={<Bot className="size-4" />} actions={<StatusPill live on="Incluída no plano" off="" />} />
      <CardBody className="space-y-4">
        <IncludedNote />
        <ul className="grid gap-2 text-sm text-ink-2 sm:grid-cols-2">
          {[
            "Responde só com os dados que o sistema libera",
            "Nunca dá desconto, confirma troca ou revela custos",
            "Quando não pode resolver, passa a conversa para a equipe",
            r.ai.customerChatEnabled ? "Atendendo clientes no chat do site" : "No chat do site, só a equipe responde por enquanto",
          ].map((t) => (
            <li key={t} className="flex items-start gap-2 rounded-lg border border-line-2 px-3 py-2">
              <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> {t}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <ButtonLink size="sm" variant="secondary" href={`${B}/configuracoes?tab=regras`}>
            Regras da IA
          </ButtonLink>
          <ButtonLink size="sm" variant="secondary" href={`${B}/configuracoes?tab=conhecimento`}>
            Base de conhecimento
          </ButtonLink>
        </div>
      </CardBody>
    </Card>
  );
}

function MailCard({ r }: { r: MReal }) {
  return (
    <Card>
      <CardHeader title="Envio de e-mail" subtitle="Confirmações de pedido, convites da equipe, redefinição de senha e lembretes de carrinho" icon={<Mail className="size-4" />} actions={<StatusPill live on="Incluído no plano" off="" />} />
      <CardBody className="space-y-4">
        <IncludedNote />
        <dl className="divide-y divide-line-2 rounded-xl border border-line-2">
          {[
            ["Remetente", `${r.mail.fromName} <${r.mail.fromEmail}>`],
            ["Respostas vão para", r.mail.replyTo || r.mail.fromEmail],
            ["Enviados hoje", `${r.mail.sentToday} de ${r.mail.dailyLimit}`],
          ].map(([k, v]) => (
            <div key={k} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[180px_1fr]">
              <dt className="text-ink-3">{k}</dt>
              <dd className="min-w-0 break-words text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink-3">Para mudar o remetente, fale com a equipe do Jett.</p>
      </CardBody>
    </Card>
  );
}

/** Chat do site: a loja vê o link e o código para o site; ligar, desligar e a mensagem ficam com a equipe do Jett. */
function ChatCard({ r }: { r: MReal }) {
  const publicPath = `${PUB}/chat/${r.chat.slug}`;
  const embed = `<script src="https://SEU-DOMINIO/chat.js" data-loja="${r.chat.slug}" async></script>`;
  return (
    <Card>
      <CardHeader title="Chat do site" subtitle="Clientes conversam com a loja pelo navegador, sem instalar nada" icon={<MessageCircle className="size-4" />} actions={<StatusPill live={r.chat.enabled} on="Aberto" off="Fechado" />} />
      <CardBody className="space-y-5">
        {r.chat.enabled ? (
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
        ) : (
          <p className="text-sm text-ink-2">O chat do site está fechado. Para abrir ou mudar a mensagem de boas-vindas, fale com a equipe do Jett.</p>
        )}
        <SimNote>
          Na demonstração, converse como cliente e depois responda pelo Atendimento: a conversa aparece dos dois lados. Para ver o lado da equipe do Jett (ligar o chat, mensagem de boas-vindas), abra o{" "}
          <a href={`${PUB}/admin/lojas/loja-movimento-demo`} className="underline">
            painel de administração
          </a>
          .
        </SimNote>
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
  const [topic, setTopic] = useTopic(["politica", "pedidos", "consentimentos"] as const, "politica");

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
      <SubTabs
        label="Tópicos de privacidade"
        active={topic}
        onChange={(k) => setTopic(k as typeof topic)}
        items={[
          { key: "politica", label: "Política de privacidade" },
          { key: "pedidos", label: "Pedidos dos titulares", count: openCount || undefined },
          { key: "consentimentos", label: "Consentimentos", count: r.consents.length || undefined },
        ]}
      />
      {topic === "politica" && (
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
      )}

      {topic === "pedidos" && (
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
      )}

      {topic === "consentimentos" && (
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
      )}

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
