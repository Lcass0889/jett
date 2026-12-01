/**
 * Chat público do site da loja: o visitante conversa com a IA sem login.
 * - A conversa é acessada por um token aleatório guardado só no navegador do visitante (o banco guarda o hash).
 * - Os dados de contato são informados pelo próprio visitante e NÃO o identificam como cliente: a IA não revela
 *   pedidos até a equipe verificar e vincular (regra já existente das ferramentas).
 * - Mensagens internas (motivo de encaminhamento, fontes, nomes completos da equipe) não são expostas.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isLocked, syncSubscription } from "../billing/service";
import { z } from "zod";
import { prisma } from "../db";
import { AppError, badRequest, notFound } from "../errors";
import { audit, notify } from "../audit/audit";
import { currentPolicyVersion, recordConsent } from "./privacy-policy";
import { getOrg } from "./settings";
import { postCustomerMessage } from "./conversations";
import { hit } from "../rate-limit";
import { getMailAdapter } from "../mail/adapter";

/** Versão-base do aviso (lojas que ainda não publicaram a própria política). */
export const CONSENT_VERSION = "privacidade-v2";
const MAX_MESSAGES_PER_CONVERSATION = 200;

const tooMany = (msg = "Muitas mensagens em pouco tempo. Aguarde alguns minutos.") => new AppError(429, msg, "LIMITE");
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Loja existe mas o chat está fechado: contatos para a página amigável (sem expor nada além do que a loja divulga). */
export async function closedChatInfo(slug: string) {
  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) return null;
  const full = await getOrg(org.id);
  const c = full.parsed.company;
  return { name: c.displayName || org.name, email: c.email, phone: c.phone, businessHours: c.businessHours };
}

/** Organização com chat público ativo (404 genérico caso contrário, sem revelar se o identificador existe). */
export async function publicOrg(slug: string) {
  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) throw notFound("Página");
  const full = await getOrg(org.id);
  if (!full.parsed.publicChat.enabled) throw notFound("Página");
  // loja com a assinatura suspensa/cancelada: o atendimento on-line fica fechado (nada de IA cobrando custo)
  if (isLocked((await syncSubscription(org.id)).status)) throw new AppError(503, "O atendimento on-line desta loja está indisponível no momento. Fale com a loja pelos outros canais.", "INDISPONIVEL");
  const c = full.parsed.company;
  return {
    id: org.id,
    slug: org.slug,
    name: c.displayName || org.name,
    email: c.email,
    phone: c.phone,
    businessHours: c.businessHours,
    autoRegister: full.parsed.publicChat.autoRegister,
    greeting: full.parsed.publicChat.greeting || `Olá! Sou a assistente virtual da ${c.displayName || org.name}. Posso ajudar com preços, disponibilidade, prazos, trocas e pedidos.`,
  };
}

/** Dados públicos para a página de privacidade (existe mesmo com o chat desligado, se a organização existir). */
export async function privacyInfo(slug: string) {
  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) throw notFound("Página");
  const full = await getOrg(org.id);
  const c = full.parsed.company;
  const p = full.parsed.privacy;
  return { name: c.displayName || org.name, email: c.email, phone: c.phone, controller: p.controllerName, dpoName: p.dpoName, dpoEmail: p.dpoEmail, retentionMonths: p.retentionMonths, version: p.version, publishedAt: p.publishedAt };
}

export const startInput = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160).optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[\d\s()+-]*$/, "Telefone inválido")
    .optional()
    .or(z.literal("")),
  consent: z.literal(true, { error: "Para conversar, aceite o aviso de privacidade." }),
  marketing: z.boolean().optional(), // "Quero receber novidades por e-mail" (opcional, nunca pré-marcado)
  message: z.string().trim().min(1, "Escreva sua mensagem").max(1000, "Mensagem muito longa (máx. 1000 caracteres)."),
  website: z.string().max(200).optional(), // armadilha para robôs: campo invisível que pessoas não preenchem
});

export async function startPublicConversation(slug: string, raw: unknown, ip: string) {
  const org = await publicOrg(slug);
  const i = startInput.parse(raw);
  if (i.website) throw badRequest("Não foi possível iniciar a conversa.");
  if (!hit(`chat:start:${ip}`, 5, 60 * 60_000)) throw tooMany("Muitas conversas iniciadas a partir desta rede. Tente mais tarde.");
  if (!hit(`chat:start:org:${org.id}`, 300, 60 * 60_000)) throw tooMany("O atendimento está muito movimentado. Tente em alguns minutos.");
  const token = randomBytes(32).toString("base64url");
  const conv = await prisma.conversation.create({
    data: {
      organizationId: org.id,
      channel: "CHAT_SITE",
      subject: i.message.slice(0, 60),
      contactName: i.name,
      contactEmail: i.email || null,
      contactPhone: i.phone || null,
      consentAt: new Date(),
      consentVersion: await currentPolicyVersion(org.id),
      publicTokenHash: hashToken(token),
      verifiedCustomer: false,
    },
  });
  await audit(prisma, { orgId: org.id, userId: null, actorType: "CUSTOMER" }, "chat_publico.iniciar", "Conversation", conv.id, { consentimento: await currentPolicyVersion(org.id), novidades: !!i.marketing });
  const optIn = !!i.marketing && !!i.email;
  const registered = org.autoRegister ? await autoRegisterCustomer(org.id, conv.id, { name: i.name, email: i.email || null, phone: i.phone || null, marketing: optIn }) : false;
  const linked = (await prisma.conversation.findUnique({ where: { id: conv.id }, select: { customerId: true } }))?.customerId ?? null;
  await recordConsent(prisma, org.id, { customerId: linked, email: i.email || null, kind: "AVISO_PRIVACIDADE", source: "CHAT_SITE" });
  if (optIn) await recordConsent(prisma, org.id, { customerId: linked, email: i.email || null, kind: "MARKETING_SIM", source: "CHAT_SITE" });
  await notify(prisma, org.id, {
    type: "ATENDIMENTO",
    title: registered ? "Novo cliente pelo chat do site" : "Nova conversa no chat do site",
    body: `${i.name}: ${i.message.slice(0, 80)}`,
    entityType: "Conversation",
    entityId: conv.id,
    href: `/atendimento?c=${conv.id}`,
  });
  await postCustomerMessage(org.id, conv.id, i.message);
  return { token, conversation: await publicView(org.id, conv.id) };
}

const digits = (s: string) => s.replace(/\D/g, "");
const AUTO_REGISTERED = "Contato cadastrado automaticamente";
/** Cliente criado nesta própria conversa: sem histórico para liberar, e o e-mail não estava no cadastro antes dela. */
const autoRegisteredHere = async (conversationId: string) =>
  !!(await prisma.message.findFirst({ where: { conversationId, authorType: "SYSTEM", content: { startsWith: AUTO_REGISTERED } }, select: { id: true } }));

/**
 * Cadastro automático: o visitante que informou e-mail ou telefone e ainda não está no cadastro vira cliente novo,
 * vinculado à conversa. A conversa fica como NÃO verificada (o contato foi digitado pelo próprio visitante):
 * a IA continua sem revelar pedidos até a confirmação por código no e-mail ou pela equipe.
 * Se o e-mail ou o telefone já pertence a um cliente, nada é criado nem vinculado (evita duplicar e evita
 * que alguém se passe por um cliente existente); a equipe vê o aviso e segue o fluxo de verificação.
 */
async function autoRegisterCustomer(orgId: string, conversationId: string, c: { name: string; email: string | null; phone: string | null; marketing?: boolean }) {
  const phoneDigits = c.phone ? digits(c.phone) : "";
  if (!c.email && phoneDigits.length < 8) return false;
  if (c.email && (await prisma.customer.findFirst({ where: { organizationId: orgId, email: c.email }, select: { id: true } }))) return false;
  if (phoneDigits.length >= 8) {
    // telefones ficam no formato digitado; compara só os dígitos (os 8 finais cobrem DDD/+55 diferentes)
    const tail = phoneDigits.slice(-8);
    const withPhone = await prisma.customer.findMany({ where: { organizationId: orgId, phone: { not: null } }, select: { phone: true } });
    if (withPhone.some((x) => digits(x.phone ?? "").endsWith(tail))) return false;
  }
  const cust = await prisma.customer.create({
    data: {
      organizationId: orgId,
      name: c.name,
      email: c.email,
      phone: c.phone,
      preferredChannel: c.email ? "EMAIL" : "WHATSAPP",
      // só quem marcou "Quero receber novidades" no início da conversa (e informou e-mail)
      marketingAllowed: !!c.marketing && !!c.email,
      marketingUpdatedAt: new Date(),
      notes: "Cadastrado automaticamente pelo chat do site. Dados informados pelo próprio cliente.",
    },
  });
  await prisma.conversation.update({ where: { id: conversationId }, data: { customerId: cust.id, verifiedCustomer: false } });
  await prisma.message.create({ data: { conversationId, authorType: "SYSTEM", content: `${AUTO_REGISTERED} como cliente (identidade ainda não verificada).` } });
  await audit(prisma, { orgId, userId: null, actorType: "CUSTOMER" }, "cliente.criar", "Customer", cust.id, { origem: "chat_site_automatico" });
  return true;
}

async function byToken(slug: string, token: string) {
  const org = await publicOrg(slug);
  if (!token || token.length < 20 || token.length > 100) throw notFound("Conversa");
  const conv = await prisma.conversation.findFirst({ where: { organizationId: org.id, publicTokenHash: hashToken(token) } });
  if (!conv) throw notFound("Conversa");
  return { org, conv };
}

export async function postPublicMessage(slug: string, token: string, content: unknown, ip: string) {
  const { org, conv } = await byToken(slug, token);
  const text = z.string().trim().min(1, "Escreva sua mensagem").max(1000, "Mensagem muito longa (máx. 1000 caracteres).").parse(content);
  if (!hit(`chat:msg:${conv.id}`, 20, 10 * 60_000) || !hit(`chat:msg:ip:${ip}`, 60, 10 * 60_000)) throw tooMany();
  const count = await prisma.message.count({ where: { conversationId: conv.id } });
  if (count >= MAX_MESSAGES_PER_CONVERSATION) throw badRequest("Esta conversa ficou muito longa. Inicie uma nova conversa.");
  await postCustomerMessage(org.id, conv.id, text);
  return publicView(org.id, conv.id);
}

export async function getPublicConversation(slug: string, token: string) {
  const { org, conv } = await byToken(slug, token);
  return publicView(org.id, conv.id);
}

// ---------------------------------------------------------------- verificação por código (e-mail)

const CODE_TTL_MS = 10 * 60_000;
const MAX_CODE_ATTEMPTS = 5;
const codeHash = (convId: string, code: string) => createHash("sha256").update(`${convId}:${code}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");
const NEUTRAL = "Se este e-mail estiver no cadastro da loja, enviamos um código de 6 dígitos. Ele vale por 10 minutos.";

/**
 * Envia um código ao e-mail informado no início da conversa, SOMENTE se houver exatamente um cliente com esse e-mail.
 * A resposta é sempre a mesma (não revela se o e-mail é cliente). O código fica só como hash, expira e tem tentativas limitadas.
 */
export async function requestVerificationCode(slug: string, token: string, ip: string) {
  const { org, conv } = await byToken(slug, token);
  if (conv.verifiedCustomer) return { message: "Sua identidade já está confirmada nesta conversa." };
  if (!conv.contactEmail) throw badRequest("Esta conversa não tem e-mail. Inicie uma nova conversa informando o e-mail do seu cadastro.");
  if (!hit(`chat:code:${conv.id}`, 3, 60 * 60_000) || !hit(`chat:code:ip:${ip}`, 10, 60 * 60_000)) throw tooMany("Muitos códigos pedidos. Tente de novo mais tarde.");
  // códigos só vão para e-mails que já estavam no cadastro antes desta conversa (evita usar o chat para mandar e-mail a terceiros)
  if (await autoRegisteredHere(conv.id)) return { message: NEUTRAL };
  const matches = await prisma.customer.findMany({ where: { organizationId: org.id, email: conv.contactEmail, active: true }, select: { id: true }, take: 2 });
  if (matches.length !== 1) {
    // e-mail desconhecido ou ambíguo: nada é enviado; a resposta é idêntica
    await prisma.conversation.update({ where: { id: conv.id }, data: { verifyCodeHash: null, verifyCodeExpiresAt: null, verifyCustomerId: null, verifyAttempts: 0 } });
    return { message: NEUTRAL };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.conversation.update({
    where: { id: conv.id },
    data: { verifyCodeHash: codeHash(conv.id, code), verifyCodeExpiresAt: new Date(Date.now() + CODE_TTL_MS), verifyCustomerId: matches[0].id, verifyAttempts: 0 },
  });
  const adapter = getMailAdapter();
  const res = await adapter
    .send({
      to: conv.contactEmail,
      subject: `${org.name}: seu código de confirmação`,
      body: `Olá!\n\nSeu código para confirmar sua identidade no atendimento da ${org.name} é: ${code}\n\nEle vale por 10 minutos. Se você não pediu este código, ignore este e-mail.`,
      fromName: org.name,
      replyTo: org.email || null,
    })
    .catch(() => ({ state: "FALHOU" as const, mode: adapter.mode, detail: "" }));
  if (adapter.mode === "SIMULATION" && process.env.NODE_ENV !== "production") console.info(`[chat] código de verificação (modo simulação, só em desenvolvimento): ${code}`);
  if (res.state === "FALHOU") throw badRequest("Não conseguimos enviar o código agora. Tente de novo em alguns minutos ou peça ajuda à equipe.");
  await audit(prisma, { orgId: org.id, userId: null, actorType: "CUSTOMER" }, "chat_publico.codigo_enviado", "Conversation", conv.id, {});
  return { message: NEUTRAL };
}

export async function confirmVerificationCode(slug: string, token: string, rawCode: unknown, ip: string) {
  const { org, conv } = await byToken(slug, token);
  if (conv.verifiedCustomer) return publicView(org.id, conv.id);
  const code = z.string().trim().regex(/^\d{6}$/, "Digite os 6 números do código.").parse(rawCode);
  if (!hit(`chat:confirm:ip:${ip}`, 30, 60 * 60_000)) throw tooMany();
  const invalid = () => badRequest("Código inválido ou expirado. Peça um novo código.");
  if (!conv.verifyCodeHash || !conv.verifyCodeExpiresAt || !conv.verifyCustomerId || conv.verifyCodeExpiresAt < new Date() || conv.verifyAttempts >= MAX_CODE_ATTEMPTS) throw invalid();
  const ok = timingSafeEqual(Buffer.from(codeHash(conv.id, code)), Buffer.from(conv.verifyCodeHash));
  if (!ok) {
    const n = conv.verifyAttempts + 1;
    await prisma.conversation.update({ where: { id: conv.id }, data: n >= MAX_CODE_ATTEMPTS ? { verifyAttempts: n, verifyCodeHash: null } : { verifyAttempts: n } });
    throw n >= MAX_CODE_ATTEMPTS ? invalid() : badRequest(`Código incorreto. Restam ${MAX_CODE_ATTEMPTS - n} tentativa(s).`);
  }
  // o cliente precisa ainda existir na mesma organização com o mesmo e-mail
  const cust = await prisma.customer.findFirst({ where: { id: conv.verifyCustomerId, organizationId: org.id, email: conv.contactEmail ?? "" } });
  if (!cust) throw invalid();
  await prisma.conversation.update({
    where: { id: conv.id },
    data: {
      customerId: cust.id,
      verifiedCustomer: true,
      verifyCodeHash: null,
      verifyCodeExpiresAt: null,
      verifyCustomerId: null,
      verifyAttempts: 0,
      // se a conversa só tinha ido para a equipe por falta de verificação, volta para a IA
      ...(conv.status === "WAITING_HUMAN" && conv.handoffReason?.startsWith("Consulta de pedido sem cliente verificado") ? { status: "AI", handoffReason: null } : {}),
    },
  });
  await prisma.message.create({ data: { conversationId: conv.id, authorType: "SYSTEM", content: "Identidade confirmada pelo visitante com código enviado ao e-mail do cadastro." } });
  await audit(prisma, { orgId: org.id, userId: null, actorType: "CUSTOMER" }, "chat_publico.identidade_confirmada", "Conversation", conv.id, { cliente: cust.id });
  return publicView(org.id, conv.id);
}

export type PublicMessage = { id: string; from: "visitor" | "ai" | "agent" | "notice"; text: string; author?: string; at: string };

/** Visão do visitante: só o que ele pode ver. */
async function publicView(orgId: string, conversationId: string) {
  const conv = await prisma.conversation.findFirstOrThrow({ where: { id: conversationId, organizationId: orgId }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  const authorIds = [...new Set(conv.messages.map((m) => m.authorId).filter(Boolean))] as string[];
  const users = await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, name: true } });
  const first = (id: string | null) => users.find((u) => u.id === id)?.name.split(" ")[0] ?? "Atendente";
  const messages: PublicMessage[] = [];
  for (const m of conv.messages) {
    const at = m.createdAt.toISOString();
    if (m.authorType === "CUSTOMER") messages.push({ id: m.id, from: "visitor", text: m.content, at });
    else if (m.authorType === "AI") {
      // rascunho de agente: só aparece para o visitante depois que alguém da equipe aprovar
      if (/"draft":"(PENDENTE|REJEITADA)"/.test(m.meta)) continue;
      messages.push({ id: m.id, from: "ai", text: m.content, author: "Assistente virtual", at });
    }
    else if (m.authorType === "AGENT") messages.push({ id: m.id, from: "agent", text: m.content, author: first(m.authorId), at });
    else if (m.authorType === "SYSTEM") {
      // mensagens de sistema são internas; só avisos neutros chegam ao visitante
      if (m.content.startsWith("Encaminhado para humano")) messages.push({ id: m.id, from: "notice", text: "Uma pessoa da equipe vai continuar esta conversa por aqui.", at });
      else if (m.content.startsWith("Atendimento assumido")) messages.push({ id: m.id, from: "notice", text: "Uma pessoa da equipe entrou na conversa.", at });
      else if (m.content.startsWith("Conversa encerrada")) messages.push({ id: m.id, from: "notice", text: "A equipe encerrou esta conversa. Se precisar, é só escrever de novo.", at });
      else if (m.content.startsWith("Identidade confirmada")) messages.push({ id: m.id, from: "notice", text: "Identidade confirmada. Agora posso consultar os seus pedidos.", at });
    }
  }
  const status = conv.status === "AI" ? "ai" : conv.status === "RESOLVED" ? "closed" : "human";
  const autoHere = conv.messages.some((m) => m.authorType === "SYSTEM" && m.content.startsWith(AUTO_REGISTERED));
  return { status, messages, verified: conv.verifiedCustomer, canVerify: !conv.verifiedCustomer && !!conv.contactEmail && !autoHere };
}
