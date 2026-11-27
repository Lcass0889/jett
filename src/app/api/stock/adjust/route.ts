import { route, body } from "@/server/http";
import { can } from "@/server/auth/permissions";
import { prisma } from "@/server/db";
import { notFound } from "@/server/errors";
import { adjustInput, adjustStock, assertWarehouse } from "@/server/services/inventory";
import { requestApproval } from "@/server/services/approvals";

/**
 * Ajuste de estoque. Gestor/admin executa (com motivo e responsável); operador gera solicitação
 * de aprovação AJUSTE_ESTOQUE — a execução acontece somente após revisão humana.
 */
export const POST = route(async ({ req, session }) => {
  const input = await body(req, adjustInput);
  if (can(session.role, "inventory:write")) return { mode: "EXECUTADO", ...(await adjustStock(session, input)) };
  const product = await prisma.product.findFirst({ where: { id: input.productId, organizationId: session.orgId } });
  if (!product) throw notFound("Produto");
  const wh = await assertWarehouse(session.orgId, input.warehouseId);
  const a = await requestApproval(session, {
    actionType: "AJUSTE_ESTOQUE",
    payload: { productId: product.id, warehouseId: wh.id, delta: input.delta, reason: input.reason },
    reason: `Ajuste de ${input.delta > 0 ? "+" : ""}${input.delta} un. em ${product.sku} (${wh.name}): ${input.reason}`,
    entityType: "Product",
    entityId: product.id,
  });
  return { mode: "APROVACAO", approvalId: a.id };
});
