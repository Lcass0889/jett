import { z } from "zod";
import { prisma, type Db } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { isDateKey, todayKey, type DateKey } from "@/lib/dates";
import { badRequest } from "../errors";
import { DEFAULT_RULES } from "@/lib/rules";

export const inventorySettingsSchema = z.object({
  salesWindowDays: z.union([z.literal(30), z.literal(60), z.literal(90)]).default(30),
  stagnantAgeDays: z.number().int().min(1).max(3650).default(90),
  noSaleDays: z.number().int().min(1).max(3650).default(30),
  excessCoverageDays: z.number().int().min(1).max(3650).default(180),
  highValueLotCents: z.number().int().min(0).default(200_000),
  dueSoonDays: z.number().int().min(0).max(365).default(15),
});

/** Estoque inteligente: folga, quanto cada compra cobre, tempo de chegada sem histórico e início do modo aprendizado. */
export const smartStockSettingsSchema = z.object({
  safetyDays: z.number().int().min(1).max(60).default(7),
  buyForDays: z.number().int().min(7).max(120).default(30),
  defaultLeadDays: z.number().int().min(1).max(90).default(7),
  startedOn: z.string().nullable().default(null),
});

export const crmSettingsSchema = z.object({
  newCustomerDays: z.number().int().min(1).default(30),
  recurringMinOrders: z.number().int().min(2).default(2),
  inactiveDays: z.number().int().min(1).default(90),
  vipMinTotalCents: z.number().int().min(0).default(200_000),
});

export const companySettingsSchema = z.object({
  displayName: z.string().max(120).default(""),
  segment: z.string().max(120).default(""),
  email: z.string().max(120).default(""),
  phone: z.string().max(60).default(""),
  businessHours: z.string().max(200).default("Seg. a sex., 9h às 18h; sáb., 9h às 13h"),
});

export const publicChatSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  greeting: z.string().max(300).default(""),
  // cadastra sozinho como cliente o visitante novo que informar e-mail ou telefone (sem liberar dados de pedidos)
  autoRegister: z.boolean().default(true),
});

/** Política de privacidade da loja (página pública /privacidade/<loja>). A versão sobe a cada publicação. */
export const privacySettingsSchema = z.object({
  controllerName: z.string().max(160).default(""),
  dpoName: z.string().max(120).default(""),
  dpoEmail: z.string().max(160).default(""),
  retentionMonths: z.number().int().min(6).max(120).default(24),
  version: z.number().int().min(2).default(2),
  publishedAt: z.string().nullable().default(null),
});

export const orgSettingsSchema = z.object({
  dataMode: z.enum(["DEMO", "PILOTO", "REAL"]).default("DEMO"),
  // conta de demonstração pública (npm run demo:account): dados fictícios, sem e-mail real, sem trocar senha/equipe/plano.
  // Só o script liga; a tela de configurações não altera.
  demoAccount: z.boolean().default(false),
  referenceDate: z.string().nullable().default(null),
  company: companySettingsSchema.prefault({}),
  publicChat: publicChatSettingsSchema.prefault({}),
  inventory: inventorySettingsSchema.prefault({}),
  smartStock: smartStockSettingsSchema.prefault({}),
  crm: crmSettingsSchema.prefault({}),
  privacy: privacySettingsSchema.prefault({}),
  // agentes da loja: validado à parte (src/lib/agents.ts) para um bloco inválido não derrubar as outras configurações
  agents: z.unknown().optional(),
  metrics: z
    .object({ refKey: z.string().nullable().default(null), paramsHash: z.string().nullable().default(null), computedAt: z.string().nullable().default(null) })
    .prefault({}),
});

export type OrgSettings = z.infer<typeof orgSettingsSchema>;
export type InventorySettings = z.infer<typeof inventorySettingsSchema>;

export function parseSettings(raw: string | null | undefined): OrgSettings {
  let obj: unknown = {};
  try {
    obj = raw ? JSON.parse(raw) : {};
  } catch {
    obj = {};
  }
  const r = orgSettingsSchema.safeParse(obj);
  return r.success ? r.data : orgSettingsSchema.parse({});
}

export async function getOrg(orgId: string, db: Db = prisma) {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId } });
  return { ...org, parsed: parseSettings(org.settings) };
}

export async function getSettings(orgId: string, db: Db = prisma): Promise<OrgSettings> {
  return (await getOrg(orgId, db)).parsed;
}

/** Data de referência dos cálculos: configurada ou hoje no fuso da organização. */
export async function getReferenceDate(orgId: string, db: Db = prisma): Promise<DateKey> {
  const org = await getOrg(orgId, db);
  const ref = org.parsed.referenceDate;
  return ref && isDateKey(ref) ? ref : todayKey(org.timezone);
}

type SettingsPatch = Partial<Pick<OrgSettings, "company" | "inventory" | "crm" | "referenceDate" | "dataMode">> & { publicChat?: Partial<OrgSettings["publicChat"]> };

export async function updateSettings(ctx: Ctx, patch: SettingsPatch) {
  assertCan(ctx, "settings:write");
  if (patch.referenceDate !== undefined && patch.referenceDate !== null && !isDateKey(patch.referenceDate)) {
    throw badRequest("Data de referência inválida (use AAAA-MM-DD).");
  }
  const current = await getSettings(ctx.orgId);
  const next = orgSettingsSchema.parse({
    ...current,
    ...patch,
    demoAccount: current.demoAccount,
    dataMode: current.demoAccount ? "DEMO" : (patch.dataMode ?? current.dataMode),
    company: { ...current.company, ...(patch.company ?? {}) },
    publicChat: { ...current.publicChat, ...(patch.publicChat ?? {}) },
    inventory: { ...current.inventory, ...(patch.inventory ?? {}) },
    crm: { ...current.crm, ...(patch.crm ?? {}) },
    metrics: { ...current.metrics, paramsHash: null }, // força recálculo dos indicadores
  });
  await prisma.organization.update({ where: { id: ctx.orgId }, data: { settings: JSON.stringify(next) } });
  await audit(prisma, ctx, "configuracoes.atualizar", "Organization", ctx.orgId, { campos: Object.keys(patch) });
  return next;
}

/** Atualização interna (sistema) do bloco de métricas, sem auditoria. */
export async function writeMetricsState(orgId: string, metrics: OrgSettings["metrics"], db: Db = prisma) {
  const current = await getSettings(orgId, db);
  await db.organization.update({ where: { id: orgId }, data: { settings: JSON.stringify({ ...current, metrics }) } });
}

// ---------------- Regras da IA / comerciais (AiRule) ----------------

export { DEFAULT_RULES };

export async function getRules(orgId: string, db: Db = prisma): Promise<Record<string, string>> {
  const rows = await db.aiRule.findMany({ where: { organizationId: orgId, active: true } });
  const out: Record<string, string> = {};
  for (const [k, d] of Object.entries(DEFAULT_RULES)) out[k] = d.value;
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function setRule(ctx: Ctx, key: string, value: string) {
  assertCan(ctx, "rules:write", "Somente administradores podem alterar regras da IA e políticas comerciais.");
  if (!(key in DEFAULT_RULES)) throw badRequest("Regra desconhecida.");
  if (value.length > 500) throw badRequest("Valor muito longo.");
  if (key.startsWith("sales.maxDiscountPct")) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 50) throw badRequest("Percentual de desconto deve estar entre 0 e 50.");
  }
  const before = await prisma.aiRule.findUnique({ where: { organizationId_key: { organizationId: ctx.orgId, key } } });
  const row = await prisma.aiRule.upsert({
    where: { organizationId_key: { organizationId: ctx.orgId, key } },
    create: { organizationId: ctx.orgId, key, value },
    update: { value, active: true },
  });
  await audit(prisma, ctx, "regra.alterar", "AiRule", row.id, { key, antes: before?.value ?? DEFAULT_RULES[key].value, depois: value });
  return row;
}

export async function maxDiscountPct(orgId: string, role: string | null, db: Db = prisma): Promise<number> {
  const rules = await getRules(orgId, db);
  const v = Number(rules[`sales.maxDiscountPct.${role ?? "OPERADOR"}`] ?? "0");
  return Number.isFinite(v) ? v : 0;
}
