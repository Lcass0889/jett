/**
 * Painel de administração do Jett (/admin): visão geral do negócio, lojas, pagamentos,
 * configurações da plataforma e pessoas da equipe do Jett.
 * Mostra assinatura, uso e equipe das lojas; nunca os dados dos clientes delas.
 */
import { z } from "zod";
import { chatOf, platformServices } from "./services";
import { prisma } from "../db";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { hashPassword, verifyPassword } from "../auth/session-core";
import { generateTempPassword, passwordProblem } from "../auth/password";
import { createOrganization } from "../services/accounts";
import { freeSlug, slugify } from "../services/signup";
import { syncSubscription, usageOf } from "../billing/service";
import { runPlatformCommand } from "../billing/platform";
import { billingMode } from "../billing/mode";
import { PLANS, isPlanId, monthlyValueOf, planOf, type Cycle, type PlanId, type SubStatus } from "@/lib/plans";
import type { AdminInfo } from "./auth";
import { getPlatformSettings, savePlatformSettings } from "./settings";

const DAY = 86_400_000;
const PAYING: SubStatus[] = ["ATIVA", "ATRASADA"];
const PROBLEM: SubStatus[] = ["ATRASADA", "SUSPENSA"];

function dataModeOf(settings: string) {
  try {
    return (JSON.parse(settings)?.dataMode as string) ?? "DEMO";
  } catch {
    return "DEMO";
  }
}

/** Todas as lojas com a assinatura já com os prazos aplicados. */
async function allStores() {
  const orgs = await prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    include: { memberships: { where: { role: "ADMIN", active: true }, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" }, take: 1 } },
  });
  const out = [];
  for (const o of orgs) {
    const sub = await syncSubscription(o.id);
    out.push({ id: o.id, name: o.name, slug: o.slug, createdAt: o.createdAt, dataMode: dataModeOf(o.settings), owner: o.memberships[0]?.user ?? null, sub });
  }
  return out;
}

// ---------------------------------------------------------------- visão geral

export async function adminOverview() {
  const stores = await allStores();
  const real = stores.filter((s) => s.dataMode === "REAL");
  const now = Date.now();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
  const paying = real.filter((s) => PAYING.includes(s.sub.status as SubStatus));
  const [paidThisMonth, pendingInvoices, recentEvents] = await Promise.all([
    prisma.invoice.aggregate({ where: { status: "PAGA", paidAt: { gte: monthStart } }, _sum: { amountCents: true }, _count: { _all: true } }),
    prisma.invoice.findMany({ where: { status: { in: ["ABERTA", "VENCIDA"] } }, orderBy: { dueDate: "asc" }, take: 50, include: { organization: { select: { name: true } } } }),
    prisma.auditEvent.findMany({
      where: { OR: [{ action: { startsWith: "assinatura." } }, { action: { startsWith: "fatura." } }, { action: { startsWith: "plataforma." } }, { action: "organizacao.cadastro_site" }] },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);
  const orgNames = new Map(stores.map((s) => [s.id, s.name]));
  return {
    mrrCents: paying.reduce((a, s) => a + monthlyValueOf(s.sub.plan as PlanId, s.sub.cycle as Cycle), 0),
    receivedThisMonthCents: paidThisMonth._sum.amountCents ?? 0,
    paymentsThisMonth: paidThisMonth._count._all,
    counts: {
      total: real.length,
      paying: paying.length,
      pending: real.filter((s) => s.sub.status === "PENDENTE").length,
      problem: real.filter((s) => PROBLEM.includes(s.sub.status as SubStatus)).length,
      courtesy: real.filter((s) => s.sub.status === "CORTESIA" || s.sub.status === "TESTE").length,
      canceled: real.filter((s) => s.sub.status === "CANCELADA").length,
      new30: real.filter((s) => now - s.createdAt.getTime() <= 30 * DAY).length,
      canceled30: real.filter((s) => s.sub.status === "CANCELADA" && s.sub.canceledAt && now - s.sub.canceledAt.getTime() <= 30 * DAY).length,
    },
    byPlan: (Object.keys(PLANS) as PlanId[]).map((id) => {
      const of = paying.filter((s) => planOf(s.sub.plan).id === id);
      return { plan: id, stores: of.length, mrrCents: of.reduce((a, s) => a + monthlyValueOf(id, s.sub.cycle as Cycle), 0) };
    }),
    pendingInvoices: pendingInvoices.map((i) => ({ id: i.id, number: i.number, orgId: i.organizationId, orgName: i.organization.name, description: i.description, amountCents: i.amountCents, dueDate: i.dueDate, status: i.status })),
    recentStores: real.slice(0, 6).map((s) => ({ id: s.id, name: s.name, createdAt: s.createdAt, status: s.sub.status, plan: s.sub.plan })),
    activity: recentEvents.map((e) => ({ id: e.id, at: e.createdAt, action: e.action, orgName: orgNames.get(e.organizationId) ?? "—", metadata: e.metadata })),
    mode: billingMode(),
  };
}

// ---------------------------------------------------------------- lojas

export async function adminStores(f: { q?: string; status?: string; demo?: boolean }) {
  const stores = await allStores();
  const q = f.q?.trim().toLowerCase();
  const rows = stores.filter((s) => {
    if (!f.demo && s.dataMode !== "REAL") return false;
    if (q && !`${s.name} ${s.slug} ${s.owner?.email ?? ""} ${s.owner?.name ?? ""}`.toLowerCase().includes(q)) return false;
    if (f.status === "PAGANTES") return PAYING.includes(s.sub.status as SubStatus);
    if (f.status === "PROBLEMA") return PROBLEM.includes(s.sub.status as SubStatus);
    if (f.status === "CORTESIA") return s.sub.status === "CORTESIA" || s.sub.status === "TESTE";
    if (f.status) return s.sub.status === f.status;
    return true;
  });
  const ids = rows.map((r) => r.id);
  const [members, sessions] = await Promise.all([
    prisma.membership.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids }, active: true }, _count: { _all: true } }),
    prisma.session.groupBy({ by: ["organizationId"], where: { organizationId: { in: ids } }, _max: { createdAt: true } }),
  ]);
  const team = new Map(members.map((m) => [m.organizationId, m._count._all]));
  const last = new Map(sessions.map((m) => [m.organizationId, m._max.createdAt]));
  return rows.map((s) => ({ ...s, users: team.get(s.id) ?? 0, lastAccess: last.get(s.id) ?? null }));
}

export async function adminStoreDetail(id: string) {
  const org = await prisma.organization.findUnique({ where: { id } });
  if (!org) throw notFound("Loja");
  const sub = await syncSubscription(id);
  const [invoices, members, usage, events, lastSession] = await Promise.all([
    prisma.invoice.findMany({ where: { organizationId: id }, orderBy: { issuedAt: "desc" } }),
    prisma.membership.findMany({ where: { organizationId: id }, include: { user: { select: { name: true, email: true, active: true } } }, orderBy: { createdAt: "asc" } }),
    usageOf(id),
    prisma.auditEvent.findMany({
      where: { organizationId: id, OR: [{ action: { startsWith: "assinatura." } }, { action: { startsWith: "fatura." } }, { action: { startsWith: "plataforma." } }, { action: { startsWith: "organizacao." } }, { action: "auth.login" }] },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.session.findFirst({ where: { organizationId: id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return {
    org: { id: org.id, name: org.name, slug: org.slug, createdAt: org.createdAt, dataMode: dataModeOf(org.settings) },
    chat: chatOf(org.settings),
    sub,
    invoices,
    members: members.map((m) => ({ name: m.user.name, email: m.user.email, role: m.role, active: m.active && m.user.active, since: m.createdAt })),
    usage,
    events: events.map((e) => ({ id: e.id, at: e.createdAt, action: e.action, metadata: e.metadata })),
    lastAccess: lastSession?.createdAt ?? null,
    receivedCents: invoices.filter((i) => i.status === "PAGA").reduce((a, i) => a + i.amountCents, 0),
  };
}

export const createStoreInput = z.object({
  name: z.string().trim().min(2, "Informe o nome da loja").max(120),
  adminName: z.string().trim().min(2, "Informe o nome do responsável").max(120),
  adminEmail: z.string().trim().toLowerCase().email("E-mail inválido").max(160),
  plan: z.string().refine(isPlanId, "Plano inválido"),
  cycle: z.enum(["MENSAL"]).default("MENSAL"),
  /** PENDENTE: aguarda o 1º Pix · PAGA: já pagou por fora (ex.: beta) · CORTESIA: sem cobrança */
  access: z.enum(["PENDENTE", "PAGA", "CORTESIA"]),
  amountCents: z.number().int().min(0).max(10_000_000).optional(),
  note: z.string().trim().max(200).optional(),
});

/** Cria a loja e o administrador dela. A senha temporária volta UMA vez (troca obrigatória no 1º acesso). */
export async function adminCreateStore(admin: AdminInfo, raw: unknown) {
  const i = createStoreInput.parse(raw);
  const slug = await freeSlug(slugify(i.name));
  const r = await createOrganization({ name: i.name, slug, adminName: i.adminName, adminEmail: i.adminEmail, plan: i.plan as PlanId, access: i.access === "CORTESIA" ? "CORTESIA" : "PENDENTE" });
  if (i.access === "PAGA") await runPlatformCommand({ email: admin.email }, { type: "activatePaid", orgId: r.org.id, plan: i.plan, cycle: i.cycle, amountCents: i.amountCents, note: i.note || undefined });
  if (i.note && i.access !== "PAGA") await runPlatformCommand({ email: admin.email }, { type: "note", orgId: r.org.id, note: i.note });
  return { orgId: r.org.id, slug, adminEmail: r.adminEmail, tempPassword: r.tempPassword, existingAccount: !r.tempPassword };
}

/** Nova senha temporária para o administrador de uma loja (ex.: esqueceu e o e-mail não chega). */
export async function adminResetStoreOwnerPassword(orgId: string, email: string) {
  const m = await prisma.membership.findFirst({ where: { organizationId: orgId, user: { email: email.trim().toLowerCase() } }, include: { user: { include: { memberships: true } } } });
  if (!m) throw notFound("Pessoa");
  if (m.user.memberships.length > 1) throw badRequest("Essa conta também é usada em outra loja; peça para a pessoa usar “Esqueci minha senha”.");
  const tempPassword = generateTempPassword();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: m.userId }, data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
    await tx.session.deleteMany({ where: { userId: m.userId } });
  });
  return { tempPassword };
}

// ---------------------------------------------------------------- pagamentos

export async function adminInvoices(f: { status?: string }) {
  const where = f.status === "PENDENTES" ? { status: { in: ["ABERTA", "VENCIDA"] } } : f.status ? { status: f.status } : {};
  const rows = await prisma.invoice.findMany({ where, orderBy: { issuedAt: "desc" }, take: 300, include: { organization: { select: { name: true } } } });
  return rows.map((i) => ({ ...i, orgName: i.organization.name }));
}

// ---------------------------------------------------------------- configurações e equipe do Jett

export async function adminSettings() {
  const [settings, admins] = await Promise.all([
    getPlatformSettings(),
    prisma.adminUser.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, active: true, lastLoginAt: true, createdAt: true } }),
  ]);
  const { platformConfigPage } = await import("../platform/admin-config");
  return { settings, admins, mode: billingMode(), plans: PLANS, services: await platformServices(), config: await platformConfigPage() };
}

export { savePlatformSettings };

export const adminInput = z.object({ name: z.string().trim().min(2, "Informe o nome").max(120), email: z.string().trim().toLowerCase().email("E-mail inválido").max(160) });

/** Cria uma pessoa da equipe do Jett. Devolve a senha temporária UMA vez. */
export async function createAdminUser(raw: unknown) {
  const i = adminInput.parse(raw);
  if (await prisma.adminUser.findUnique({ where: { email: i.email } })) throw conflict("Já existe alguém do painel com esse e-mail.");
  const tempPassword = generateTempPassword();
  await prisma.adminUser.create({ data: { name: i.name, email: i.email, passwordHash: await hashPassword(tempPassword), mustChangePassword: true } });
  return { email: i.email, tempPassword };
}

export async function setAdminActive(me: AdminInfo, id: string, active: boolean) {
  if (id === me.adminId && !active) throw badRequest("Você não pode desativar o próprio acesso.");
  if (!active && (await prisma.adminUser.count({ where: { active: true } })) <= 1) throw badRequest("O painel precisa de pelo menos uma pessoa ativa.");
  await prisma.adminUser.update({ where: { id }, data: { active } });
  if (!active) await prisma.adminSession.deleteMany({ where: { adminId: id } });
}

export async function changeAdminPassword(me: AdminInfo, current: string, next: string) {
  const a = await prisma.adminUser.findUnique({ where: { id: me.adminId } });
  if (!a) throw notFound("Pessoa");
  if (!(await verifyPassword(current, a.passwordHash))) throw new AppError(400, "Senha atual incorreta.", "INVALIDO");
  const problem = passwordProblem(next, { email: a.email, name: a.name });
  if (problem) throw badRequest(problem);
  await prisma.adminUser.update({ where: { id: a.id }, data: { passwordHash: await hashPassword(next), mustChangePassword: false } });
  // encerra as outras sessões
  await prisma.adminSession.deleteMany({ where: { adminId: a.id } });
}
