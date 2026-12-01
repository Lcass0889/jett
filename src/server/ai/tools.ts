/**
 * Ferramentas tipadas da IA. Organização e identidade vêm SEMPRE do contexto do servidor (Ctx),
 * nunca dos argumentos do modelo. Não há SQL arbitrário, HTTP arbitrário nem shell.
 * Níveis: AUTO (consulta), APROVACAO (cria proposta/rascunho), e regras de audiência (cliente × equipe).
 */
import { z } from "zod";
import { LAB_CHANNEL } from "@/lib/agents";
import { prisma } from "../db";
import type { Ctx } from "../context";
import { can, type Permission } from "../auth/permissions";
import { matchProduct, searchKnowledgeEntries } from "@/lib/ai-intents";
import { FULFILLMENT_LABEL } from "@/lib/constants";
import { ensureMetricsFresh } from "../services/intelligence";
import { listLowStockProducts } from "../services/inventory";
import { requestApproval } from "../services/approvals";
import { createEmailDraftTx } from "../services/mailx";
import { getCustomerProfile } from "../services/crm";
import { commercialKpis, periodFromPreset } from "../services/dashboard";
import { getReferenceDate, getRules, getSettings } from "../services/settings";
import { segmentCustomers } from "../services/segments";
import { APPROVAL_TYPE_LABEL } from "@/lib/constants";
import { forbidden } from "../errors";

export type Source = { type: string; label: string; href?: string };
export type ToolResult = { data: unknown; sources: Source[] };
export type ConversationContext = { conversationId: string | null; customerId: string | null; verified: boolean; audience?: "CUSTOMER" | "STAFF" };

type Tool<A extends z.ZodTypeAny> = {
  name: string;
  description: string;
  audience: ("CUSTOMER" | "STAFF")[];
  level: "AUTO" | "APROVACAO";
  permission?: Permission;
  args: A;
  run: (ctx: Ctx, args: z.infer<A>, conv: ConversationContext) => Promise<ToolResult>;
};
const tool = <A extends z.ZodTypeAny>(t: Tool<A>) => t;

const searchProducts = tool({
  name: "searchProducts",
  description: "Busca produto pelo nome ou SKU. Em query vai o nome do produto (sem o tamanho); em variants, tamanhos/variantes citados (ex.: [\"42\"]). Retorna preço e quantidade disponível, ou opções quando houver mais de um produto parecido. Nunca custos.",
  audience: ["CUSTOMER", "STAFF"],
  level: "AUTO",
  args: z.object({ query: z.string().min(1).max(300), variants: z.array(z.string().max(5)).max(5).default([]) }),
  run: async (ctx, a, conv) => {
    const rules = await getRules(ctx.orgId);
    if (conv.audience !== "STAFF" && rules["ai.answerStock"] === "false") throw forbidden("Consulta de estoque desativada para a IA.");
    const words = a.query.split(/\s+/).filter((w) => w.length >= 3).slice(0, 6);
    const candidates = await prisma.product.findMany({
      where: { organizationId: ctx.orgId, active: true, OR: [...words.map((w) => ({ name: { contains: w, mode: "insensitive" as const } })), ...words.map((w) => ({ sku: { contains: w.toUpperCase(), mode: "insensitive" as const } }))] },
      take: 200,
      select: { id: true, sku: true, name: true, baseName: true, variant: true, active: true, priceCents: true, quantity: true, tracksStock: true },
    });
    const m = matchProduct(candidates, a.query, a.variants);
    const full = (id: string) => candidates.find((c) => c.id === id)!;
    if (m.kind === "EXATO") {
      const p = full(m.product.id);
      return { data: { kind: m.kind, product: { sku: p.sku, name: p.name, priceCents: p.priceCents, tracksStock: p.tracksStock, quantity: p.tracksStock ? p.quantity : null } }, sources: [{ type: "Produto", label: `${p.sku} — saldo ${p.tracksStock ? p.quantity : "n/a"}`, href: `/inventario/sku/${p.id}` }] };
    }
    if (m.kind === "NENHUM") return { data: { kind: m.kind }, sources: [] };
    const group = m.group.map((g) => ({ sku: g.sku, name: g.name, variant: g.variant }));
    return { data: { kind: m.kind, group, requested: m.kind === "VARIANTE_INEXISTENTE" ? m.requested : null, reason: m.kind === "AMBIGUO" ? m.reason : null }, sources: m.group.map((g) => ({ type: "Produto", label: g.sku, href: `/inventario/sku/${g.id}` })) };
  },
});

const getOrderStatus = tool({
  name: "getOrderStatus",
  description: "Status de um pedido. Para clientes, somente pedidos do próprio cliente verificado na conversa.",
  audience: ["CUSTOMER", "STAFF"],
  level: "AUTO",
  args: z.object({ orderNumber: z.number().int().positive() }),
  run: async (ctx, a, conv) => {
    const rules = await getRules(ctx.orgId);
    const o = await prisma.order.findFirst({ where: { organizationId: ctx.orgId, number: a.orderNumber }, select: { id: true, number: true, customerId: true, status: true, fulfillmentStatus: true } });
    // a audiência é definida pelo servidor (executeTool), nunca pelo modelo; cliente só vê pedidos próprios e verificados
    if (conv.audience !== "STAFF") {
      if (rules["ai.answerOrderStatus"] === "false") throw forbidden("Consulta de pedido desativada para a IA.");
      if (!conv.verified || !conv.customerId) return { data: { kind: "NAO_VERIFICADO" }, sources: [] };
      if (!o || o.customerId !== conv.customerId) return { data: { kind: "NAO_ENCONTRADO" }, sources: [] }; // não revela pedidos de terceiros
    }
    if (!o) return { data: { kind: "NAO_ENCONTRADO" }, sources: [] };
    return { data: { kind: "OK", number: o.number, status: o.status, fulfillment: FULFILLMENT_LABEL[o.fulfillmentStatus] ?? o.fulfillmentStatus, deliveryDays: rules["policy.deliveryDays"] }, sources: [{ type: "Pedido", label: `#${o.number} — ${FULFILLMENT_LABEL[o.fulfillmentStatus]}`, href: `/vendas/${o.id}` }] };
  },
});

const searchKnowledge = tool({
  name: "searchKnowledge",
  description: "Busca na base de conhecimento ativa e nas políticas configuradas.",
  audience: ["CUSTOMER", "STAFF"],
  level: "AUTO",
  args: z.object({ query: z.string().min(1).max(500) }),
  run: async (ctx, a) => {
    const entries = await prisma.knowledgeEntry.findMany({ where: { organizationId: ctx.orgId, active: true } });
    const hits = searchKnowledgeEntries(entries, a.query).slice(0, 2);
    const rules = await getRules(ctx.orgId);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    let hours = "";
    try {
      hours = JSON.parse(org.settings)?.company?.businessHours ?? "";
    } catch {}
    return {
      data: { entries: hits.map((h) => ({ title: h.title, content: h.content })), policies: { deliveryDays: rules["policy.deliveryDays"], exchangeDays: rules["policy.exchangeDays"], businessHours: hours } },
      sources: hits.map((h) => ({ type: "Base de conhecimento", label: h.title, href: "/configuracoes?tab=conhecimento" })),
    };
  },
});

const requestHumanHandoff = tool({
  name: "requestHumanHandoff",
  description: "Encaminha a conversa para atendimento humano com o motivo.",
  audience: ["CUSTOMER"],
  level: "AUTO",
  args: z.object({ reason: z.string().min(3).max(300) }),
  run: async (_ctx, a) => ({ data: { handoff: true, reason: a.reason }, sources: [] }),
});

const requestDiscountApproval = tool({
  name: "requestApproval",
  description: "Cria solicitação de aprovação humana (ex.: desconto excepcional). Não concede nada.",
  audience: ["CUSTOMER", "STAFF"],
  level: "APROVACAO",
  args: z.object({ actionType: z.literal("DESCONTO_EXCECIONAL"), pct: z.number().min(1).max(100), reason: z.string().min(3).max(300) }),
  run: async (ctx, a, conv) => {
    const ap = await requestApproval({ ...ctx, actorType: "AI" }, { actionType: "DESCONTO_EXCECIONAL", payload: { conversationId: conv.conversationId, pct: a.pct }, reason: a.reason, entityType: "Conversation", entityId: conv.conversationId ?? undefined });
    return { data: { approvalId: ap.id }, sources: [{ type: "Regra", label: "Descontos não autorizados exigem aprovação" }] };
  },
});

// --------------------------- ferramentas da equipe (nunca disponíveis para clientes)

const listLowStock = tool({
  name: "listLowStock",
  description: "Produtos ativos com saldo ≤ mínimo e itens com reposição sugerida.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:read",
  args: z.object({}),
  run: async (ctx) => {
    const low = await listLowStockProducts(ctx.orgId, prisma, 20);
    await ensureMetricsFresh(ctx.orgId);
    const rep = await prisma.productMetric.findMany({ where: { organizationId: ctx.orgId, warehouseKey: "ALL", flags: { contains: "|REPOSICAO|" } }, orderBy: { coverageDays: "asc" }, take: 20 });
    return { data: { low: low.map((p) => ({ sku: p.sku, quantity: p.quantity, min: p.minQuantity })), replenish: rep.map((r) => ({ sku: r.sku, balance: r.balance, unitsSoldWindow: r.unitsSoldWindow, coverageDays: r.coverageDays })) }, sources: [{ type: "Inventário", label: "Saldos e giro calculados", href: "/inventario?tab=giro" }] };
  },
});

const listStagnantStock = tool({
  name: "listStagnantStock",
  description: "Lotes parados (idade ou sem venda), opcionalmente apenas pagos. Somente equipe autorizada; paginado.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:costs",
  args: z.object({ paidOnly: z.boolean().default(false), limit: z.number().int().min(1).max(20).default(8) }),
  run: async (ctx, a) => {
    await ensureMetricsFresh(ctx.orgId);
    const rows = await prisma.lotMetric.findMany({
      where: { organizationId: ctx.orgId, ...(a.paidOnly ? { flags: { contains: "|PAGO_PARADO|" } } : { OR: [{ flags: { contains: "|PARADO_IDADE|" } }, { flags: { contains: "|PARADO_SEM_VENDA|" } }] }) },
      orderBy: { capitalCents: "desc" },
      take: a.limit,
    });
    return { data: rows.map((r) => ({ sku: r.sku, warehouse: r.warehouseName, qty: r.quantityRemaining, capitalCents: r.capitalCents, ageDays: r.ageDays, supplierStatus: r.supplierStatus, productId: r.productId })), sources: [{ type: "Inventário inteligente", label: "Snapshot de lotes (data de referência)", href: "/inventario?tab=parado" }] };
  },
});

const listSupplierDueRisks = tool({
  name: "listSupplierDueRisks",
  description: "Parcelas de fornecedor em aberto comparadas à previsão de giro. Somente equipe autorizada.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:costs",
  args: z.object({ limit: z.number().int().min(1).max(20).default(10) }),
  run: async (ctx, a) => {
    await ensureMetricsFresh(ctx.orgId);
    const rows = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, outstandingCents: { gt: 0 } }, orderBy: { nextDueDate: "asc" }, take: a.limit });
    return { data: rows.map((r) => ({ sku: r.sku, outstandingCents: r.outstandingCents, nextDueDate: r.nextDueDate, depletionDays: r.depletionDays, dueRisk: r.dueRisk, productId: r.productId })), sources: [{ type: "Inventário inteligente", label: "Parcelas × previsão de giro", href: "/inventario?tab=prazos" }] };
  },
});

const getStockIntelligence = tool({
  name: "getStockIntelligence",
  description: "Indicadores calculados de um SKU (saldo, capital, giro, recuperação, prazos).",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:costs",
  args: z.object({ sku: z.string().min(1).max(60) }),
  run: async (ctx, a) => {
    await ensureMetricsFresh(ctx.orgId);
    const p = await prisma.productMetric.findFirst({ where: { organizationId: ctx.orgId, warehouseKey: "ALL", sku: a.sku.toUpperCase() } });
    if (!p) return { data: null, sources: [] };
    const lots = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, productId: p.productId }, orderBy: { receivedAt: "asc" } });
    return { data: { product: p, lots }, sources: [{ type: "Inventário inteligente", label: `Detalhe ${p.sku}`, href: `/inventario/sku/${p.productId}` }] };
  },
});

const getCustomerSummary = tool({
  name: "getCustomerSummary",
  description: "Resumo do histórico do cliente — apenas para equipe autorizada.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "crm:write",
  args: z.object({ customerId: z.string().min(1) }),
  run: async (ctx, a) => {
    const prof = await getCustomerProfile(ctx, a.customerId);
    return {
      data: {
        name: prof.customer.name,
        marketingAllowed: prof.customer.marketingAllowed,
        stats: prof.stats,
        tags: prof.tags,
        openTickets: prof.tickets.filter((t) => t.status !== "ENCERRADA").length,
        satisfactionAvg: prof.stats.satisfactionAvg,
        satisfactionCount: prof.stats.satisfactionCount,
        conversations: prof.conversations.length,
      },
      sources: [{ type: "Cliente", label: prof.customer.name, href: `/crm/clientes/${a.customerId}` }],
    };
  },
});

const listPendingConversations = tool({
  name: "listPendingConversations",
  description: "Conversas aguardando humano ou com atendente.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "conversations:write",
  args: z.object({}),
  run: async (ctx) => {
    const rows = await prisma.conversation.findMany({ where: { organizationId: ctx.orgId, channel: { not: LAB_CHANNEL }, status: { in: ["WAITING_HUMAN", "HUMAN"] } }, include: { customer: { select: { name: true } } }, orderBy: { updatedAt: "desc" }, take: 20 });
    return { data: rows.map((c) => ({ id: c.id, customer: c.customer?.name ?? "Visitante", subject: c.subject, status: c.status, reason: c.handoffReason })), sources: [{ type: "Atendimento", label: "Fila humana", href: "/atendimento?tab=humano" }] };
  },
});

const createEmailDraft = tool({
  name: "createEmailDraft",
  description: "Cria RASCUNHO de e-mail (envio sempre exige aprovação humana).",
  audience: ["STAFF"],
  level: "APROVACAO",
  permission: "mail:write",
  args: z.object({ customerId: z.string().min(1), template: z.enum(["ACOMPANHAMENTO", "PESQUISA_SATISFACAO", "REATIVACAO", "OFERTA_PERSONALIZADA"]), relatedOrderId: z.string().nullable().default(null) }),
  run: async (ctx, a) => {
    const rules = await getRules(ctx.orgId);
    if (rules["ai.createEmailDrafts"] === "false") throw forbidden("Criação de rascunhos pela IA está desativada nas regras.");
    // "ULTIMO": a última compra confirmada do cliente (pós-venda e pesquisa falam de um pedido; reativação não)
    let orderId = a.relatedOrderId;
    if (orderId === "ULTIMO")
      orderId =
        a.template === "REATIVACAO"
          ? null
          : (await prisma.order.findFirst({ where: { organizationId: ctx.orgId, customerId: a.customerId, status: "CONFIRMED" }, orderBy: { confirmedAt: "desc" }, select: { id: true } }))?.id ?? null;
    else if (orderId && !(await prisma.order.count({ where: { id: orderId, organizationId: ctx.orgId, customerId: a.customerId } }))) orderId = null;
    const d = await prisma.$transaction((tx) => createEmailDraftTx(tx, { ...ctx, actorType: "AI" }, { customerId: a.customerId, orderId, type: a.template, createdByAi: true }));
    return { data: { id: d.id, subject: d.subject, marketing: d.marketing }, sources: [{ type: "MailX", label: `Rascunho: ${d.subject}`, href: `/mailx/${d.id}` }] };
  },
});

const createFollowUpTask = tool({
  name: "createFollowUpTask",
  description: "Cria tarefa interna de acompanhamento para um cliente.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "crm:write",
  args: z.object({ customerId: z.string().min(1), reason: z.string().min(3).max(200) }),
  run: async (ctx, a) => {
    const rules = await getRules(ctx.orgId);
    if (rules["ai.createTasks"] === "false") throw forbidden("Criação de tarefas pela IA está desativada nas regras.");
    const c = await prisma.customer.findFirst({ where: { id: a.customerId, organizationId: ctx.orgId } });
    if (!c) throw forbidden("Cliente não encontrado nesta organização.");
    const t = await prisma.followUpTask.create({ data: { organizationId: ctx.orgId, customerId: c.id, title: a.reason, dueAt: new Date(Date.now() + 2 * 86_400_000), assignedUserId: ctx.userId } });
    return { data: { id: t.id, title: t.title }, sources: [{ type: "CRM", label: "Tarefa criada", href: "/crm?tab=tarefas" }] };
  },
});


const getCommercialPerformance = tool({
  name: "getCommercialPerformance",
  description: "Desempenho comercial dos últimos 30 dias: vendas confirmadas, faturamento líquido de devoluções, ticket médio, canais e mais vendidos.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "reports:read",
  args: z.object({}),
  run: async (ctx) => {
    const k = await commercialKpis(ctx, periodFromPreset(await getReferenceDate(ctx.orgId), "30d"), null);
    return {
      data: { ordersCount: k.ordersCount, revenue: k.revenue, avgTicket: k.avgTicket, byChannel: k.byChannel, topProducts: k.topProducts, conversations: k.conversations, autoResolutionRate: k.autoResolutionRate },
      sources: [{ type: "Relatórios", label: "Abrir relatórios", href: "/?tab=relatorios" }],
    };
  },
});

const listInactiveCustomers = tool({
  name: "listInactiveCustomers",
  description: "Clientes sem compra há mais dias que o limite da loja, com a permissão de marketing de cada um.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "crm:write",
  args: z.object({ limit: z.number().int().min(1).max(30).default(15) }),
  run: async (ctx, a) => {
    const [rows, settings] = await Promise.all([segmentCustomers(ctx.orgId, { type: "TAG", tag: "Inativo" }), getSettings(ctx.orgId)]);
    return {
      data: { days: settings.crm.inactiveDays, total: rows.length, withMarketing: rows.filter((c) => c.marketingAllowed && c.email).length, items: rows.slice(0, a.limit).map((c) => ({ id: c.id, name: c.name, marketingAllowed: c.marketingAllowed })) },
      sources: [{ type: "CRM", label: "Ver clientes", href: "/crm" }],
    };
  },
});

const listPendingApprovals = tool({
  name: "listPendingApprovals",
  description: "Aprovações esperando decisão de gestor ou administrador.",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "approvals:review",
  args: z.object({}),
  run: async (ctx) => {
    const rows = await prisma.approvalRequest.findMany({ where: { organizationId: ctx.orgId, state: "PENDENTE" }, orderBy: { createdAt: "asc" }, take: 20 });
    return {
      data: rows.map((r) => ({ type: APPROVAL_TYPE_LABEL[r.actionType] ?? r.actionType, reason: r.reason, createdAt: r.createdAt, byAi: r.requestedByType === "AI" })),
      sources: [{ type: "Aprovações", label: "Abrir aprovações", href: "/configuracoes?tab=aprovacoes" }],
    };
  },
});

const listCostRecovery = tool({
  name: "listCostRecovery",
  description: "Lotes com a pior recuperação de custo (comercial = receita líquida ÷ custo original; financeira = recebido ÷ custo original).",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:costs",
  args: z.object({ limit: z.number().int().min(1).max(20).default(8) }),
  run: async (ctx, a) => {
    await ensureMetricsFresh(ctx.orgId);
    const rows = await prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, originalCostCents: { gt: 0 } }, orderBy: { commercialBp: { sort: "asc", nulls: "first" } }, take: a.limit });
    return {
      data: rows.map((l) => ({ sku: l.sku, commercialBp: l.commercialBp, financialBp: l.financialBp, financialStatus: l.financialStatus, productId: l.productId })),
      sources: [{ type: "Inventário inteligente", label: "Abrir visão geral do estoque", href: "/inventario?tab=visao" }],
    };
  },
});

const getCampaignAudience = tool({
  name: "getCampaignAudience",
  description: "Para um SKU: estoque, capital a custo, margem unitária ao preço atual e quantos clientes interessados podem receber campanha (com permissão de marketing).",
  audience: ["STAFF"],
  level: "AUTO",
  permission: "inventory:costs",
  args: z.object({ sku: z.string().min(1).max(60).nullable().default(null) }),
  run: async (ctx, a) => {
    await ensureMetricsFresh(ctx.orgId);
    let product = a.sku ? await prisma.product.findFirst({ where: { organizationId: ctx.orgId, sku: a.sku.toUpperCase() } }) : null;
    if (!product) {
      // sem SKU: o lote pago e parado de maior capital
      const lot = await prisma.lotMetric.findFirst({ where: { organizationId: ctx.orgId, flags: { contains: "|PAGO_PARADO|" } }, orderBy: { capitalCents: "desc" } });
      if (lot) product = await prisma.product.findFirst({ where: { id: lot.productId, organizationId: ctx.orgId } });
    }
    if (!product) return { data: null, sources: [] };
    const [lots, people] = await Promise.all([
      prisma.lotMetric.findMany({ where: { organizationId: ctx.orgId, productId: product.id } }),
      segmentCustomers(ctx.orgId, { type: "INTERESSE_PRODUTO", productId: product.id }),
    ]);
    const unitCost = lots.find((l) => l.unitCostCents != null)?.unitCostCents ?? null;
    return {
      data: {
        sku: product.sku,
        name: product.name,
        priceCents: product.priceCents,
        units: lots.reduce((t, l) => t + l.quantityRemaining, 0),
        capitalCents: lots.reduce((t, l) => t + (l.capitalCents ?? 0), 0),
        unitCostCents: unitCost,
        eligible: people.filter((c) => c.marketingAllowed && c.email).length,
        blocked: people.filter((c) => !c.marketingAllowed || !c.email).length,
      },
      sources: [{ type: "MailX", label: "Criar campanha no MailX", href: `/mailx?tab=campanhas&novo=${product.id}` }],
    };
  },
});

export const TOOLS = {
  searchProducts,
  getOrderStatus,
  searchKnowledge,
  requestHumanHandoff,
  requestApproval: requestDiscountApproval,
  listLowStock,
  listStagnantStock,
  listSupplierDueRisks,
  getStockIntelligence,
  getCustomerSummary,
  listPendingConversations,
  createEmailDraft,
  createFollowUpTask,
  getCommercialPerformance,
  listInactiveCustomers,
  listPendingApprovals,
  listCostRecovery,
  getCampaignAudience,
} as const;

export type ToolName = keyof typeof TOOLS;
export type ToolCall = { name: string; args: unknown };

/** Executa uma chamada de ferramenta após validar nome, audiência, permissão e argumentos. */
export async function executeTool(ctx: Ctx, audience: "CUSTOMER" | "STAFF", call: ToolCall, conv: ConversationContext): Promise<ToolResult & { name: string }> {
  const t = (TOOLS as unknown as Record<string, Tool<z.ZodTypeAny>>)[call.name];
  if (!t) throw forbidden(`Ferramenta não permitida: ${call.name}`);
  if (!t.audience.includes(audience)) throw forbidden(`Ferramenta indisponível para ${audience === "CUSTOMER" ? "clientes" : "a equipe"}.`);
  if (audience === "STAFF" && t.permission && !can(ctx.role, t.permission)) throw forbidden("Seu perfil não tem acesso a estes dados.");
  const args = t.args.parse(call.args ?? {});
  const res = await t.run(ctx, args, { ...conv, audience });
  await prisma.auditEvent.create({
    data: { organizationId: ctx.orgId, actorType: "AI", actorId: ctx.userId, action: `ia.ferramenta.${t.name}`, entityType: "AI", entityId: conv.conversationId, metadata: JSON.stringify({ audiencia: audience, nivel: t.level }) },
  });
  return { ...res, name: t.name };
}

export function toolSpecs(audience: "CUSTOMER" | "STAFF") {
  return Object.values(TOOLS)
    .filter((t) => (t.audience as string[]).includes(audience))
    .map((t) => ({ name: t.name, description: t.description }));
}

/** Formato dos argumentos de uma ferramenta (JSON Schema), para o modelo saber como chamá-la. */
export function toolSchema(name: string): Record<string, unknown> {
  const t = (TOOLS as unknown as Record<string, Tool<z.ZodTypeAny>>)[name];
  const schema = z.toJSONSchema(t.args, { io: "input" }) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}
