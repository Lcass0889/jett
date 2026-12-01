import { z } from "zod";
import { route, body } from "@/server/http";
import { prisma } from "@/server/db";
import { assertCan } from "@/server/context";
import { badRequest, notFound } from "@/server/errors";
import { requestApproval } from "@/server/services/approvals";

/** Operador solicita devolução: cria aprovação DEVOLUCAO (a execução revalida quantidades). */
export const POST = route<{ id: string }>(async ({ req, session, params }) => {
  assertCan(session, "crm:write");
  const b = await body(req, z.object({ orderItemId: z.string().min(1), quantity: z.number().int().positive(), condition: z.enum(["VENDAVEL", "AVARIADO"]), restock: z.boolean().default(false), reason: z.string().trim().min(3).max(300), ticketId: z.string().nullable().optional() }));
  const o = await prisma.order.findFirst({ where: { id: params.id, organizationId: session.orgId }, include: { items: true } });
  if (!o) throw notFound("Pedido");
  const it = o.items.find((i) => i.id === b.orderItemId);
  if (!it) throw notFound("Item");
  if (b.quantity > it.quantity - it.returnedQuantity) throw badRequest("Quantidade acima do disponível para devolução.");
  const a = await requestApproval(session, {
    actionType: "DEVOLUCAO",
    payload: { orderId: o.id, orderItemId: it.id, quantity: b.quantity, condition: b.condition, restock: b.restock, ticketId: b.ticketId ?? null },
    reason: `Devolução de ${b.quantity}× ${it.skuSnapshot} do pedido #${o.number}: ${b.reason}`,
    entityType: "Order",
    entityId: o.id,
  });
  return { approvalId: a.id };
});
