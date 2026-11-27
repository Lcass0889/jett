import { z } from "zod";
import { prisma } from "../db";
import { getSettings } from "./settings";
import { normalize } from "@/lib/ai-intents";

export const segmentSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("INTERESSE_PRODUTO"), productId: z.string().min(1, "Selecione o produto") }),
  z.object({ type: z.literal("INATIVOS"), days: z.number().int().min(1).max(3650).default(90) }),
  z.object({ type: z.literal("TAG"), tag: z.enum(["Novo", "Recorrente", "Inativo", "VIP"]) }),
  z.object({ type: z.literal("TODOS_COM_PERMISSAO") }),
]);
export type Segment = z.infer<typeof segmentSchema>;

export type CustomerAgg = { id: string; orders: number; totalCents: number; lastPurchase: Date | null };

/** Agregados de compras confirmadas por cliente (uma consulta agrupada; sem N+1). */
export async function customerAggregates(orgId: string, customerIds?: string[]) {
  const rows = await prisma.order.groupBy({
    by: ["customerId"],
    where: { organizationId: orgId, status: "CONFIRMED", customerId: customerIds ? { in: customerIds } : { not: null } },
    _count: { _all: true },
    _sum: { totalCents: true },
    _max: { confirmedAt: true },
  });
  const returns = await prisma.$queryRaw<{ customerId: string; cents: number }[]>`
    SELECT o."customerId" AS "customerId", COALESCE(SUM(r."revenueCents"),0) AS cents FROM "ReturnRecord" r JOIN "Order" o ON o.id = r."orderId"
    WHERE r."organizationId" = ${orgId} GROUP BY o."customerId"`;
  const ret = new Map(returns.map((r) => [r.customerId, Number(r.cents)]));
  const map = new Map<string, CustomerAgg>();
  for (const r of rows)
    if (r.customerId) map.set(r.customerId, { id: r.customerId, orders: r._count._all, totalCents: (r._sum.totalCents ?? 0) - (ret.get(r.customerId) ?? 0), lastPurchase: r._max.confirmedAt });
  return map;
}

/** Etiquetas documentadas: VIP (manual ou total ≥ limite), Recorrente (≥ N compras), Novo (≤ 1 compra e cadastro recente), Inativo (sem compra há mais de N dias). */
export function computeTags(
  c: { createdAt: Date; manualTags: string },
  agg: CustomerAgg | undefined,
  crm: { newCustomerDays: number; recurringMinOrders: number; inactiveDays: number; vipMinTotalCents: number },
  now = new Date(),
) {
  const tags: string[] = [];
  const day = 86_400_000;
  const orders = agg?.orders ?? 0;
  const total = agg?.totalCents ?? 0;
  if (c.manualTags.split(",").map((t) => t.trim()).includes("VIP") || total >= crm.vipMinTotalCents) tags.push("VIP");
  if (orders >= crm.recurringMinOrders) tags.push("Recorrente");
  if (orders <= 1 && now.getTime() - c.createdAt.getTime() <= crm.newCustomerDays * day) tags.push("Novo");
  const last = agg?.lastPurchase ?? null;
  if ((last && now.getTime() - last.getTime() > crm.inactiveDays * day) || (!last && now.getTime() - c.createdAt.getTime() > crm.inactiveDays * day)) tags.push("Inativo");
  return tags;
}

/** Clientes de um segmento (sem filtrar consentimento — o chamador decide elegibilidade). Não infere atributos sensíveis. */
export async function segmentCustomers(orgId: string, seg: Segment) {
  const customers = await prisma.customer.findMany({ where: { organizationId: orgId, active: true }, orderBy: { name: "asc" } });
  if (seg.type === "TODOS_COM_PERMISSAO") return customers;
  const settings = await getSettings(orgId);
  const aggs = await customerAggregates(orgId);
  if (seg.type === "TAG") return customers.filter((c) => computeTags(c, aggs.get(c.id), settings.crm).includes(seg.tag));
  if (seg.type === "INATIVOS") {
    const limit = Date.now() - seg.days * 86_400_000;
    return customers.filter((c) => {
      const last = aggs.get(c.id)?.lastPurchase;
      return last ? last.getTime() < limit : c.createdAt.getTime() < limit;
    });
  }
  // interesse em produto: compras na mesma linha/categoria ou conversas que mencionam o produto
  const p = await prisma.product.findFirst({ where: { id: seg.productId, organizationId: orgId } });
  if (!p) return [];
  const related = await prisma.product.findMany({
    where: { organizationId: orgId, OR: [{ category: p.category }, ...(p.baseName ? [{ baseName: p.baseName }] : [])] },
    select: { id: true },
  });
  const buyers = await prisma.order.findMany({
    where: { organizationId: orgId, status: "CONFIRMED", customerId: { not: null }, items: { some: { productId: { in: related.map((r) => r.id) } } } },
    select: { customerId: true },
    distinct: ["customerId"],
  });
  const ids = new Set(buyers.map((b) => b.customerId!));
  // palavra original (com acentos), pois a busca no banco compara o texto armazenado
  const word = (p.baseName ?? p.name).toLowerCase().split(/\s+/).find((w) => normalize(w).length >= 4);
  if (word) {
    const msgs = await prisma.message.findMany({
      where: { authorType: "CUSTOMER", conversation: { organizationId: orgId, customerId: { not: null } }, content: { contains: word, mode: "insensitive" } },
      select: { conversation: { select: { customerId: true } } },
      take: 500,
    });
    msgs.forEach((m) => m.conversation.customerId && ids.add(m.conversation.customerId));
  }
  return customers.filter((c) => ids.has(c.id));
}
