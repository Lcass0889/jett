import type { Db } from "../db";
import type { Ctx } from "../context";

/** Registra evento de auditoria. Não guardar segredos nem dados pessoais desnecessários em `metadata`. */
export async function audit(
  db: Db,
  ctx: Pick<Ctx, "orgId" | "userId" | "actorType">,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {},
) {
  await db.auditEvent.create({
    data: {
      organizationId: ctx.orgId,
      actorType: ctx.actorType,
      actorId: ctx.userId,
      action,
      entityType,
      entityId,
      metadata: JSON.stringify(metadata),
    },
  });
}

export async function notify(
  db: Db,
  orgId: string,
  n: { type: string; title: string; body?: string; entityType?: string; entityId?: string; href?: string; recipientId?: string | null },
) {
  await db.notification.create({
    data: {
      organizationId: orgId,
      type: n.type,
      title: n.title,
      body: n.body,
      entityType: n.entityType,
      entityId: n.entityId,
      href: n.href,
      recipientId: n.recipientId ?? null,
    },
  });
}

export async function trackUsage(db: Db, orgId: string, userId: string | null, module: string, action: string) {
  await db.usageEvent.create({ data: { organizationId: orgId, userId, module, action } });
}
