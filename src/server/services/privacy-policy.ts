/**
 * Política de privacidade da loja (texto público em /privacidade/<loja>) e registro de consentimentos.
 * A loja informa quem é o controlador, o encarregado (DPO) e por quanto tempo guarda os dados; cada publicação
 * sobe a versão, que fica gravada em cada aceite (chat do site) e em cada mudança de permissão de marketing.
 */
import { z } from "zod";
import { prisma, type Db } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest } from "../errors";
import { getOrg, getSettings } from "./settings";

export const policyVersionLabel = (v: number) => `privacidade-v${v}`;

export async function currentPolicyVersion(orgId: string, db: Db = prisma) {
  return policyVersionLabel((await getSettings(orgId, db)).privacy.version);
}

export const policyInput = z.object({
  controllerName: z.string().trim().max(160).optional(),
  dpoName: z.string().trim().max(120).optional(),
  dpoEmail: z.string().trim().toLowerCase().max(160).refine((v) => !v || z.email().safeParse(v).success, "E-mail do encarregado inválido.").optional(),
  retentionMonths: z.number().int().min(6, "Guarda de dados: entre 6 e 120 meses.").max(120, "Guarda de dados: entre 6 e 120 meses.").optional(),
});

async function writePrivacy(orgId: string, next: Record<string, unknown>) {
  const org = await getOrg(orgId);
  await prisma.organization.update({ where: { id: orgId }, data: { settings: JSON.stringify({ ...org.parsed, privacy: { ...org.parsed.privacy, ...next } }) } });
}

export async function savePrivacyPolicy(ctx: Ctx, raw: z.input<typeof policyInput>) {
  assertCan(ctx, "privacy:manage", "Somente gestores e administradores alteram a política de privacidade.");
  const i = policyInput.parse(raw);
  await writePrivacy(ctx.orgId, Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)));
  await audit(prisma, ctx, "privacidade.configurar", "Organization", ctx.orgId, { campos: Object.keys(i) });
  return "Dados da política salvos. Publique para valer na página pública.";
}

/** Publica (a primeira publicação mantém a versão; as seguintes sobem um número). */
export async function publishPrivacyPolicy(ctx: Ctx) {
  assertCan(ctx, "privacy:manage", "Somente gestores e administradores publicam a política de privacidade.");
  const p = (await getSettings(ctx.orgId)).privacy;
  if (!p.controllerName.trim() || !p.dpoName.trim() || !p.dpoEmail.trim()) throw badRequest("Preencha a empresa responsável, o nome do encarregado e o e-mail de contato antes de publicar.");
  const version = p.publishedAt ? p.version + 1 : p.version;
  await writePrivacy(ctx.orgId, { version, publishedAt: new Date().toISOString() });
  await audit(prisma, ctx, "privacidade.publicar", "Organization", ctx.orgId, { versao: policyVersionLabel(version) });
  return `Política publicada (versão ${version}). Os próximos aceites ficam registrados com esta versão.`;
}

export type ConsentKind = "AVISO_PRIVACIDADE" | "MARKETING_SIM" | "MARKETING_NAO";
export type ConsentSource = "CHAT_SITE" | "DESCADASTRO" | "CRM" | "PEDIDO_PRIVACIDADE";

/** Grava um consentimento com a versão atual da política. Nunca derruba quem chamou. */
export async function recordConsent(db: Db, orgId: string, c: { customerId?: string | null; email?: string | null; kind: ConsentKind; source: ConsentSource }) {
  try {
    await db.consentRecord.create({ data: { organizationId: orgId, customerId: c.customerId ?? null, email: c.email ?? null, kind: c.kind, source: c.source, policyVersion: await currentPolicyVersion(orgId, db) } });
  } catch (e) {
    console.error("[privacidade] consentimento não registrado", e);
  }
}

export async function listConsents(ctx: Ctx) {
  assertCan(ctx, "privacy:manage");
  const rows = await prisma.consentRecord.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 200 });
  const ids = [...new Set(rows.map((r) => r.customerId).filter(Boolean))] as string[];
  const names = new Map((await prisma.customer.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  return rows.map((r) => ({ ...r, customerName: r.customerId ? names.get(r.customerId) ?? null : null }));
}
