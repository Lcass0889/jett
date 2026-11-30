import { B } from "./base";
/**
 * Mockup do "uso real": contas de verdade (convites, senhas, acesso), integrações de IA e e-mail,
 * chat público do cliente com consentimento (LGPD), descadastro e pedidos de privacidade.
 *
 * Tudo continua simulado e guardado só neste navegador: nenhuma chave, e-mail ou chamada externa real.
 * O estado novo fica em `state.real`, criado sob demanda (não exige limpar os dados do mockup).
 */
import type { MCustomer, MConversation, MRole, MockState } from "./types";
import { MockError, assertCan, audit, me, notify, nowIso, today, uid } from "./logic";
import { customerMessage } from "./extra-atendimento";
import { addDays } from "@/lib/dates";

const fail = (msg: string): never => {
  throw new MockError(msg);
};

// ------------------------------------------------------------------ tipos

export type MInvite = { id: string; name: string; email: string; role: MRole; state: "PENDENTE" | "ACEITO" | "CANCELADO"; invitedBy: string; createdAt: string; expiresAt: string; acceptedAt: string | null };
export type MResetLink = { id: string; userId: string; createdAt: string; expiresAt: string; used: boolean; requestedBy: "ADMIN" | "PROPRIO" };
export type PrivacyType = "ACESSO" | "CORRECAO" | "EXCLUSAO" | "REVOGAR_MARKETING";
export type MPrivacyRequest = {
  id: string;
  number: number;
  name: string;
  email: string;
  customerId: string | null;
  type: PrivacyType;
  detail: string;
  state: "ABERTO" | "CONCLUIDO" | "RECUSADO";
  createdAt: string;
  dueAt: string; // data-chave
  resolvedAt: string | null;
  resolvedBy: string | null;
  note: string;
};
export type MConsent = { id: string; customerId: string | null; email: string; kind: "POLITICA_ACEITA" | "MARKETING_SIM" | "MARKETING_NAO" | "DESCADASTRO"; source: "CHAT_SITE" | "LINK_EMAIL" | "EQUIPE" | "PORTAL_PRIVACIDADE"; policyVersion: string; at: string };
export type MChatSession = { id: string; conversationId: string; customerId: string | null; name: string; email: string; phone?: string; existingCustomer: boolean; autoRegistered?: boolean; verifyCode: string | null; verifyCustomerId?: string | null; verified: boolean; createdAt: string };
export type MTest = { at: string; ok: boolean; detail: string };
export type MDns = { type: "TXT" | "CNAME"; name: string; value: string; purpose: string; status: "PENDENTE" | "VERIFICADO" };

export type MReal = {
  invites: MInvite[];
  resets: MResetLink[];
  disabledUserIds: string[];
  privacyRequests: MPrivacyRequest[];
  consents: MConsent[];
  chatSessions: MChatSession[];
  ai: { provider: "DEMO" | "ANTHROPIC" | "OPENAI"; model: string; keyStatus: "AUSENTE" | "CONFIGURADA"; monthlyLimitCents: number; usedCents: number; customerChatEnabled: boolean; lastTest: MTest | null };
  mail: { provider: "SIMULACAO" | "RESEND" | "SMTP"; fromName: string; fromEmail: string; replyTo: string; domain: string; dns: MDns[]; keyStatus: "AUSENTE" | "CONFIGURADA"; dailyLimit: number; sentToday: number; lastTest: MTest | null };
  chat: { enabled: boolean; slug: string; greeting: string; autoRegister?: boolean };
  privacy: { controllerName: string; dpoName: string; dpoEmail: string; retentionMonths: number; policyVersion: string; policyUpdatedAt: string; published: boolean };
};

export const PRIVACY_TYPE_LABEL: Record<PrivacyType, string> = {
  ACESSO: "Saber quais dados temos",
  CORRECAO: "Corrigir dados",
  EXCLUSAO: "Apagar meus dados",
  REVOGAR_MARKETING: "Parar de receber marketing",
};
export const CONSENT_LABEL: Record<MConsent["kind"], string> = {
  POLITICA_ACEITA: "Aceitou a política de privacidade",
  MARKETING_SIM: "Autorizou e-mails de marketing",
  MARKETING_NAO: "Recusou e-mails de marketing",
  DESCADASTRO: "Descadastrou-se do marketing",
};
export const CONSENT_SOURCE_LABEL: Record<MConsent["source"], string> = {
  CHAT_SITE: "Chat do site",
  LINK_EMAIL: "Link no e-mail",
  EQUIPE: "Registrado pela equipe",
  PORTAL_PRIVACIDADE: "Página de privacidade",
};
export const AI_MODELS: Record<MReal["ai"]["provider"], { value: string; label: string }[]> = {
  DEMO: [{ value: "demo", label: "Modo demonstração (sem modelo externo)" }],
  ANTHROPIC: [
    { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — equilíbrio entre qualidade e custo" },
    { value: "claude-haiku-5-5", label: "Claude Haiku 5.5 — mais rápido e barato" },
    { value: "claude-opus-5-5", label: "Claude Opus 5.5 — máxima qualidade" },
  ],
  OPENAI: [{ value: "modelo-compativel", label: "Modelo compatível (informado no servidor)" }],
};

// ------------------------------------------------------------------ estado

function defaultReal(s: MockState): MReal {
  const domain = "lojamovimento.example";
  return {
    invites: [],
    resets: [],
    disabledUserIds: [],
    privacyRequests: [],
    consents: [],
    chatSessions: [],
    ai: { provider: "DEMO", model: "demo", keyStatus: "AUSENTE", monthlyLimitCents: 15000, usedCents: 0, customerChatEnabled: true, lastTest: null },
    mail: {
      provider: "SIMULACAO",
      fromName: s.settings.company.displayName,
      fromEmail: `contato@${domain}`,
      replyTo: s.settings.company.email,
      domain,
      dns: [
        { type: "TXT", name: domain, value: "v=spf1 include:_spf.provedor-email.example ~all", purpose: "SPF — autoriza o provedor a enviar pelo seu domínio", status: "PENDENTE" },
        { type: "CNAME", name: `jett._domainkey.${domain}`, value: "dkim.provedor-email.example", purpose: "DKIM — assinatura que evita cair no spam", status: "PENDENTE" },
        { type: "TXT", name: `_dmarc.${domain}`, value: "v=DMARC1; p=none; rua=mailto:dmarc@" + domain, purpose: "DMARC — política contra falsificação", status: "PENDENTE" },
      ],
      keyStatus: "AUSENTE",
      dailyLimit: 300,
      sentToday: 0,
      lastTest: null,
    },
    chat: { enabled: true, slug: "loja-movimento", greeting: "Olá! Sou a assistente virtual da Loja Movimento. Posso ajudar com preços, disponibilidade, prazos, trocas e pedidos." },
    // Na demonstração a política já vem publicada e o chat aberto, para o cliente conversar de primeira.
    privacy: { controllerName: s.settings.company.displayName, dpoName: "Ana Souza", dpoEmail: "privacidade@lojamovimento.example", retentionMonths: 24, policyVersion: "1.0", policyUpdatedAt: today(s), published: true },
  };
}

/** Leitura sem mutação (para renderizar). */
export function readReal(s: MockState): MReal {
  return s.real ?? defaultReal(s);
}
/** Para mutações: cria o bloco na primeira vez. */
function real(s: MockState): MReal {
  if (!s.real) s.real = defaultReal(s);
  return s.real;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const norm = (e: string) => e.trim().toLowerCase();
const plusHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

export function isUserActive(s: MockState, userId: string) {
  return !readReal(s).disabledUserIds.includes(userId);
}

// ------------------------------------------------------------------ senha

const COMMON = ["12345678", "123456789", "1234567890", "senha123", "password", "qwerty123", "xiters123", "jett1234"];
export function passwordProblems(pw: string, email?: string): string[] {
  const out: string[] = [];
  if (pw.length < 10) out.push("pelo menos 10 caracteres");
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) out.push("letras e números");
  if (COMMON.some((c) => pw.toLowerCase().includes(c))) out.push("não usar senhas comuns");
  if (email && pw.toLowerCase().includes(email.split("@")[0].toLowerCase())) out.push("não conter o seu e-mail");
  return out;
}
function checkPassword(pw: string, confirm: string, email?: string) {
  const p = passwordProblems(pw, email);
  if (p.length) fail(`A senha precisa de: ${p.join(", ")}.`);
  if (pw !== confirm) fail("As senhas não conferem.");
}

// ------------------------------------------------------------------ equipe

export function inviteUser(s: MockState, i: { name: string; email: string; role: MRole }) {
  assertCan(s, "users:manage", "Somente administradores convidam pessoas.");
  const r = real(s);
  const email = norm(i.email);
  if (i.name.trim().length < 2) fail("Informe o nome da pessoa.");
  if (!EMAIL_RE.test(email)) fail("E-mail inválido.");
  if (s.users.some((u) => norm(u.email) === email)) fail("Essa pessoa já faz parte da equipe.");
  if (r.invites.some((v) => v.state === "PENDENTE" && v.email === email)) fail("Já existe um convite pendente para esse e-mail.");
  const inv: MInvite = { id: uid("inv"), name: i.name.trim(), email, role: i.role, state: "PENDENTE", invitedBy: me(s).name, createdAt: nowIso(), expiresAt: plusHours(72), acceptedAt: null };
  r.invites.unshift(inv);
  audit(s, "equipe.convidar", `Convite para ${inv.email}`, `Função ${i.role}; e-mail de convite simulado, válido por 72 h`);
  return inv;
}

export function resendInvite(s: MockState, id: string) {
  assertCan(s, "users:manage");
  const inv = real(s).invites.find((v) => v.id === id) ?? fail("Convite não encontrado.");
  if (inv.state !== "PENDENTE") fail("Só convites pendentes podem ser reenviados.");
  inv.expiresAt = plusHours(72);
  audit(s, "equipe.convite_reenviar", `Convite para ${inv.email}`, "Novo e-mail simulado; prazo renovado por 72 h");
}

export function cancelInvite(s: MockState, id: string) {
  assertCan(s, "users:manage");
  const inv = real(s).invites.find((v) => v.id === id) ?? fail("Convite não encontrado.");
  if (inv.state !== "PENDENTE") fail("Convite já foi usado ou cancelado.");
  inv.state = "CANCELADO";
  audit(s, "equipe.convite_cancelar", `Convite para ${inv.email}`, "O link deixou de funcionar");
}

export function inviteStatus(inv: MInvite): "PENDENTE" | "ACEITO" | "CANCELADO" | "EXPIRADO" {
  if (inv.state === "PENDENTE" && inv.expiresAt < nowIso()) return "EXPIRADO";
  return inv.state;
}

export function acceptInvite(s: MockState, id: string, i: { name: string; password: string; confirm: string; acceptTerms: boolean }) {
  const r = real(s);
  const inv = r.invites.find((v) => v.id === id) ?? fail("Convite inválido.");
  const st = inviteStatus(inv);
  if (st === "ACEITO") fail("Este convite já foi usado. Entre com seu e-mail e senha.");
  if (st === "CANCELADO") fail("Este convite foi cancelado pelo administrador.");
  if (st === "EXPIRADO") fail("Este convite expirou. Peça um novo ao administrador.");
  if (i.name.trim().length < 2) fail("Informe seu nome.");
  checkPassword(i.password, i.confirm, inv.email);
  if (!i.acceptTerms) fail("É preciso aceitar os termos de uso e a política de privacidade.");
  const user = { id: uid("u"), name: i.name.trim(), email: inv.email, role: inv.role };
  s.users.push(user);
  inv.state = "ACEITO";
  inv.acceptedAt = nowIso();
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "SYSTEM", actor: "Sistema", action: "equipe.convite_aceito", entity: `Usuário ${user.name}`, detail: `Conta criada pelo convite (${inv.role}); senha guardada só como hash` });
  notify(s, "EQUIPE", `${user.name} entrou na equipe`, `Convite aceito como ${inv.role.toLowerCase()}.`, `${B}/configuracoes?tab=equipe`);
  return user;
}

export function setUserActive(s: MockState, userId: string, active: boolean) {
  assertCan(s, "users:manage", "Somente administradores bloqueiam acessos.");
  if (userId === s.currentUserId) fail("Você não pode bloquear o próprio acesso.");
  const u = s.users.find((x) => x.id === userId) ?? fail("Usuário não encontrado.");
  const r = real(s);
  const admins = s.users.filter((x) => x.role === "ADMIN" && !r.disabledUserIds.includes(x.id));
  if (!active && u.role === "ADMIN" && admins.length <= 1) fail("A empresa precisa de pelo menos um administrador ativo.");
  r.disabledUserIds = r.disabledUserIds.filter((x) => x !== userId);
  if (!active) r.disabledUserIds.push(userId);
  audit(s, active ? "equipe.reativar" : "equipe.bloquear", `Usuário ${u.name}`, active ? "Acesso reativado" : "Acesso bloqueado; sessões abertas encerradas");
}

export function adminPasswordReset(s: MockState, userId: string) {
  assertCan(s, "users:manage");
  const u = s.users.find((x) => x.id === userId) ?? fail("Usuário não encontrado.");
  const link: MResetLink = { id: uid("rst"), userId, createdAt: nowIso(), expiresAt: plusHours(1), used: false, requestedBy: "ADMIN" };
  real(s).resets.unshift(link);
  audit(s, "equipe.redefinir_senha", `Usuário ${u.name}`, "Link de redefinição enviado por e-mail (simulado), válido por 1 h");
  return link;
}

/** "Esqueci minha senha": resposta sempre igual, exista ou não a conta (não revela quem tem cadastro). */
export function forgotPassword(s: MockState, email: string) {
  const e = norm(email);
  if (!EMAIL_RE.test(e)) fail("E-mail inválido.");
  const u = s.users.find((x) => norm(x.email) === e && isUserActive(s, x.id));
  if (!u) return null;
  const link: MResetLink = { id: uid("rst"), userId: u.id, createdAt: nowIso(), expiresAt: plusHours(1), used: false, requestedBy: "PROPRIO" };
  real(s).resets.unshift(link);
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "SYSTEM", actor: "Sistema", action: "auth.esqueci_senha", entity: `Usuário ${u.name}`, detail: "Link de redefinição enviado (simulado), válido por 1 h" });
  return link;
}

export function completeReset(s: MockState, id: string, password: string, confirm: string) {
  const link = readReal(s).resets.find((x) => x.id === id);
  if (!link || link.used || link.expiresAt < nowIso()) fail("Link inválido ou expirado. Peça um novo.");
  const r = real(s).resets.find((x) => x.id === id)!;
  const u = s.users.find((x) => x.id === r.userId) ?? fail("Conta não encontrada.");
  checkPassword(password, confirm, u.email);
  r.used = true;
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "SYSTEM", actor: "Sistema", action: "auth.senha_redefinida", entity: `Usuário ${u.name}`, detail: "Senha trocada; outras sessões encerradas" });
  return u;
}

export function changeOwnPassword(s: MockState, current: string, next: string, confirm: string) {
  if (!current) fail("Informe a senha atual.");
  if (current === next) fail("A nova senha precisa ser diferente da atual.");
  checkPassword(next, confirm, me(s).email);
  audit(s, "auth.trocar_senha", `Usuário ${me(s).name}`, "Senha alterada; outras sessões encerradas");
  return true;
}

// ------------------------------------------------------------------ integrações

export function saveAi(s: MockState, patch: Partial<Pick<MReal["ai"], "provider" | "model" | "monthlyLimitCents" | "customerChatEnabled">>) {
  assertCan(s, "rules:write", "Somente administradores alteram a IA.");
  const a = real(s).ai;
  if (patch.monthlyLimitCents !== undefined && (!Number.isFinite(patch.monthlyLimitCents) || patch.monthlyLimitCents < 0)) fail("Limite mensal inválido.");
  const providerChanged = patch.provider && patch.provider !== a.provider;
  Object.assign(a, patch);
  if (providerChanged) {
    a.model = AI_MODELS[a.provider][0].value;
    a.lastTest = null;
  }
  audit(s, "integracao.ia", "Integração de IA", `Provedor ${a.provider}, modelo ${a.model}, limite ${(a.monthlyLimitCents / 100).toFixed(2)}`);
}

/** Só existe no mockup: no sistema real a chave fica em variável de ambiente do servidor. */
export function simulateAiKey(s: MockState, present: boolean) {
  assertCan(s, "rules:write");
  const a = real(s).ai;
  a.keyStatus = present ? "CONFIGURADA" : "AUSENTE";
  a.lastTest = null;
}

export function testAi(s: MockState): MTest {
  assertCan(s, "rules:write");
  const a = real(s).ai;
  let t: MTest;
  if (a.provider === "DEMO") t = { at: nowIso(), ok: true, detail: "Modo demonstração: respostas fixas, nenhuma chamada externa." };
  else if (a.keyStatus === "AUSENTE") t = { at: nowIso(), ok: false, detail: "Chave não encontrada no servidor (variável AI_API_KEY). A IA continua no modo demonstração." };
  else t = { at: nowIso(), ok: true, detail: `Conexão simulada OK: ${a.model} respondeu em 1,4 s.` };
  a.lastTest = t;
  audit(s, "integracao.ia_teste", "Integração de IA", t.detail);
  return t;
}

export function aiIsLive(r: MReal) {
  return r.ai.provider !== "DEMO" && r.ai.keyStatus === "CONFIGURADA" && !!r.ai.lastTest?.ok;
}

export function saveMail(s: MockState, patch: Partial<Pick<MReal["mail"], "provider" | "fromName" | "fromEmail" | "replyTo" | "dailyLimit">>) {
  assertCan(s, "rules:write", "Somente administradores alteram o envio de e-mail.");
  const m = real(s).mail;
  if (patch.fromEmail !== undefined) {
    const e = norm(patch.fromEmail);
    if (!EMAIL_RE.test(e)) fail("E-mail do remetente inválido.");
    if (!e.endsWith(`@${m.domain}`)) fail(`O remetente precisa ser do domínio ${m.domain}.`);
    patch.fromEmail = e;
  }
  if (patch.replyTo !== undefined && patch.replyTo && !EMAIL_RE.test(patch.replyTo)) fail("E-mail de resposta inválido.");
  if (patch.dailyLimit !== undefined && (!Number.isInteger(patch.dailyLimit) || patch.dailyLimit < 1)) fail("Limite diário inválido.");
  if (patch.provider && patch.provider !== m.provider) m.lastTest = null;
  Object.assign(m, patch);
  audit(s, "integracao.email", "Envio de e-mail", `Provedor ${m.provider}, remetente ${m.fromEmail}`);
}

export function simulateMailKey(s: MockState, present: boolean) {
  assertCan(s, "rules:write");
  const m = real(s).mail;
  m.keyStatus = present ? "CONFIGURADA" : "AUSENTE";
  m.lastTest = null;
}

export function checkDns(s: MockState) {
  assertCan(s, "rules:write");
  const m = real(s).mail;
  if (m.provider === "SIMULACAO") fail("Escolha um provedor de envio antes de verificar o domínio.");
  m.dns.forEach((d) => (d.status = "VERIFICADO"));
  audit(s, "integracao.email_dns", "Envio de e-mail", `Domínio ${m.domain} verificado (simulado)`);
}

export function testMail(s: MockState): MTest {
  assertCan(s, "rules:write");
  const m = real(s).mail;
  let t: MTest;
  if (m.provider === "SIMULACAO") t = { at: nowIso(), ok: true, detail: "Modo simulação: nada sai do sistema." };
  else if (m.keyStatus === "AUSENTE") t = { at: nowIso(), ok: false, detail: "Chave do provedor não encontrada no servidor (variável MAIL_API_KEY)." };
  else if (m.dns.some((d) => d.status !== "VERIFICADO")) t = { at: nowIso(), ok: false, detail: "Domínio ainda não verificado: confira os registros de DNS." };
  else t = { at: nowIso(), ok: true, detail: `E-mail de teste enviado (simulado) para ${me(s).email}.` };
  m.lastTest = t;
  audit(s, "integracao.email_teste", "Envio de e-mail", t.detail);
  return t;
}

export function mailIsLive(r: MReal) {
  return r.mail.provider !== "SIMULACAO" && r.mail.keyStatus === "CONFIGURADA" && r.mail.dns.every((d) => d.status === "VERIFICADO") && !!r.mail.lastTest?.ok;
}

/** Painel de administração do Jett: liga/ajusta o chat do site da loja (a loja não mexe nisso). */
export function adminSaveChat(s: MockState, patch: { enabled?: boolean; greeting?: string; autoRegister?: boolean }) {
  const c = real(s).chat;
  Object.assign(c, patch);
  audit(s, "integracao.chat", "Chat do site", `${c.enabled ? "Ligado" : "Desligado"} pela equipe do Jett`, "SYSTEM");
}

export function saveChat(s: MockState, patch: Partial<MReal["chat"]>) {
  assertCan(s, "settings:write", "Gestores e administradores configuram o chat.");
  const c = real(s).chat;
  if (patch.slug !== undefined) {
    const slug = patch.slug.trim().toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 3) fail("O endereço do chat aceita só letras minúsculas, números e hífen.");
    patch.slug = slug;
  }
  if (patch.greeting !== undefined && patch.greeting.trim().length < 5) fail("Escreva uma saudação.");
  if (patch.enabled && !real(s).privacy.published) fail("Publique a política de privacidade antes de abrir o chat para clientes.");
  Object.assign(c, patch);
  audit(s, "integracao.chat", "Chat do site", `${c.enabled ? "Ativo" : "Desativado"} em /chat/${c.slug}`);
}

// ------------------------------------------------------------------ privacidade

export function savePrivacy(s: MockState, patch: Partial<Pick<MReal["privacy"], "controllerName" | "dpoName" | "dpoEmail" | "retentionMonths">>) {
  assertCan(s, "users:manage", "Somente administradores alteram a política de privacidade.");
  const p = real(s).privacy;
  if (patch.dpoEmail !== undefined && patch.dpoEmail && !EMAIL_RE.test(patch.dpoEmail)) fail("E-mail do encarregado inválido.");
  if (patch.retentionMonths !== undefined && (!Number.isInteger(patch.retentionMonths) || patch.retentionMonths < 6 || patch.retentionMonths > 120)) fail("Guarda de dados: entre 6 e 120 meses.");
  Object.assign(p, patch);
  audit(s, "privacidade.configurar", "Política de privacidade", "Dados do controlador/encarregado atualizados");
}

export function publishPolicy(s: MockState) {
  assertCan(s, "users:manage");
  const p = real(s).privacy;
  if (!p.controllerName.trim() || !p.dpoName.trim() || !p.dpoEmail.trim()) fail("Preencha o nome da empresa, do encarregado e o e-mail de contato antes de publicar.");
  const [maj, min] = p.policyVersion.split(".").map(Number);
  if (p.published) p.policyVersion = `${maj}.${min + 1}`;
  p.published = true;
  p.policyUpdatedAt = today(s);
  audit(s, "privacidade.publicar", "Política de privacidade", `Versão ${p.policyVersion} publicada`);
}

function consent(s: MockState, c: Omit<MConsent, "id" | "at" | "policyVersion">) {
  const r = real(s);
  r.consents.unshift({ ...c, id: uid("cns"), at: nowIso(), policyVersion: r.privacy.policyVersion });
}

export function submitPrivacyRequest(s: MockState, i: { name: string; email: string; type: PrivacyType; detail: string }) {
  const email = norm(i.email);
  if (i.name.trim().length < 2) fail("Informe seu nome.");
  if (!EMAIL_RE.test(email)) fail("E-mail inválido.");
  if (i.type === "CORRECAO" && i.detail.trim().length < 5) fail("Diga qual dado precisa ser corrigido.");
  s.counters.privacidade = (s.counters.privacidade ?? 0) + 1;
  const cust = s.customers.find((c) => c.email && norm(c.email) === email) ?? null;
  const req: MPrivacyRequest = {
    id: uid("prv"),
    number: s.counters.privacidade,
    name: i.name.trim(),
    email,
    customerId: cust?.id ?? null,
    type: i.type,
    detail: i.detail.trim().slice(0, 1000),
    state: "ABERTO",
    createdAt: nowIso(),
    dueAt: addDays(today(s), 15),
    resolvedAt: null,
    resolvedBy: null,
    note: "",
  };
  real(s).privacyRequests.unshift(req);
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "CUSTOMER", actor: "Titular dos dados", action: "privacidade.pedido", entity: `Pedido de privacidade #${req.number}`, detail: `${PRIVACY_TYPE_LABEL[req.type]} — prazo ${req.dueAt}` });
  notify(s, "PRIVACIDADE", `Pedido de privacidade #${req.number}`, `${PRIVACY_TYPE_LABEL[req.type]} — responder até 15 dias.`, `${B}/configuracoes?tab=privacidade&topico=pedidos`);
  return req;
}

/** Remove dados pessoais mantendo os registros que a lei obriga a guardar (vendas e notas fiscais). */
function anonymizeCustomer(s: MockState, c: MCustomer) {
  c.name = `Cliente anonimizado (${c.id.slice(-4)})`;
  c.email = null;
  c.phone = null;
  c.companyName = undefined;
  c.notes = undefined;
  c.manualTags = [];
  c.marketingAllowed = false;
  for (const cv of s.conversations.filter((x) => x.customerId === c.id))
    cv.messages.forEach((m) => {
      if (m.author === "CUSTOMER") m.content = "[mensagem removida a pedido do titular]";
    });
  for (const e of s.emails.filter((x) => x.customerId === c.id)) e.toEmail = null;
}

export function resolvePrivacyRequest(s: MockState, id: string, approve: boolean, note: string) {
  assertCan(s, "settings:write", "Gestores e administradores respondem pedidos de privacidade.");
  const r = real(s);
  const req = r.privacyRequests.find((x) => x.id === id) ?? fail("Pedido não encontrado.");
  if (req.state !== "ABERTO") fail("Pedido já respondido.");
  if (!approve && note.trim().length < 5) fail("Explique ao titular por que o pedido foi recusado.");
  const cust = req.customerId ? s.customers.find((c) => c.id === req.customerId) : undefined;
  let detail = note.trim();
  if (approve) {
    if (req.type === "REVOGAR_MARKETING" && cust) {
      cust.marketingAllowed = false;
      consent(s, { customerId: cust.id, email: req.email, kind: "MARKETING_NAO", source: "PORTAL_PRIVACIDADE" });
      detail ||= "Marketing desativado para este cliente.";
    } else if (req.type === "EXCLUSAO" && cust) {
      anonymizeCustomer(s, cust);
      detail ||= "Dados pessoais apagados. Vendas e documentos fiscais foram mantidos sem identificação, como exige a lei.";
    } else if (req.type === "ACESSO") {
      detail ||= "Relatório com os dados do titular enviado por e-mail (simulado).";
    } else if (!cust) {
      detail ||= "Nenhum cadastro encontrado com esse e-mail; titular informado.";
    } else {
      detail ||= "Dados corrigidos conforme solicitado.";
    }
  }
  req.state = approve ? "CONCLUIDO" : "RECUSADO";
  req.resolvedAt = nowIso();
  req.resolvedBy = me(s).name;
  req.note = detail;
  audit(s, approve ? "privacidade.concluir" : "privacidade.recusar", `Pedido de privacidade #${req.number}`, `${PRIVACY_TYPE_LABEL[req.type]}: ${detail}`);
  return true;
}

export function customerDataSummary(s: MockState, customerId: string | null) {
  if (!customerId) return null;
  const c = s.customers.find((x) => x.id === customerId);
  if (!c) return null;
  return {
    cadastro: { nome: c.name, email: c.email, telefone: c.phone, tipo: c.type, marketing: c.marketingAllowed ? "autorizado" : "não autorizado", clienteDesde: c.createdAt },
    pedidos: s.orders.filter((o) => o.customerId === c.id).length,
    conversas: s.conversations.filter((x) => x.customerId === c.id).length,
    emails: s.emails.filter((x) => x.customerId === c.id).length,
    consentimentos: readReal(s).consents.filter((x) => x.customerId === c.id).length,
  };
}

// ------------------------------------------------------------------ descadastro

export function unsubscribe(s: MockState, customerId: string) {
  const c = s.customers.find((x) => x.id === customerId) ?? fail("Link inválido.");
  if (!c.marketingAllowed) return { already: true, name: c.name };
  c.marketingAllowed = false;
  consent(s, { customerId: c.id, email: c.email ?? "", kind: "DESCADASTRO", source: "LINK_EMAIL" });
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "CUSTOMER", actor: "Cliente", action: "cliente.descadastro", entity: `Cliente ${c.name}`, detail: "Descadastrou-se pelo link do e-mail; campanhas futuras serão bloqueadas" });
  return { already: false, name: c.name };
}

// ------------------------------------------------------------------ chat público

const digits = (x: string) => x.replace(/\D/g, "");
const AUTO_REGISTERED = "Contato cadastrado automaticamente";
const NEUTRAL_CODE = "Se este e-mail estiver no cadastro da loja, enviamos um código de 6 dígitos. Ele vale por 10 minutos.";

/** Cliente já cadastrado com este e-mail ou com os mesmos 8 últimos dígitos de telefone. */
export function matchingCustomer(s: MockState, email: string | null, phone: string | null) {
  const e = email ? norm(email) : "";
  const tail = phone ? digits(phone).slice(-8) : "";
  return (e && s.customers.find((c) => c.email && norm(c.email) === e)) || (tail.length === 8 && s.customers.find((c) => c.phone && digits(c.phone).endsWith(tail))) || null;
}

/**
 * Início do chat do site, como no sistema real. Cadastro automático (ligado pela equipe do Jett no painel de
 * administração): quem informa e-mail ou telefone e ainda não está no cadastro vira cliente novo, vinculado à
 * conversa, mas com a identidade NÃO verificada (a IA segue sem mostrar pedidos). Se o e-mail ou o telefone já
 * pertence a um cliente, nada é criado nem vinculado: a equipe confirma a identidade antes.
 */
export function startChat(s: MockState, i: { name: string; email: string; phone: string; acceptPolicy: boolean; marketing: boolean; firstMessage: string }) {
  const r = real(s);
  if (!r.chat.enabled) fail("O chat está fechado no momento.");
  const name = i.name.trim();
  const email = norm(i.email);
  const phone = i.phone.trim();
  if (name.length < 2) fail("Informe seu nome.");
  if (email && !EMAIL_RE.test(email)) fail("Informe um e-mail válido.");
  if (phone && !/^[\d\s()+-]+$/.test(phone)) fail("Telefone inválido.");
  if (phone && digits(phone).length < 8) fail("Informe o telefone com DDD.");
  if (!i.acceptPolicy) fail("Para conversar, aceite a política de privacidade.");
  const text = i.firstMessage.trim();
  if (text.length < 2) fail("Escreva sua mensagem.");
  const at = nowIso();
  const existing = matchingCustomer(s, email || null, phone || null);
  const canRegister = r.chat.autoRegister !== false && !existing && (!!email || digits(phone).length >= 8);
  let cust: MCustomer | null = null;
  if (canRegister) {
    cust = { id: uid("cli"), name, type: "PF", email: email || null, phone: phone || null, preferredChannel: email ? "EMAIL" : "WHATSAPP", marketingAllowed: i.marketing, manualTags: [], createdAt: today(s), notes: "Cadastrado automaticamente pelo chat do site. Dados informados pelo próprio cliente." };
    s.customers.unshift(cust);
    s.audit.unshift({ id: uid("aud"), at, actorType: "CUSTOMER", actor: "Cliente", action: "cliente.criar", entity: `Cliente ${cust.name}`, detail: "Cadastro automático pelo chat do site (identidade não verificada)" });
  }
  if (email) {
    consent(s, { customerId: cust?.id ?? null, email, kind: "POLITICA_ACEITA", source: "CHAT_SITE" });
    consent(s, { customerId: cust?.id ?? null, email, kind: i.marketing ? "MARKETING_SIM" : "MARKETING_NAO", source: "CHAT_SITE" });
  }
  const sys = (content: string) => ({ id: uid("msg"), author: "SYSTEM" as const, content, at });
  const sameEmail = !!(existing?.email && email && norm(existing.email) === email);
  const conv: MConversation = {
    id: uid("cnv"),
    customerId: cust?.id ?? null,
    channel: "CHAT_SITE",
    status: "AI",
    subject: text.slice(0, 48),
    assignedTo: null,
    handoffReason: null,
    resolutionMode: null,
    verified: false,
    messages: [
      sys(`${name} iniciou pelo chat do site e aceitou a política de privacidade v${r.privacy.policyVersion}.`),
      ...(cust ? [sys(`${AUTO_REGISTERED} como cliente (identidade ainda não verificada).`)] : existing ? [sys(`Já existe um cliente com este ${sameEmail ? "e-mail" : "telefone"} (${existing.name}): nada foi vinculado. Confirme a identidade antes.`)] : []),
    ],
    createdAt: at,
    updatedAt: at,
    contact: { name, email: email || null, phone: phone || null, consentAt: at },
    autoRegistered: !!cust,
  };
  s.conversations.unshift(conv);
  const sess: MChatSession = { id: uid("chs"), conversationId: conv.id, customerId: cust?.id ?? null, name, email, phone, existingCustomer: !!existing, autoRegistered: !!cust, verifyCode: null, verified: false, createdAt: at };
  r.chatSessions.unshift(sess);
  if (!r.ai.customerChatEnabled) {
    conv.status = "WAITING_HUMAN";
    conv.handoffReason = "IA desligada para clientes: mensagem vai direto para a equipe.";
  }
  notify(s, "ATENDIMENTO", cust ? "Novo cliente pelo chat do site" : "Nova conversa no chat do site", `${name}: ${text.slice(0, 80)}`, `${B}/atendimento?c=${conv.id}`);
  customerMessage(s, conv.id, text);
  return sess;
}

export function chatSend(s: MockState, sessionId: string, text: string) {
  const sess = readReal(s).chatSessions.find((x) => x.id === sessionId) ?? fail("Conversa encerrada. Recarregue a página.");
  customerMessage(s, sess.conversationId, text);
  return true;
}

/**
 * Código só vai para e-mail que já estava no cadastro antes desta conversa e que pertence a um único cliente.
 * A resposta é sempre a mesma, para não revelar quem é cliente. Retorna o código só para a demonstração mostrar.
 */
export function requestChatCode(s: MockState, sessionId: string): { message: string; code: string | null } {
  const sess = real(s).chatSessions.find((x) => x.id === sessionId) ?? fail("Conversa não encontrada.");
  if (sess.verified) fail("Seu e-mail já está confirmado.");
  if (!sess.email) fail("Esta conversa não tem e-mail. Inicie uma nova conversa informando o e-mail do seu cadastro.");
  sess.verifyCode = null;
  sess.verifyCustomerId = null;
  const matches = sess.autoRegistered ? [] : s.customers.filter((c) => c.email && norm(c.email) === sess.email);
  if (matches.length !== 1) return { message: NEUTRAL_CODE, code: null };
  sess.verifyCode = String(100000 + Math.floor(Math.random() * 900000));
  sess.verifyCustomerId = matches[0].id;
  s.audit.unshift({ id: uid("aud"), at: nowIso(), actorType: "SYSTEM", actor: "Sistema", action: "chat.codigo", entity: "Chat do site", detail: "Código de confirmação enviado por e-mail (simulado), válido por 10 min" });
  return { message: NEUTRAL_CODE, code: sess.verifyCode };
}

export function confirmChatCode(s: MockState, sessionId: string, code: string) {
  const sess = real(s).chatSessions.find((x) => x.id === sessionId) ?? fail("Conversa não encontrada.");
  if (!sess.verifyCode || !sess.verifyCustomerId) fail("Código incorreto ou vencido. Peça um novo.");
  if (code.trim() !== sess.verifyCode) fail("Código incorreto.");
  const cust = s.customers.find((c) => c.id === sess.verifyCustomerId) ?? fail("Cadastro não encontrado.");
  sess.verified = true;
  sess.verifyCode = null;
  sess.customerId = cust.id;
  const conv = s.conversations.find((c) => c.id === sess.conversationId);
  if (conv) {
    conv.customerId = cust.id;
    conv.verified = true;
    conv.messages.push({ id: uid("msg"), author: "SYSTEM", content: `O cliente confirmou o e-mail com código e a conversa foi vinculada ao cadastro (${cust.name}). A IA agora pode informar os pedidos deste cadastro.`, at: nowIso() });
  }
  return true;
}

/** Botão da equipe no Atendimento: transforma o contato digitado pelo visitante em cliente (sem marcar como verificado). */
export function registerFromConversation(s: MockState, conversationId: string) {
  assertCan(s, "conversations:write", "Seu perfil não pode cadastrar clientes.");
  const conv = s.conversations.find((c) => c.id === conversationId) ?? fail("Conversa não encontrada.");
  if (conv.customerId) fail("Esta conversa já tem cliente vinculado.");
  const c = conv.contact ?? fail("A conversa não tem contato informado.");
  if (matchingCustomer(s, c.email, c.phone)) fail("Já existe um cliente com este e-mail ou telefone. Confirme a identidade e vincule.");
  const cust: MCustomer = { id: uid("cli"), name: c.name, type: "PF", email: c.email, phone: c.phone, preferredChannel: c.email ? "EMAIL" : "WHATSAPP", marketingAllowed: false, manualTags: [], createdAt: today(s), notes: `Cadastrado pela equipe (${me(s).name}) a partir do chat do site.` };
  s.customers.unshift(cust);
  conv.customerId = cust.id;
  conv.messages.push({ id: uid("msg"), author: "SYSTEM", content: `${me(s).name} cadastrou o contato como cliente (identidade ainda não verificada).`, at: nowIso() });
  conv.updatedAt = nowIso();
  audit(s, "cliente.criar", `Cliente ${cust.name}`, "Cadastrado a partir do chat do site");
  return cust.id;
}

// ------------------------------------------------------------------ prontidão


export type GoLiveItem = { key: string; title: string; detail: string; done: boolean; who: "SISTEMA" | "VOCE"; href?: string };

export function goLiveChecklist(s: MockState): GoLiveItem[] {
  const r = readReal(s);
  const acceptedInvites = r.invites.filter((i) => i.state === "ACEITO").length;
  return [
    { key: "equipe", title: "Convidar a equipe", detail: acceptedInvites ? `${acceptedInvites} convite(s) aceito(s). Cada pessoa cria a própria senha.` : "Cada pessoa recebe um convite e cria a própria senha; ninguém usa conta compartilhada.", done: acceptedInvites > 0, who: "SISTEMA", href: `${B}/configuracoes?tab=equipe&topico=convites` },
    { key: "privacidade", title: "Publicar a política de privacidade", detail: r.privacy.published ? `Versão ${r.privacy.policyVersion} publicada.` : "Nome do encarregado (LGPD), e-mail de contato e prazo de guarda dos dados.", done: r.privacy.published, who: "SISTEMA", href: `${B}/configuracoes?tab=privacidade` },
    { key: "ia", title: "IA no atendimento", detail: "Incluída no plano: a equipe do Jett deixa ligada e cuida da parte técnica.", done: true, who: "SISTEMA", href: `${B}/configuracoes?tab=integracoes` },
    { key: "email", title: "Envio de e-mail", detail: "Incluído no plano: confirmações, pós-venda e campanhas saem prontos, sem configurar nada.", done: true, who: "SISTEMA", href: `${B}/configuracoes?tab=integracoes` },
    { key: "chat", title: "Abrir o chat para clientes", detail: r.chat.enabled ? `Ativo em /chat/${r.chat.slug}. Link e código para o site em Integrações.` : "A equipe do Jett liga o chat do site e você recebe o link e o código para o seu site.", done: r.chat.enabled, who: "SISTEMA", href: `${B}/configuracoes?tab=integracoes` },
    { key: "hospedagem", title: "Hospedar com HTTPS e backup", detail: "Hospedagem, banco de dados e domínio contratados. As chaves de IA e e-mail ficam no servidor, nunca no navegador.", done: false, who: "VOCE" },
    { key: "dados", title: "Trocar os dados fictícios pelos reais", detail: "Produtos, saldos e clientes importados por planilha (CSV), no lugar dos dados de demonstração.", done: false, who: "VOCE", href: `${B}/inventario?tab=produtos` },
  ];
}
