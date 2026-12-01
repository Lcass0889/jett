/**
 * Núcleo das automações: configuração por loja, histórico (com trava contra repetição), envio de mensagens
 * conforme o modo e e-mail interno para a gestão. As regras de cada automação ficam em `run.ts`.
 *
 * Modos das mensagens para clientes:
 * - RASCUNHO: cada mensagem vira e-mail em Aprovações; aprovado, sai na hora.
 * - REGRA: a gestão aprovou o texto uma vez; o e-mail sai (ou é agendado) já aprovado, com "texto aprovado por X".
 * Desconto, cupom e porcentagem nunca vão no automático; lembrete de parcela atrasada vai sempre para aprovação.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, systemCtx, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest } from "../errors";
import { getOrg } from "../services/settings";
import { getMailAdapterForOrg } from "../mail/adapter";
import { formatBRL } from "@/lib/money";
import { AUTO_DEFAULT_MODE, AUTO_DEFAULT_PARAM, AUTO_META, AUTO_ORDER, AUTO_TEXTS, MODE_INFO, blockedForAuto, fillAuto, type AutoConfig, type AutoId, type AutoMode, type AutoOutcome, type AutoStep } from "@/lib/automations";
import { platformEnv } from "@/server/platform/env";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const DAY = 86_400_000;

// ------------------------------------------------------------------ configuração

const parseSteps = (raw: string, id: AutoId): AutoStep[] => {
  try {
    const v = JSON.parse(raw) as AutoStep[];
    if (Array.isArray(v) && v.length) return v;
  } catch {}
  return structuredClone(AUTO_TEXTS[id] ?? []);
};

export async function automationConfigs(orgId: string): Promise<Record<AutoId, AutoConfig>> {
  const rows = await prisma.automationConfig.findMany({ where: { organizationId: orgId } });
  const by = new Map(rows.map((r) => [r.key, r]));
  return Object.fromEntries(
    AUTO_ORDER.map((id) => {
      const r = by.get(id);
      const mode = r && AUTO_META[id].modes.includes(r.mode as AutoMode) ? (r.mode as AutoMode) : AUTO_DEFAULT_MODE[id];
      return [id, { mode, param: r?.param ?? AUTO_DEFAULT_PARAM[id], steps: r ? parseSteps(r.steps, id) : structuredClone(AUTO_TEXTS[id] ?? []), approvedAt: r?.textApprovedAt?.toISOString() ?? null, approvedBy: r?.textApprovedBy ?? null }];
    }),
  ) as Record<AutoId, AutoConfig>;
}

export async function automationConfig(orgId: string, id: AutoId) {
  return (await automationConfigs(orgId))[id];
}

export const isOn = (c: AutoConfig) => c.mode !== "DESLIGADA";

async function saveConfig(orgId: string, id: AutoId, patch: Partial<{ mode: string; param: number; steps: string; textApprovedAt: Date | null; textApprovedById: string | null; textApprovedBy: string | null }>) {
  const cur = await automationConfig(orgId, id);
  await prisma.automationConfig.upsert({
    where: { organizationId_key: { organizationId: orgId, key: id } },
    create: { organizationId: orgId, key: id, mode: cur.mode, param: cur.param, steps: JSON.stringify(cur.steps), ...patch },
    update: patch,
  });
}

export async function setAutomationMode(ctx: Ctx, id: AutoId, mode: AutoMode) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador liga ou desliga automações.");
  const meta = AUTO_META[id];
  if (!meta.modes.includes(mode)) throw badRequest("Modo indisponível para esta automação.");
  const c = await automationConfig(ctx.orgId, id);
  if (mode === "REGRA" && !c.approvedAt) throw badRequest("Aprove o texto das mensagens antes de ligar o envio automático.");
  await saveConfig(ctx.orgId, id, { mode });
  await audit(prisma, ctx, "automacao.modo", "Automation", id, { automacao: meta.name, modo: MODE_INFO[mode].label });
  return `${meta.name}: ${MODE_INFO[mode].label.toLowerCase()}.`;
}

export async function setAutomationParam(ctx: Ctx, id: AutoId, value: number) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador altera automações.");
  const meta = AUTO_META[id];
  if (!meta.param?.options.some((o) => o.value === value)) throw badRequest("Valor inválido.");
  await saveConfig(ctx.orgId, id, { param: value });
  // os avisos de estoque usam o mesmo ajuste do estoque inteligente
  if (id === "ESTOQUE_ACABANDO") {
    const { updateSmartSettings } = await import("../services/smart-stock");
    await updateSmartSettings(ctx, { safetyDays: value });
  }
  if (id === "ESTOQUE_PARADO") {
    const { updateSettings } = await import("../services/settings");
    await updateSettings(ctx, { inventory: { noSaleDays: value } } as never);
  }
  await audit(prisma, ctx, "automacao.ajuste", "Automation", id, { automacao: meta.name, ajuste: meta.param.options.find((o) => o.value === value)?.label ?? value });
  return "Ajuste salvo.";
}

/** Salvar texto novo retira a aprovação; se estava automática, volta para rascunho até aprovarem de novo. */
export async function saveAutomationSteps(ctx: Ctx, id: AutoId, steps: AutoStep[]) {
  assertCan(ctx, "settings:write", "Somente gestor ou administrador altera automações.");
  const meta = AUTO_META[id];
  const expected = (AUTO_TEXTS[id] ?? []).length;
  if (!expected) throw badRequest("Esta automação não tem textos.");
  if (!Array.isArray(steps) || steps.length !== expected) throw badRequest("Quantidade de mensagens inválida.");
  const clean = steps.map((x) => ({ subject: String(x.subject ?? "").trim().slice(0, 160), body: String(x.body ?? "").trim().slice(0, 4000) }));
  if (clean.some((x) => x.subject.length < 3 || x.body.length < 10)) throw badRequest("Cada mensagem precisa de assunto e texto.");
  const c = await automationConfig(ctx.orgId, id);
  if (JSON.stringify(clean) === JSON.stringify(c.steps)) return "Nada mudou.";
  const downgraded = c.mode === "REGRA";
  await saveConfig(ctx.orgId, id, { steps: JSON.stringify(clean), textApprovedAt: null, textApprovedById: null, textApprovedBy: null, ...(downgraded ? { mode: "RASCUNHO" } : {}) });
  await audit(prisma, ctx, "automacao.texto", "Automation", id, { automacao: meta.name, voltouParaRascunho: downgraded });
  return downgraded ? "Texto salvo. A automação voltou para rascunho até alguém aprovar o texto novo." : "Texto salvo.";
}

export async function approveAutomationText(ctx: Ctx, id: AutoId) {
  assertCan(ctx, "mail:approve", "Somente gestor ou administrador aprova o texto de uma automação.");
  const c = await automationConfig(ctx.orgId, id);
  if (!c.steps.length) throw badRequest("Esta automação não tem textos.");
  if (blockedForAuto(id, c.steps)) throw badRequest("Mensagens com desconto, cupom ou porcentagem não podem sair sozinhas. Tire a oferta do texto: desconto é sempre decidido por uma pessoa.");
  await saveConfig(ctx.orgId, id, { textApprovedAt: new Date(), textApprovedById: ctx.userId, textApprovedBy: ctx.userName ?? "Gestão" });
  await audit(prisma, ctx, "automacao.aprovar_texto", "Automation", id, { automacao: AUTO_META[id].name });
  return "Texto aprovado. Agora dá para ligar o modo automático.";
}

export async function resetAutomationSteps(ctx: Ctx, id: AutoId) {
  return saveAutomationSteps(ctx, id, structuredClone(AUTO_TEXTS[id] ?? []));
}

// ------------------------------------------------------------------ histórico

export type RunInput = { key: AutoId; outcome: AutoOutcome; detail: string; href?: string | null; customerId?: string | null; emailDraftId?: string | null; refKey?: string | null };

/** Registra o que aconteceu. Com refKey repetida, não registra de novo e devolve null. */
export async function addRun(orgId: string, r: RunInput) {
  try {
    return await prisma.automationRun.create({ data: { organizationId: orgId, key: r.key, outcome: r.outcome, detail: r.detail.slice(0, 600), href: r.href ?? null, customerId: r.customerId ?? null, emailDraftId: r.emailDraftId ?? null, refKey: r.refKey ? r.refKey.slice(0, 190) : null } });
  } catch (e) {
    if (isUnique(e)) return null;
    throw e;
  }
}

export const alreadyRan = async (orgId: string, refKey: string) => (await prisma.automationRun.count({ where: { organizationId: orgId, refKey: refKey.slice(0, 190) } })) > 0;

/** Vendas que vieram depois de uma mensagem: compra confirmada do mesmo cliente em até 7 dias após o envio. */
async function attributedRevenue(orgId: string, since: Date) {
  const runs = await prisma.automationRun.findMany({ where: { organizationId: orgId, outcome: "ENVIADO", customerId: { not: null }, createdAt: { gte: since } }, select: { id: true, key: true, customerId: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  if (!runs.length) return { byRun: new Map<string, number>(), byKey: new Map<string, number>(), total: 0 };
  const orders = await prisma.order.findMany({ where: { organizationId: orgId, status: "CONFIRMED", customerId: { in: [...new Set(runs.map((r) => r.customerId!))] }, confirmedAt: { gte: since } }, select: { customerId: true, confirmedAt: true, totalCents: true } });
  const byRun = new Map<string, number>();
  for (const o of orders) {
    // a compra conta para a última mensagem que veio antes dela (no máximo 7 dias antes)
    const run = [...runs].reverse().find((r) => r.customerId === o.customerId && r.key !== "PARCELA" && r.createdAt <= o.confirmedAt! && o.confirmedAt!.getTime() - r.createdAt.getTime() <= 7 * DAY);
    if (run) byRun.set(run.id, (byRun.get(run.id) ?? 0) + o.totalCents);
  }
  const byKey = new Map<string, number>();
  for (const r of runs) if (byRun.has(r.id)) byKey.set(r.key, (byKey.get(r.key) ?? 0) + byRun.get(r.id)!);
  return { byRun, byKey, total: [...byRun.values()].reduce((a, b) => a + b, 0) };
}

/** Dados da aba Automações. */
export async function automationsPage(ctx: Ctx, opts: { key?: AutoId | null } = {}) {
  assertCan(ctx, "reports:read");
  const since = new Date(Date.now() - 30 * DAY);
  const [config, recent, history, openIssues, revenue] = await Promise.all([
    automationConfigs(ctx.orgId),
    prisma.automationRun.findMany({ where: { organizationId: ctx.orgId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" } }),
    prisma.automationRun.findMany({ where: { organizationId: ctx.orgId, ...(opts.key ? { key: opts.key } : {}) }, orderBy: { createdAt: "desc" }, take: 200 }),
    openSyncIssues(ctx.orgId),
    attributedRevenue(ctx.orgId, new Date(Date.now() - 37 * DAY)),
  ]);
  const draftIds = recent.filter((r) => r.outcome === "RASCUNHO" && r.emailDraftId).map((r) => r.emailDraftId!);
  const waiting = draftIds.length ? await prisma.emailDraft.count({ where: { id: { in: draftIds }, state: "AGUARDANDO_APROVACAO" } }) : 0;
  const stats = Object.fromEntries(
    AUTO_ORDER.map((id) => {
      const rs = recent.filter((r) => r.key === id);
      return [id, { sent: rs.filter((r) => r.outcome === "ENVIADO").length, alerts: rs.filter((r) => r.outcome === "ALERTA").length, lastAt: rs[0]?.createdAt.toISOString() ?? null, revenueCents: revenue.byKey.get(id) ?? 0 }];
    }),
  ) as Record<AutoId, { sent: number; alerts: number; lastAt: string | null; revenueCents: number }>;
  return {
    config,
    stats,
    summary: { on: AUTO_ORDER.filter((id) => isOn(config[id])).length, sent: recent.filter((r) => r.outcome === "ENVIADO").length, waiting, revenueCents: revenue.total },
    runs: history.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), key: r.key as AutoId, outcome: r.outcome as AutoOutcome, detail: r.detail, href: r.href, revenueCents: revenue.byRun.get(r.id) ?? 0 })),
    issues: openIssues.map((i) => ({ id: i.id, at: i.createdAt.toISOString(), detail: i.detail })),
    canEdit: ["ADMIN", "GESTOR"].includes(ctx.role ?? ""),
  };
}
export type AutomationsPage = Awaited<ReturnType<typeof automationsPage>>;

export async function openSyncIssues(orgId: string) {
  return prisma.automationRun.findMany({ where: { organizationId: orgId, key: "SYNC_FALHA", outcome: "ALERTA", resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 20 });
}

// ------------------------------------------------------------------ e-mail para a gestão

/** E-mail interno (não é marketing): administradores e gestores ativos da loja. */
export async function mailManagers(orgId: string, subject: string, body: string) {
  const [org, members] = await Promise.all([
    getOrg(orgId),
    prisma.membership.findMany({ where: { organizationId: orgId, role: { in: ["ADMIN", "GESTOR"] }, active: true, user: { active: true } }, include: { user: { select: { email: true, name: true } } } }),
  ]);
  const to = [...new Set(members.map((m) => m.user.email))];
  if (!to.length) return { to: [] as string[], names: [] as string[] };
  const adapter = getMailAdapterForOrg(org.parsed.demoAccount);
  const link = platformEnv("APP_URL") ?? "";
  for (const email of to) {
    try {
      await adapter.send({ to: email, subject, body: `${body}${link ? `\n\nAbrir o Jett: ${link}` : ""}\n\nEquipe Jett`, fromName: "Jett" });
    } catch (e) {
      console.error("[automação] e-mail para a gestão não saiu", e);
    }
  }
  return { to, names: members.map((m) => m.user.name.split(" ")[0]) };
}

// ------------------------------------------------------------------ mensagem para cliente

export type DeliverInput = {
  key: AutoId;
  step: number;
  customerId: string;
  vars: Record<string, string>;
  marketing: boolean;
  orderId?: string | null;
  emailType?: string;
  /** Trava para não criar o mesmo e-mail duas vezes (ex.: carrinho X, mensagem 1). */
  eventKey: string;
};

/**
 * Cria o e-mail da mensagem conforme o modo: em Aprovações (RASCUNHO, ou passos que sempre vão para aprovar)
 * ou já aprovado pela regra e enviado (REGRA). Revalida a permissão de marketing aqui e no envio.
 */
export async function deliver(orgId: string, tz: string, cfg: AutoConfig, i: DeliverInput): Promise<{ outcome: AutoOutcome; emailDraftId: string | null; note: string }> {
  const { createEmailDraftTx, sendEmail, submitEmail } = await import("../services/mailx");
  const meta = AUTO_META[i.key];
  const t = cfg.steps[i.step];
  if (!t) return { outcome: "IGNORADO", emailDraftId: null, note: "mensagem não configurada" };
  const cust = await prisma.customer.findFirst({ where: { id: i.customerId, organizationId: orgId } });
  if (!cust?.email || !cust.active) return { outcome: "IGNORADO", emailDraftId: null, note: "cliente sem e-mail" };
  if (i.marketing && !cust.marketingAllowed) return { outcome: "IGNORADO", emailDraftId: null, note: "cliente não aceitou receber novidades" };
  const automatic = cfg.mode === "REGRA" && !!cfg.approvedAt && !meta.alwaysDraft?.includes(i.step);
  const sys: Ctx = { ...systemCtx(orgId, tz), userName: "Automação" };
  const draft = await prisma.$transaction((tx) =>
    createEmailDraftTx(tx, sys, { customerId: cust.id, orderId: i.orderId ?? null, type: i.emailType ?? "ACOMPANHAMENTO", subject: fillAuto(t.subject, i.vars), body: fillAuto(t.body, i.vars), marketing: i.marketing, eventKey: `auto:${i.eventKey}`.slice(0, 190) }),
  );
  if (draft.state !== "RASCUNHO") return { outcome: draft.state === "ENVIADO" ? "ENVIADO" : "RASCUNHO", emailDraftId: draft.id, note: "já criado antes" };
  if (!automatic) {
    await submitEmail(sys, draft.id);
    return { outcome: "RASCUNHO", emailDraftId: draft.id, note: "ficou em Aprovações para a equipe revisar" };
  }
  const cfgRow = await prisma.automationConfig.findUnique({ where: { organizationId_key: { organizationId: orgId, key: i.key } }, select: { textApprovedById: true } });
  await prisma.emailDraft.update({ where: { id: draft.id }, data: { state: "APROVADO", approvedVersion: draft.version, approvedById: cfgRow?.textApprovedById ?? null, approvedAt: new Date() } });
  try {
    const r = await sendEmail(sys, draft.id);
    return { outcome: "ENVIADO", emailDraftId: draft.id, note: r.dispatch?.mode === "SIMULATION" ? "enviada (simulação: nenhum e-mail real saiu)" : "enviada" };
  } catch (e) {
    return { outcome: "IGNORADO", emailDraftId: draft.id, note: `não saiu: ${e instanceof Error ? e.message : "falha no envio"}` };
  }
}

// ------------------------------------------------------------------ variáveis dos textos

export async function textVars(orgId: string, extra: Record<string, string>) {
  const org = await getOrg(orgId);
  const co = org.parsed.company;
  const top = await prisma.orderItem.groupBy({
    by: ["productId", "nameSnapshot"],
    where: { order: { organizationId: orgId, status: "CONFIRMED", confirmedAt: { gte: new Date(Date.now() - 30 * DAY) } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: 3,
  });
  const prices = new Map((await prisma.product.findMany({ where: { id: { in: top.map((t) => t.productId) } }, select: { id: true, priceCents: true } })).map((p) => [p.id, p.priceCents]));
  const store = await prisma.storeConnection.findUnique({ where: { organizationId: orgId }, select: { storeUrl: true } });
  return {
    loja: co.displayName || org.name,
    horario: co.businessHours || "segunda a sábado",
    maisVendidos: top.map((t) => `• ${t.nameSnapshot}${prices.has(t.productId) ? ` (${formatBRL(prices.get(t.productId)!)})` : ""}`).join("\n") || "• Confira as novidades na loja.",
    link: store?.storeUrl ?? "",
    ...extra,
  };
}

export const firstName = (n: string) => n.split(" ")[0];
export const brDate = (k: string) => k.split("-").reverse().join("/");

/** Prévias da página de uma automação: exemplo para os textos, resumo do dia, avisos de estoque. */
export async function automationPreview(ctx: Ctx, id: AutoId) {
  assertCan(ctx, "reports:read");
  const [cust, prod] = await Promise.all([
    prisma.customer.findFirst({ where: { organizationId: ctx.orgId, email: { not: null }, active: true }, select: { name: true }, orderBy: { createdAt: "asc" } }),
    prisma.product.findFirst({ where: { organizationId: ctx.orgId, active: true, tracksStock: true }, select: { name: true, priceCents: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const { addDays, todayKey } = await import("@/lib/dates");
  const vars = await textVars(ctx.orgId, {
    nome: cust ? firstName(cust.name) : "Mariana",
    produto: prod?.name ?? "Tênis de corrida",
    valor: formatBRL(id === "PARCELA" ? 45000 : (prod?.priceCents ?? 19990)),
    pedido: "#1052",
    vencimento: brDate(addDays(todayKey(ctx.tz), 3)),
  });
  if (!vars.link) vars.link = "https://sualoja.com.br/carrinho";
  const run = await import("./run");
  const digest = id === "RESUMO_DIARIO" ? await run.dailyDigest(ctx.orgId) : null;
  let stock: { subject: string; lines: { text: string; href: string; tone?: "danger" | "warning" }[]; to: string[] } | null = null;
  if (id === "ESTOQUE_ACABANDO" || id === "ESTOQUE_PARADO") {
    const { smartStockPage } = await import("../services/smart-stock");
    const page = await smartStockPage({ ...ctx, actorType: "SYSTEM" });
    const g = page.groups;
    const to = (await prisma.membership.findMany({ where: { organizationId: ctx.orgId, role: { in: ["ADMIN", "GESTOR"] }, active: true, user: { active: true } }, include: { user: { select: { email: true } } } })).map((m) => m.user.email);
    if (id === "ESTOQUE_ACABANDO") {
      const urgent = [...g.out, ...g.now];
      stock = { subject: urgent.length ? `${urgent.length === 1 ? "1 produto precisa" : `${urgent.length} produtos precisam`} de compra` : "Nada urgente agora", lines: urgent.slice(0, 10).map((r) => ({ text: `${r.status === "ACABOU" ? `Acabou: ${r.product.name}` : `Vai faltar: ${r.product.name}`}. ${r.why} Sugestão de compra: ${r.suggestQty} un.`, href: `/inventario?tab=avisos&p=${r.product.id}`, tone: "danger" as const })), to };
    } else {
      stock = { subject: g.stuck.length ? `${g.stuck.length === 1 ? "1 produto empacado" : `${g.stuck.length} produtos empacados`}${g.stuckCents ? `: ${formatBRL(g.stuckCents)} parados` : ""}` : "Nenhum produto empacado", lines: g.stuck.slice(0, 10).map((r) => ({ text: `${r.product.name}: ${r.why}`, href: `/inventario?tab=avisos&p=${r.product.id}`, tone: "warning" as const })), to };
    }
  }
  return { vars, digest, stock };
}
export type AutomationPreview = Awaited<ReturnType<typeof automationPreview>>;
