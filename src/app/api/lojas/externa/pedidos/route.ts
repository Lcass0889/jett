import { z } from "zod";
import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { errorResponse, jsonBody } from "@/server/http";
import { hit } from "@/server/rate-limit";
import { apiIngestOrder, loadByApiToken } from "@/server/stores/engine";
import { toCents } from "@/server/stores/http";
import type { ExtOrder } from "@/server/stores/types";
import { loadPlatformEnv } from "@/server/platform/env";

/**
 * API própria para sites que não usam uma plataforma pronta: o site envia cada pedido para cá.
 * Autenticação: "Authorization: Bearer <token da loja>" (mostrado uma vez ao conectar).
 * Contrato completo: docs/integracao-loja-api.md. Reenviar o mesmo pedido não duplica.
 */
const valor = z.union([z.number(), z.string()]).transform((v) => toCents(v));
const pedido = z.object({
  id: z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1).max(60)),
  numero: z.union([z.string(), z.number()]).transform(String).optional(),
  status: z.enum(["pago", "pendente", "cancelado"]),
  criadoEm: z.string().max(40).optional(),
  cliente: z
    .object({
      id: z.union([z.string(), z.number()]).transform(String).optional(),
      nome: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(160).optional().nullable(),
      telefone: z.string().max(40).optional().nullable(),
      aceitaMarketing: z.boolean().optional().nullable(),
    })
    .optional()
    .nullable(),
  itens: z
    .array(z.object({ sku: z.string().trim().min(1).max(60), nome: z.string().trim().min(1).max(160), quantidade: z.number().int().positive().max(10_000), precoUnitario: valor }))
    .min(1)
    .max(200),
  desconto: valor.optional(),
  frete: valor.optional(),
  total: valor,
  pagamento: z.enum(["pix", "cartao_credito", "cartao_debito", "boleto", "outro"]).optional().nullable(),
});

export async function POST(req: Request) {
  await loadPlatformEnv();
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
    const L = await loadByApiToken(token);
    if (!L) throw new AppError(401, "Token inválido.", "NAO_AUTORIZADO");
    if (!hit(`loja-api:${L.row.id}`, 600, 60 * 60_000)) throw new AppError(429, "Muitos pedidos em pouco tempo. Tente em alguns minutos.", "LIMITE");
    const p = pedido.parse(await jsonBody(req, 200_000));
    const email = p.cliente?.email?.toLowerCase() ?? null;
    const ext: ExtOrder = {
      externalId: p.id,
      number: p.numero ?? p.id,
      status: p.status === "pago" ? "PAID" : p.status === "cancelado" ? "CANCELLED" : "PENDING",
      createdAt: p.criadoEm ?? new Date().toISOString(),
      customer: p.cliente ? { externalId: p.cliente.id ?? email ?? `nome:${p.cliente.nome}`, name: p.cliente.nome, email, phone: p.cliente.telefone ?? null, acceptsMarketing: p.cliente.aceitaMarketing ?? null } : null,
      lines: p.itens.map((i) => ({ externalProductId: null, externalVariantId: null, sku: i.sku, name: i.nome, quantity: i.quantidade, unitPriceCents: i.precoUnitario })),
      discountCents: p.desconto ?? 0,
      shippingCents: p.frete ?? 0,
      totalCents: p.total,
      payment: p.pagamento ? (p.pagamento.toUpperCase() as ExtOrder["payment"]) : null,
    };
    const r = await apiIngestOrder(L, ext);
    const msg: Record<string, string> = {
      CRIADO: "Venda registrada no Jett.",
      RASCUNHO: "Pedido recebido, mas falta estoque no Jett: ficou como rascunho para a equipe conferir.",
      CANCELADO: "Venda cancelada no Jett.",
      JA_EXISTE: "Este pedido já tinha sido recebido.",
      IGNORADO: "Pedido recebido sem mudança (ainda não pago, ou pedidos desligados na integração).",
    };
    return NextResponse.json({ ok: true, resultado: r.result, mensagem: msg[r.result] });
  } catch (e) {
    return errorResponse(e);
  }
}
