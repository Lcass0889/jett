/**
 * Cadastro de loja pelo site: a pessoa informa empresa, nome, e-mail, senha e plano; recebe um código
 * por e-mail; ao confirmar, nasce a organização (modo REAL), o administrador e a primeira fatura.
 * Não há acesso grátis: a conta fica "aguardando pagamento" até o Pix ser confirmado pela equipe do Jett.
 * Até a confirmação nada é criado: os dados ficam num pedido temporário (senha só como hash).
 */
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db";
import { audit } from "../audit/audit";
import { AppError, badRequest, conflict } from "../errors";
import { hit } from "../rate-limit";
import { hashPassword } from "../auth/session-core";
import { passwordProblem, PASSWORD_MAX, PASSWORD_MAX_MSG } from "../auth/password";
import { getMailAdapter, mailMode } from "../mail/adapter";
import { orgSettingsSchema } from "./settings";
import { DEFAULT_PLAN, planOf } from "@/lib/plans";
import { issueFirstInvoice } from "../billing/service";
import { sendBillingMail } from "../billing/mail";
import { platformNotifyEmails } from "../admin/settings";
import { billingMode } from "../billing/mode";
import { platformEnv } from "@/server/platform/env";

const CODE_TTL_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

/** Fusos do Brasil oferecidos no cadastro. */
export const SIGNUP_TIMEZONES = ["America/Sao_Paulo", "America/Manaus", "America/Cuiaba", "America/Belem", "America/Fortaleza", "America/Recife", "America/Bahia", "America/Porto_Velho", "America/Rio_Branco", "America/Noronha"] as const;

export const signupInput = z.object({
  company: z.string().trim().min(2, "Informe o nome da empresa").max(120),
  name: z.string().trim().min(2, "Informe seu nome").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  password: z.string().min(1, "Crie uma senha").max(PASSWORD_MAX, PASSWORD_MAX_MSG),
  // plano único e mensal: o que vier (inclusive de uma página antiga com os planos anteriores) vira o plano atual
  plan: z.string().max(40).optional().transform(() => DEFAULT_PLAN),
  cycle: z.string().max(20).optional().transform(() => "MENSAL" as const),
  segment: z.string().trim().max(120).optional().or(z.literal("")),
  document: z
    .string()
    .trim()
    .max(20)
    .optional()
    .or(z.literal(""))
    .refine((v) => !v || [11, 14].includes(v.replace(/\D/g, "").length), "CPF precisa de 11 números e CNPJ de 14."),
  timezone: z.enum(SIGNUP_TIMEZONES).optional(),
  terms: z.literal(true, { error: "Aceite os termos de uso e a política de privacidade." }),
  website: z.string().max(200).optional(), // armadilha para robôs
});

const tooMany = () => new AppError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.", "LIMITE");
const codeHash = (id: string, code: string) => createHash("sha256").update(`signup:${id}:${code}:${process.env.SESSION_SECRET ?? "dev"}`).digest("hex");

export async function startSignup(raw: unknown, ip: string) {
  const i = signupInput.parse(raw);
  if (i.website) throw badRequest("Não foi possível criar a conta.");
  if (!hit(`signup:ip:${ip}`, 8, 60 * 60_000) || !hit(`signup:email:${i.email}`, 4, 60 * 60_000)) throw tooMany();
  const problem = passwordProblem(i.password, { email: i.email, name: i.name });
  if (problem) throw badRequest(problem);
  if (await prisma.user.findUnique({ where: { email: i.email } })) throw conflict("Esse e-mail já tem conta no Jett. Entre com ele ou use outro e-mail.");
  const realMail = mailMode() === "REAL";
  if (!realMail && process.env.NODE_ENV === "production") throw new AppError(503, "O cadastro pelo site ainda não está disponível. Fale com a equipe do Jett.", "INDISPONIVEL");

  const code = String(randomInt(100000, 1000000));
  const req = await prisma.signupRequest.create({
    data: {
      email: i.email,
      payload: JSON.stringify({ company: i.company, name: i.name, plan: i.plan, cycle: i.cycle, segment: i.segment || "", document: (i.document || "").replace(/\D/g, "") || null, timezone: i.timezone ?? "America/Sao_Paulo", passwordHash: await hashPassword(i.password) }),
      codeHash: "pendente",
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    },
  });
  await prisma.signupRequest.update({ where: { id: req.id }, data: { codeHash: codeHash(req.id, code) } });
  await getMailAdapter().send({
    to: i.email,
    subject: `${code} é o seu código do Jett`,
    body: `Olá, ${i.name}!\n\nSeu código para criar a conta da ${i.company} no Jett é: ${code}\n\nEle vale por 15 minutos. Se não foi você, ignore este e-mail.\n\nEquipe Jett`,
    fromName: "Jett",
  });
  // sem envio real de e-mail (desenvolvimento), o código volta na resposta para dar para testar
  return { id: req.id, email: i.email, devCode: realMail ? undefined : code };
}

export function slugify(name: string) {
  const s = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return s.length >= 3 ? s : `loja-${s || "nova"}`;
}

export async function freeSlug(base: string) {
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await prisma.organization.findUnique({ where: { slug } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Confirma o código e cria tudo. Devolve quem entra (a sessão é aberta pela rota). */
export async function verifySignup(rawId: unknown, rawCode: unknown, ip: string) {
  const id = z.string().min(10).max(40).parse(rawId);
  const code = z.string().trim().regex(/^\d{6}$/, "Digite os 6 números do código.").parse(rawCode);
  if (!hit(`signup:verify:${ip}`, 20, 15 * 60_000)) throw tooMany();
  const r = await prisma.signupRequest.findUnique({ where: { id } });
  const invalid = () => badRequest("Código incorreto ou vencido. Peça um novo código.");
  if (!r || r.completedAt || r.expiresAt < new Date() || r.attempts >= MAX_ATTEMPTS) throw invalid();
  const ok = timingSafeEqual(Buffer.from(codeHash(r.id, code)), Buffer.from(r.codeHash));
  if (!ok) {
    await prisma.signupRequest.update({ where: { id: r.id }, data: { attempts: { increment: 1 } } });
    throw invalid();
  }
  const raw = JSON.parse(r.payload) as { company: string; name: string; plan: string; cycle: string; passwordHash: string; segment?: string; document?: string | null; timezone?: string };
  // cadastros começados antes do plano único também entram no plano atual
  const p = { ...raw, plan: DEFAULT_PLAN, cycle: "MENSAL" as const };
  if (await prisma.user.findUnique({ where: { email: r.email } })) throw conflict("Esse e-mail já tem conta no Jett. Entre com ele.");
  const slug = await freeSlug(slugify(p.company));
  const settings = orgSettingsSchema.parse({ dataMode: "REAL", company: { displayName: p.company, email: r.email, segment: p.segment ?? "" } });
  const timezone = (SIGNUP_TIMEZONES as readonly string[]).includes(p.timezone ?? "") ? p.timezone! : "America/Sao_Paulo";
  const result = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({ data: { name: p.company, slug, timezone, settings: JSON.stringify(settings) } });
    const user = await tx.user.create({ data: { name: p.name, email: r.email, passwordHash: p.passwordHash, passwordChangedAt: new Date() } });
    await tx.membership.create({ data: { organizationId: org.id, userId: user.id, role: "ADMIN" } });
    await tx.warehouse.create({ data: { organizationId: org.id, name: "Loja", isDefault: true } });
    const sub = await tx.subscription.create({
      data: { organizationId: org.id, plan: p.plan, cycle: p.cycle, status: "PENDENTE", method: "PIX", billingEmail: r.email, billingDocument: p.document ?? null, provider: billingMode() === "simulation" ? "SIMULACAO" : "MANUAL" },
    });
    await issueFirstInvoice(tx, sub);
    await tx.signupRequest.update({ where: { id: r.id }, data: { completedAt: new Date(), payload: "{}" } });
    await audit(tx, { orgId: org.id, userId: user.id, actorType: "USER" }, "organizacao.cadastro_site", "Organization", org.id, { plano: p.plan, ciclo: p.cycle });
    return { orgId: org.id, userId: user.id, slug };
  });
  // a loja recebe a fatura com o Pix; a equipe do Jett é avisada de que há pagamento a conferir
  try {
    await sendBillingMail(result.orgId, "FATURA_NOVA");
    const mail = getMailAdapter();
    for (const to of await platformNotifyEmails())
      await mail.send({ to, subject: `Nova loja no Jett: ${p.company}`, body: `${p.company} (${r.email}) criou a conta no plano ${planOf(p.plan).name} mensal e está aguardando o pagamento.\n\nConfira o Pix e confirme em ${platformEnv("APP_URL") ?? ""}/plataforma`, fromName: "Jett" });
  } catch (e) {
    console.error("[cadastro] aviso não enviado", e);
  }
  return result;
}
