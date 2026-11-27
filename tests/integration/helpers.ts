import { randomUUID } from "node:crypto";
import { prisma } from "@/server/db";
import type { Ctx } from "@/server/context";
import { orgSettingsSchema } from "@/server/services/settings";
import { createProduct } from "@/server/services/inventory";
import { createPurchase } from "@/server/services/purchases";
import { addDays, todayKey } from "@/lib/dates";

export const T = todayKey("America/Sao_Paulo");

/**
 * Cria uma organização isolada com usuários dos três papéis, depósito, fornecedor e produtos básicos.
 * Por padrão a loja já está liberada (cortesia); `{ paid: false }` deixa sem assinatura (nasce aguardando pagamento).
 */
export async function makeOrg(label = "Org", opts: { paid?: boolean } = {}) {
  const slug = `${label.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  const org = await prisma.organization.create({ data: { name: `${label} (teste)`, slug, settings: JSON.stringify(orgSettingsSchema.parse({ dataMode: "DEMO" })) } });
  const mkUser = async (role: "ADMIN" | "GESTOR" | "OPERADOR") => {
    const u = await prisma.user.create({ data: { name: `${role} ${slug}`, email: `${role.toLowerCase()}-${slug}@test.local`, passwordHash: "x" } });
    await prisma.membership.create({ data: { organizationId: org.id, userId: u.id, role } });
    return { orgId: org.id, userId: u.id, userName: u.name, role, actorType: "USER", tz: org.timezone } as Ctx;
  };
  const admin = await mkUser("ADMIN");
  const gestor = await mkUser("GESTOR");
  const oper = await mkUser("OPERADOR");
  const wh = await prisma.warehouse.create({ data: { organizationId: org.id, name: "Central", isDefault: true } });
  const wh2 = await prisma.warehouse.create({ data: { organizationId: org.id, name: "Loja" } });
  const sup = await prisma.supplier.create({ data: { organizationId: org.id, name: "Fornecedor Teste" } });
  if (opts.paid !== false) await prisma.subscription.create({ data: { organizationId: org.id, plan: "PROFISSIONAL", status: "CORTESIA", method: "PIX" } });
  return { org, admin, gestor, oper, wh, wh2, sup };
}

export type OrgFx = Awaited<ReturnType<typeof makeOrg>>;

export async function product(fx: OrgFx, sku: string, opts: { price?: number; tracks?: boolean; min?: number; baseName?: string; variant?: string; name?: string } = {}) {
  return createProduct(fx.admin, {
    sku,
    name: opts.name ?? sku,
    baseName: opts.baseName ?? null,
    variant: opts.variant ?? null,
    category: "Teste",
    priceCents: opts.price ?? 10000,
    tracksStock: opts.tracks ?? true,
    minQuantity: opts.min ?? 0,
  });
}

/** Compra recebida há `daysAgo` dias com parcelas opcionais. */
export async function receive(fx: OrgFx, productId: string, qty: number, cost: number, daysAgo: number, inst: { dueIn: number; amount: number; paidDaysAgo?: number }[] = [], warehouseId = fx.wh.id) {
  return createPurchase(fx.admin, {
    supplierId: fx.sup.id,
    warehouseId,
    reference: `REF-${randomUUID().slice(0, 8)}`,
    orderedAt: addDays(T, -daysAgo - 1),
    receivedAt: addDays(T, -daysAgo),
    items: [{ productId, quantity: qty, unitCostCents: cost }],
    installments: inst.map((i) => ({ dueDate: addDays(T, i.dueIn), amountCents: i.amount })),
    payments: inst.flatMap((i, idx) => (i.paidDaysAgo != null ? [{ installmentIndex: idx, paidAt: addDays(T, -i.paidDaysAgo), amountCents: i.amount }] : [])),
  });
}

export const qtyOf = async (productId: string) => (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).quantity;
export const lotsSum = async (productId: string) => (await prisma.inventoryLot.aggregate({ where: { productId }, _sum: { quantityRemaining: true } }))._sum.quantityRemaining ?? 0;
