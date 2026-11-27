/**
 * Agente de Fornecedores: quando um produto chega ao estoque mínimo, escreve um RASCUNHO de pedido de reposição
 * e cria um item em Aprovações. Nunca envia nada ao fornecedor.
 */
import { prisma } from "../db";
import { systemCtx } from "../context";
import { requestApproval } from "../services/approvals";
import { getAgents } from "./config";

export async function supplierRestockCheck(orgId: string, productIds: string[]) {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length) return 0;
  const a = await getAgents(orgId);
  if (!a.config.FORNECEDORES.on || a.paused) return 0;
  const products = await prisma.product.findMany({ where: { organizationId: orgId, id: { in: ids }, active: true, tracksStock: true, minQuantity: { gt: 0 } } });
  const low = products.filter((p) => p.quantity <= p.minQuantity);
  if (!low.length) return 0;
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, settings: true, timezone: true } });
  let store = org.name;
  try {
    store = (JSON.parse(org.settings || "{}") as { company?: { displayName?: string } }).company?.displayName || org.name;
  } catch {}
  let created = 0;
  for (const p of low) {
    const pending = await prisma.approvalRequest.count({ where: { organizationId: orgId, actionType: "RASCUNHO_FORNECEDOR", state: "PENDENTE", entityType: "Product", entityId: p.id } });
    if (pending) continue;
    const lastItem = await prisma.purchaseItem.findFirst({ where: { productId: p.id, purchase: { organizationId: orgId } }, orderBy: { purchase: { createdAt: "desc" } }, include: { purchase: { include: { supplier: { select: { id: true, name: true, contact: true } } } } } });
    const supplier = lastItem?.purchase.supplier ?? null;
    const qty = Math.max(p.minQuantity * 2 - p.quantity, p.minQuantity, 1);
    const text = `Olá, ${supplier?.name ?? "fornecedor"}! Precisamos repor o ${p.name} (SKU ${p.sku}). Estoque atual: ${p.quantity}; mínimo: ${p.minQuantity}. Podem nos enviar preço e prazo para ${qty} unidade(s)? Obrigado, ${store}.`;
    await requestApproval(
      { ...systemCtx(orgId, org.timezone), actorType: "AI" },
      {
        actionType: "RASCUNHO_FORNECEDOR",
        payload: { productId: p.id, sku: p.sku, supplierId: supplier?.id ?? null, supplierName: supplier?.name ?? null, supplierContact: supplier?.contact ?? null, quantity: qty, text },
        reason: `Estoque de ${p.sku} em ${p.quantity} (mínimo ${p.minQuantity}). O agente de Fornecedores só escreve o rascunho; nada é enviado.`,
        entityType: "Product",
        entityId: p.id,
      },
    );
    created += 1;
  }
  return created;
}

/** Versão que nunca derruba quem chamou (vendas, atendimento): falha só fica no log. */
export async function supplierRestockCheckSafe(orgId: string, productIds: string[]) {
  try {
    return await supplierRestockCheck(orgId, productIds);
  } catch (e) {
    console.error("[agentes] rascunho de reposição falhou", e);
    return 0;
  }
}
