import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { isDateKey, keyToDate } from "@/lib/dates";
import { TICKET_TYPES, FULFILLMENT } from "@/lib/constants";
import { getSettings } from "./settings";
import { computeTags, customerAggregates } from "./segments";
import { nextNumber } from "./sales";
import { createEmailDraftTx } from "./mailx";
import { restoreToLot } from "./inventory";
import { recomputeProductsSafe } from "./intelligence";

// ---------------------------------------------------------------- clientes

export const customerInput = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(120),
  type: z.enum(["PF", "PJ"]).default("PF"),
  companyName: z.string().trim().max(160).nullable().optional(),
  email: z.string().trim().email("E-mail inválido").max(160).nullable().optional().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(40).nullable().optional(),
  preferredChannel: z.enum(["EMAIL", "WHATSAPP", "TELEFONE", "LOJA_FISICA"]).default("EMAIL"),
  marketingAllowed: z.boolean().default(false),
  manualTags: z.array(z.enum(["VIP"])).default([]),
  notes: z.string().max(1000).nullable().optional(),
});

export async function saveCustomer(ctx: Ctx, id: string | null, raw: z.input<typeof customerInput>) {
  assertCan(ctx, "crm:write");
  const i = customerInput.parse(raw);
  const data = { ...i, email: i.email ? i.email.toLowerCase() : null, manualTags: i.manualTags.join(","), companyName: i.type === "PJ" ? i.companyName ?? i.name : null };
  if (!id) {
    const c = await prisma.customer.create({ data: { ...data, organizationId: ctx.orgId, marketingUpdatedAt: new Date() } });
    await audit(prisma, ctx, "cliente.criar", "Customer", c.id, { tipo: c.type, marketing: c.marketingAllowed });
    return c;
  }
  const cur = await prisma.customer.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!cur) throw notFound("Cliente");
  const c = await prisma.customer.update({ where: { id }, data: { ...data, ...(cur.marketingAllowed !== i.marketingAllowed ? { marketingUpdatedAt: new Date() } : {}) } });
  if (cur.marketingAllowed !== i.marketingAllowed) await audit(prisma, ctx, "cliente.consentimento", "Customer", id, { marketing: i.marketingAllowed });
  await audit(prisma, ctx, "cliente.editar", "Customer", id, {});
  return c;
}

export async function setMarketingConsent(ctx: Ctx, id: string, allowed: boolean) {
  assertCan(ctx, "crm:write");
  const r = await prisma.customer.updateMany({ where: { id, organizationId: ctx.orgId }, data: { marketingAllowed: allowed, marketingUpdatedAt: new Date() } });
  if (r.count !== 1) throw notFound("Cliente");
  await audit(prisma, ctx, "cliente.consentimento", "Customer", id, { marketing: allowed });
  const { recordConsent } = await import("./privacy-policy");
  const c = await prisma.customer.findUnique({ where: { id }, select: { email: true } });
  await recordConsent(prisma, ctx.orgId, { customerId: id, email: c?.email ?? null, kind: allowed ? "MARKETING_SIM" : "MARKETING_NAO", source: "CRM" });
}

export async function listCustomers(ctx: Ctx, f: { q?: string; tag?: string; type?: string; marketing?: string; page?: number; pageSize?: number }) {
  assertCan(ctx, "crm:write");
  const where: Prisma.CustomerWhereInput = { organizationId: ctx.orgId };
  if (f.q) where.OR = [{ name: { contains: f.q, mode: "insensitive" } }, { email: { contains: f.q.toLowerCase(), mode: "insensitive" } }, { companyName: { contains: f.q, mode: "insensitive" } }, { phone: { contains: f.q, mode: "insensitive" } }];
  if (f.type) where.type = f.type;
  if (f.marketing === "sim") where.marketingAllowed = true;
  if (f.marketing === "nao") where.marketingAllowed = false;
  const settings = await getSettings(ctx.orgId);
  const all = await prisma.customer.findMany({ where, orderBy: { name: "asc" } });
  const aggs = await customerAggregates(ctx.orgId, all.map((c) => c.id));
  let rows = all.map((c) => ({ ...c, stats: aggs.get(c.id) ?? { id: c.id, orders: 0, totalCents: 0, lastPurchase: null }, tags: computeTags(c, aggs.get(c.id), settings.crm) }));
  if (f.tag) rows = rows.filter((r) => r.tags.includes(f.tag!));
  const page = Math.max(1, f.page ?? 1);
  const pageSize = Math.min(100, f.pageSize ?? 25);
  return { total: rows.length, page, pageSize, items: rows.slice((page - 1) * pageSize, page * pageSize), criteria: settings.crm };
}

export async function getCustomerProfile(ctx: Ctx, id: string) {
  assertCan(ctx, "crm:write");
  const c = await prisma.customer.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  const settings = await getSettings(ctx.orgId);
  const aggs = await customerAggregates(ctx.orgId, [id]);
  const [orders, conversations, tickets, emails, tasks, satisfaction, opportunities] = await Promise.all([
    prisma.order.findMany({ where: { organizationId: ctx.orgId, customerId: id }, include: { items: true, receipts: true }, orderBy: { createdAt: "desc" } }),
    prisma.conversation.findMany({ where: { organizationId: ctx.orgId, customerId: id }, include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { updatedAt: "desc" } }),
    prisma.supportTicket.findMany({ where: { organizationId: ctx.orgId, customerId: id }, orderBy: { createdAt: "desc" } }),
    prisma.emailDraft.findMany({ where: { organizationId: ctx.orgId, customerId: id }, orderBy: { updatedAt: "desc" } }),
    prisma.followUpTask.findMany({ where: { organizationId: ctx.orgId, customerId: id }, orderBy: { dueAt: "asc" } }),
    prisma.satisfactionResponse.findMany({ where: { organizationId: ctx.orgId, customerId: id }, orderBy: { createdAt: "desc" } }),
    prisma.opportunity.findMany({ where: { organizationId: ctx.orgId, customerId: id }, orderBy: { updatedAt: "desc" } }),
  ]);
  const agg = aggs.get(id);
  const ticketHist = await ticketHistories(ctx.orgId, tickets.map((t) => t.id));
  return {
    customer: c,
    stats: { orders: agg?.orders ?? 0, totalCents: agg?.totalCents ?? 0, lastPurchase: agg?.lastPurchase ?? null, satisfactionAvg: satisfaction.length ? satisfaction.reduce((a, s) => a + s.score, 0) / satisfaction.length : null, satisfactionCount: satisfaction.length },
    tags: computeTags(c, agg, settings.crm),
    orders,
    conversations,
    tickets: tickets.map((t) => ({ ...t, history: ticketHist.get(t.id) ?? [] })),
    emails,
    tasks,
    satisfaction,
    opportunities,
  };
}

// ---------------------------------------------------------------- entrega / execução

const NEXT: Record<string, string[]> = {
  AGUARDANDO_PREPARACAO: ["EM_PREPARACAO", "ENVIADO", "CONCLUIDO", "NAO_APLICAVEL"],
  EM_PREPARACAO: ["ENVIADO", "CONCLUIDO"],
  ENVIADO: ["CONCLUIDO"],
  CONCLUIDO: [],
  NAO_APLICAVEL: ["CONCLUIDO"],
};
export const allowedFulfillment = (from: string) => NEXT[from] ?? [];

/** Atualiza status de entrega. Repetir o mesmo status é no-op; concluir cria no máximo 1 tarefa e 1 rascunho de satisfação. */
export async function updateFulfillment(ctx: Ctx, orderId: string, to: (typeof FULFILLMENT)[number], note?: string) {
  assertCan(ctx, "crm:write");
  const res = await updateFulfillmentTx(ctx, orderId, to, note);
  // pedido que veio da loja virtual: a loja avisa o cliente (nunca lança erro)
  if (!res.already) await (await import("../stores/engine")).pushFulfillmentSafe(ctx.orgId, orderId, to);
  return res;
}

function updateFulfillmentTx(ctx: Ctx, orderId: string, to: (typeof FULFILLMENT)[number], note?: string) {
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, organizationId: ctx.orgId }, include: { customer: true } });
    if (!o) throw notFound("Pedido");
    if (o.status !== "CONFIRMED") throw badRequest("Somente pedidos confirmados têm acompanhamento de entrega.");
    if (o.fulfillmentStatus === to) return { order: o, already: true };
    if (!allowedFulfillment(o.fulfillmentStatus).includes(to)) throw badRequest("Transição de status não permitida.");
    const flip = await tx.order.updateMany({ where: { id: orderId, fulfillmentStatus: o.fulfillmentStatus }, data: { fulfillmentStatus: to } });
    if (flip.count !== 1) return { order: o, already: true };
    await tx.fulfillmentEvent.create({ data: { organizationId: ctx.orgId, orderId, fromStatus: o.fulfillmentStatus, toStatus: to, note: note ?? null, actorId: ctx.userId } });
    if (to === "CONCLUIDO" && o.customerId) {
      const eventKey = `order-completed:${orderId}`;
      const exists = await tx.followUpTask.findUnique({ where: { organizationId_eventKey: { organizationId: ctx.orgId, eventKey } } });
      if (!exists)
        await tx.followUpTask.create({
          data: { organizationId: ctx.orgId, customerId: o.customerId, orderId, title: `Acompanhamento pós-entrega do pedido #${o.number}`, dueAt: new Date(Date.now() + 3 * 86_400_000), assignedUserId: ctx.userId, eventKey },
        });
      if (o.customer?.email) await createEmailDraftTx(tx, ctx, { customerId: o.customerId, orderId, type: "PESQUISA_SATISFACAO", eventKey: `satisfaction:${orderId}` });
    }
    await audit(tx, ctx, "pedido.status_entrega", "Order", orderId, { de: o.fulfillmentStatus, para: to });
    return { order: await tx.order.findUniqueOrThrow({ where: { id: orderId } }), already: false };
  });
}

// ---------------------------------------------------------------- suporte

export const ticketInput = z.object({
  customerId: z.string().min(1),
  orderId: z.string().nullable().optional(),
  type: z.enum(TICKET_TYPES),
  description: z.string().trim().min(5, "Descreva a solicitação").max(2000),
});

export async function createTicket(ctx: Ctx, raw: z.input<typeof ticketInput>) {
  assertCan(ctx, "crm:write");
  const i = ticketInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const c = await tx.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
    if (!c) throw notFound("Cliente");
    if (i.orderId) {
      const o = await tx.order.findFirst({ where: { id: i.orderId, organizationId: ctx.orgId } });
      if (!o || o.customerId !== c.id) throw badRequest("Pedido não pertence ao cliente.");
    }
    const number = await nextNumber(tx, ctx.orgId, "ticket", 200);
    const t = await tx.supportTicket.create({ data: { organizationId: ctx.orgId, number, customerId: c.id, orderId: i.orderId ?? null, type: i.type, description: i.description, assigneeId: ctx.userId } });
    await audit(tx, ctx, "suporte.abrir", "SupportTicket", t.id, { numero: number, tipo: i.type });
    return t;
  });
}

const TICKET_NEXT: Record<string, string[]> = { ABERTA: ["EM_ANALISE", "ENCERRADA"], EM_ANALISE: ["ENCERRADA"], ENCERRADA: [] };
export async function setTicketStatus(ctx: Ctx, id: string, to: string, resolution?: string) {
  assertCan(ctx, "crm:write");
  const t = await prisma.supportTicket.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!t) throw notFound("Solicitação");
  if (t.status === to) return t;
  if (!TICKET_NEXT[t.status]?.includes(to)) throw badRequest("Transição não permitida.");
  const u = await prisma.supportTicket.update({ where: { id }, data: { status: to, resolution: resolution ?? t.resolution } });
  await audit(prisma, ctx, "suporte.status", "SupportTicket", id, { de: t.status, para: to, resolucao: resolution ?? null });
  return u;
}

export async function listTickets(ctx: Ctx, f: { status?: string; type?: string }) {
  assertCan(ctx, "crm:write");
  const tickets = await prisma.supportTicket.findMany({
    where: { organizationId: ctx.orgId, ...(f.status ? { status: f.status } : {}), ...(f.type ? { type: f.type } : {}) },
    include: { customer: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const hist = await ticketHistories(ctx.orgId, tickets.map((t) => t.id));
  return tickets.map((t) => ({ ...t, history: hist.get(t.id) ?? [] }));
}

const TICKET_STATUS_TEXT: Record<string, string> = { ABERTA: "Aberta", EM_ANALISE: "Em análise", ENCERRADA: "Encerrada" };

/** Histórico de cada solicitação: abertura, mudanças de status e devoluções ligadas a ela (mais recente por último). */
export async function ticketHistories(orgId: string, ticketIds: string[]) {
  const out = new Map<string, { at: Date; text: string; by: string }[]>();
  if (!ticketIds.length) return out;
  const [events, returns] = await Promise.all([
    prisma.auditEvent.findMany({ where: { organizationId: orgId, entityType: "SupportTicket", entityId: { in: ticketIds } }, orderBy: { createdAt: "asc" } }),
    prisma.returnRecord.findMany({ where: { organizationId: orgId, ticketId: { in: ticketIds } }, orderBy: { createdAt: "asc" } }),
  ]);
  const itemIds = [...new Set(returns.map((r) => r.orderItemId))];
  const userIds = [...new Set([...events.map((e) => e.actorId), ...returns.map((r) => r.createdById)].filter(Boolean))] as string[];
  const [items, users] = await Promise.all([
    itemIds.length ? prisma.orderItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, skuSnapshot: true } }) : [],
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }) : [],
  ]);
  const sku = new Map(items.map((i) => [i.id, i.skuSnapshot]));
  const who = (id: string | null, type?: string) => (type === "AI" ? "IA" : id ? users.find((u) => u.id === id)?.name ?? "—" : "Sistema");
  const push = (id: string, e: { at: Date; text: string; by: string }) => out.set(id, [...(out.get(id) ?? []), e]);
  for (const e of events) {
    if (!e.entityId) continue;
    let m: Record<string, unknown> = {};
    try {
      m = JSON.parse(e.metadata || "{}");
    } catch {}
    const text =
      e.action === "suporte.abrir"
        ? "Solicitação aberta"
        : e.action === "suporte.status"
          ? `Status: ${TICKET_STATUS_TEXT[String(m.de)] ?? m.de} → ${TICKET_STATUS_TEXT[String(m.para)] ?? m.para}${m.resolucao ? ` — ${m.resolucao}` : ""}`
          : e.action;
    push(e.entityId, { at: e.createdAt, text, by: who(e.actorId, e.actorType) });
  }
  for (const r of returns) {
    push(r.ticketId!, { at: r.createdAt, text: `Devolução registrada: ${r.quantity}× ${sku.get(r.orderItemId) ?? "item"}${r.restocked ? " (voltou ao estoque)" : ""}`, by: who(r.createdById) });
  }
  for (const list of out.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());
  return out;
}

// ---------------------------------------------------------------- devoluções

export const returnInput = z.object({
  orderId: z.string().min(1),
  orderItemId: z.string().min(1),
  quantity: z.number().int().positive(),
  condition: z.enum(["VENDAVEL", "AVARIADO"]),
  restock: z.boolean().default(false),
  ticketId: z.string().nullable().optional(),
  registerRefund: z.boolean().default(false),
  note: z.string().max(500).nullable().optional(),
});

/**
 * Devolução aprovada: registra quantidade, condição, alocações originais e reversão de receita.
 * Retorna ao estoque vendável somente se autorizado E em condição de venda. Não há estorno real.
 */
export async function registerReturn(ctx: Ctx, raw: z.input<typeof returnInput>) {
  assertCan(ctx, "returns:approve", "Devoluções precisam ser aprovadas por gestor ou administrador.");
  const i = returnInput.parse(raw);
  const res = await prisma.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: i.orderId, organizationId: ctx.orgId } });
    if (!o) throw notFound("Pedido");
    if (o.status !== "CONFIRMED") throw badRequest("Devolução só se aplica a vendas confirmadas.");
    if (i.ticketId && !(await tx.supportTicket.count({ where: { id: i.ticketId, organizationId: ctx.orgId, OR: [{ orderId: o.id }, ...(o.customerId ? [{ customerId: o.customerId }] : [])] } })))
      throw badRequest("Solicitação de pós-venda não encontrada para este pedido.");
    const it = await tx.orderItem.findFirst({ where: { id: i.orderItemId, orderId: o.id }, include: { allocations: { orderBy: { createdAt: "desc" } } } });
    if (!it) throw notFound("Item");
    const available = it.quantity - it.returnedQuantity;
    if (i.quantity > available) throw badRequest(`Quantidade inválida (máximo ${available}).`);
    const flip = await tx.orderItem.updateMany({ where: { id: it.id, returnedQuantity: it.returnedQuantity }, data: { returnedQuantity: { increment: i.quantity } } });
    if (flip.count !== 1) throw badRequest("Item alterado por outra operação. Tente novamente.");
    const restock = i.restock && i.condition === "VENDAVEL" && it.tracksStockSnapshot;
    // receita revertida conserva centavos entre devoluções parciais
    const before = Math.floor((it.totalCents * it.returnedQuantity) / it.quantity);
    const after = Math.floor((it.totalCents * (it.returnedQuantity + i.quantity)) / it.quantity);
    const revenue = after - before;
    let left = i.quantity;
    let revLeft = revenue;
    for (const a of it.allocations) {
      if (left <= 0 || a.reversedAt) continue;
      const q = Math.min(left, a.quantity - a.returnedQuantity);
      if (q <= 0) continue;
      const r = left === q ? revLeft : Math.round((revLeft * q) / left);
      await tx.saleLotAllocation.update({ where: { id: a.id }, data: { returnedQuantity: { increment: q }, returnedRevenueCents: { increment: r } } });
      revLeft -= r;
      left -= q;
      if (restock) {
        const lot = await tx.inventoryLot.findUniqueOrThrow({ where: { id: a.lotId } });
        await restoreToLot(tx, a.lotId, it.productId, q);
        await tx.inventoryMovement.create({
          data: { organizationId: ctx.orgId, productId: it.productId, lotId: a.lotId, warehouseId: lot.warehouseId, type: "RETURN", quantityDelta: q, reason: `Devolução do pedido #${o.number} (vendável)`, orderId: o.id, actorId: ctx.userId },
        });
      }
    }
    const rec = await tx.returnRecord.create({
      data: { organizationId: ctx.orgId, ticketId: i.ticketId ?? null, orderId: o.id, orderItemId: it.id, quantity: i.quantity, condition: i.condition, restocked: restock, revenueCents: revenue, note: i.note ?? null, createdById: ctx.userId },
    });
    if (i.registerRefund) {
      const received = (await tx.customerReceipt.aggregate({ where: { orderId: o.id }, _sum: { amountCents: true } }))._sum.amountCents ?? 0;
      const amount = Math.min(received, revenue);
      if (amount > 0) await tx.customerReceipt.create({ data: { organizationId: ctx.orgId, orderId: o.id, receivedAt: new Date(), amountCents: -amount, note: "Reversão registrada por devolução (sem estorno real)", createdById: ctx.userId } });
    }
    await audit(tx, ctx, "devolucao.registrar", "Order", o.id, { item: it.skuSnapshot, quantidade: i.quantity, condicao: i.condition, retornouEstoque: restock, receitaRevertida: revenue });
    return { record: rec, productId: it.productId };
  });
  await recomputeProductsSafe(ctx.orgId, [res.productId]);
  return res.record;
}

// ---------------------------------------------------------------- tarefas e satisfação

export const taskInput = z.object({
  customerId: z.string().min(1),
  orderId: z.string().nullable().optional(),
  title: z.string().trim().min(3, "Informe o título").max(200),
  description: z.string().max(1000).nullable().optional(),
  dueAt: z.string().refine(isDateKey, "Data inválida"),
  assignedUserId: z.string().nullable().optional(),
});

export async function createTask(ctx: Ctx, raw: z.input<typeof taskInput>) {
  assertCan(ctx, "crm:write");
  const i = taskInput.parse(raw);
  const c = await prisma.customer.findFirst({ where: { id: i.customerId, organizationId: ctx.orgId } });
  if (!c) throw notFound("Cliente");
  if (i.assignedUserId) {
    const m = await prisma.membership.findFirst({ where: { organizationId: ctx.orgId, userId: i.assignedUserId } });
    if (!m) throw badRequest("Responsável não pertence à organização.");
  }
  const t = await prisma.followUpTask.create({
    data: { organizationId: ctx.orgId, customerId: c.id, orderId: i.orderId ?? null, title: i.title, description: i.description ?? null, dueAt: keyToDate(i.dueAt), assignedUserId: i.assignedUserId ?? ctx.userId },
  });
  await audit(prisma, ctx, "tarefa.criar", "FollowUpTask", t.id, { titulo: t.title });
  return t;
}

export async function setTaskStatus(ctx: Ctx, id: string, status: "ABERTA" | "CONCLUIDA" | "CANCELADA") {
  assertCan(ctx, "crm:write");
  const r = await prisma.followUpTask.updateMany({ where: { id, organizationId: ctx.orgId }, data: { status, completedAt: status === "CONCLUIDA" ? new Date() : null } });
  if (r.count !== 1) throw notFound("Tarefa");
  await audit(prisma, ctx, "tarefa.status", "FollowUpTask", id, { status });
}

export async function listTasks(ctx: Ctx, status?: string) {
  assertCan(ctx, "crm:write");
  const rows = await prisma.followUpTask.findMany({ where: { organizationId: ctx.orgId, ...(status ? { status } : {}) }, include: { customer: { select: { id: true, name: true } } }, orderBy: { dueAt: "asc" } });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.assignedUserId).filter(Boolean) as string[] } }, select: { id: true, name: true } });
  const n = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, assignedName: r.assignedUserId ? n.get(r.assignedUserId) ?? "—" : "—" }));
}

export async function addSatisfaction(ctx: Ctx, input: { orderId: string; score: number; comment?: string; source: "MANUAL" | "SIMULADO" }) {
  assertCan(ctx, "crm:write");
  if (!Number.isInteger(input.score) || input.score < 1 || input.score > 5) throw badRequest("Nota deve ser de 1 a 5.");
  const o = await prisma.order.findFirst({ where: { id: input.orderId, organizationId: ctx.orgId } });
  if (!o || !o.customerId) throw badRequest("Pedido sem cliente identificado.");
  const exists = await prisma.satisfactionResponse.findFirst({ where: { organizationId: ctx.orgId, orderId: o.id } });
  if (exists) throw badRequest("Já existe resposta de satisfação para este pedido.");
  const s = await prisma.satisfactionResponse.create({ data: { organizationId: ctx.orgId, customerId: o.customerId, orderId: o.id, score: input.score, comment: input.comment?.slice(0, 1000) ?? null, source: input.source } });
  await audit(prisma, ctx, "satisfacao.registrar", "Order", o.id, { nota: input.score, origem: input.source });
  return s;
}

export async function listSatisfaction(ctx: Ctx) {
  assertCan(ctx, "crm:write");
  const [responses, eligible] = await Promise.all([
    prisma.satisfactionResponse.findMany({ where: { organizationId: ctx.orgId }, include: { customer: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.order.findMany({
      where: { organizationId: ctx.orgId, status: "CONFIRMED", fulfillmentStatus: "CONCLUIDO", customerId: { not: null } },
      include: { customer: { select: { name: true } } },
      orderBy: { confirmedAt: "desc" },
      take: 200,
    }),
  ]);
  const answered = new Set(responses.map((r) => r.orderId));
  const numbers = new Map((await prisma.order.findMany({ where: { id: { in: responses.map((r) => r.orderId) } }, select: { id: true, number: true } })).map((o) => [o.id, o.number]));
  return {
    responses: responses.map((r) => ({ ...r, orderNumber: numbers.get(r.orderId) ?? null })),
    eligible: eligible.filter((o) => !answered.has(o.id)).map((o) => ({ id: o.id, number: o.number, customerName: o.customer?.name ?? "—" })),
  };
}

/** Membros da organização (para atribuição de tarefas). */
export async function listMembers(ctx: Ctx) {
  const ms = await prisma.membership.findMany({ where: { organizationId: ctx.orgId }, include: { user: { select: { id: true, name: true } } } });
  return ms.map((m) => ({ id: m.user.id, name: m.user.name, role: m.role }));
}

/** Listas leves para formulários do CRM (clientes, membros, pedidos confirmados). */
export async function crmOptions(ctx: Ctx) {
  assertCan(ctx, "crm:write");
  const [customers, members, orders] = await Promise.all([
    prisma.customer.findMany({ where: { organizationId: ctx.orgId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 2000 }),
    listMembers(ctx),
    prisma.order.findMany({ where: { organizationId: ctx.orgId, status: "CONFIRMED", customerId: { not: null } }, select: { id: true, number: true, customerId: true }, orderBy: { number: "desc" }, take: 2000 }),
  ]);
  return { customers, members, orders };
}
