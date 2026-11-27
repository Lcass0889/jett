import "server-only";
import { prisma } from "@/server/db";
import type { SessionInfo } from "@/server/auth/session";
import { can } from "@/server/auth/permissions";
import { getSettings } from "@/server/services/settings";

/** Dados de apoio dos formulários do MailX (sempre escopados à organização da sessão). */
export async function mailxSupport(s: SessionInfo) {
  const [customers, orders, products, settings, stagnant] = await Promise.all([
    prisma.customer.findMany({ where: { organizationId: s.orgId, active: true }, select: { id: true, name: true, email: true, marketingAllowed: true }, orderBy: { name: "asc" } }),
    prisma.order.findMany({ where: { organizationId: s.orgId, status: "CONFIRMED", customerId: { not: null } }, select: { id: true, number: true, customerId: true, confirmedAt: true, totalCents: true }, orderBy: { confirmedAt: "desc" }, take: 500 }),
    prisma.product.findMany({ where: { organizationId: s.orgId }, select: { id: true, sku: true, name: true, baseName: true, priceCents: true, active: true }, orderBy: { sku: "asc" }, take: 2000 }),
    getSettings(s.orgId),
    can(s.role, "inventory:costs") ? prisma.productMetric.findMany({ where: { organizationId: s.orgId, warehouseKey: "ALL", stagnantCapitalCents: { gt: 0 } }, select: { productId: true } }) : [],
  ]);
  return {
    customers,
    orders: orders.map((o) => ({ ...o, confirmedAt: o.confirmedAt?.toISOString() ?? null })),
    products,
    stagnantIds: stagnant.map((x) => x.productId),
    from: `${settings.company.displayName || s.orgName} <${settings.company.email || "contato@exemplo.example"}>`,
    companyName: settings.company.displayName || s.orgName,
  };
}
