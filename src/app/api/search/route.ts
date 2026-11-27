import { prisma } from "@/server/db";
import { route } from "@/server/http";
import { can } from "@/server/auth/permissions";
import { formatBRL } from "@/lib/money";
import { ORDER_STATUS_LABEL } from "@/lib/constants";

/** Busca global restrita à organização da sessão. */
export const GET = route(async ({ req, session }) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return [];
  const org = session.orgId;
  const num = Number(q.replace(/\D/g, ""));
  const [customers, products, orders] = await Promise.all([
    can(session.role, "crm:write") ? prisma.customer.findMany({ where: { organizationId: org, OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q.toLowerCase(), mode: "insensitive" } }, { companyName: { contains: q, mode: "insensitive" } }] }, take: 5 }) : [],
    prisma.product.findMany({ where: { organizationId: org, OR: [{ sku: { contains: q.toUpperCase(), mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] }, take: 6 }),
    prisma.order.findMany({ where: { organizationId: org, OR: [...(num ? [{ number: num }] : []), { customer: { name: { contains: q, mode: "insensitive" } } }] }, include: { customer: true }, take: 5, orderBy: { createdAt: "desc" } }),
  ]);
  return [
    ...customers.map((c) => ({ group: "Cliente", label: c.name, sub: c.email ?? undefined, href: `/crm/clientes/${c.id}` })),
    ...products.map((p) => ({ group: "Produto", label: `${p.sku} — ${p.name}`, sub: p.tracksStock ? `Saldo ${p.quantity}` : "Serviço", href: `/inventario/sku/${p.id}` })),
    ...orders.map((o) => ({ group: "Pedido", label: `Pedido #${o.number}`, sub: `${o.customer?.name ?? "Venda anônima"} · ${ORDER_STATUS_LABEL[o.status]} · ${formatBRL(o.totalCents)}`, href: `/vendas/${o.id}` })),
  ];
});
