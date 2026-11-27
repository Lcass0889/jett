import { prisma } from "@/server/db";
import { route } from "@/server/http";

export const GET = route(async ({ session }) => {
  const rows = await prisma.notification.findMany({
    where: { organizationId: session.orgId, OR: [{ recipientId: null }, { recipientId: session.userId }] },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return rows.map((n) => ({ id: n.id, title: n.title, body: n.body ?? undefined, href: n.href ?? undefined, at: n.createdAt.toISOString(), read: !!n.readAt }));
});

export const POST = route(
  async ({ session }) => {
    await prisma.notification.updateMany({ where: { organizationId: session.orgId, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  },
  { allowLocked: true },
);
