/**
 * Produto parado (estoque inteligente) → ação de verdade, sempre com aprovação:
 * - Promoção: depois de aprovada, o preço muda no Jett e na loja virtual (se ligada) e volta sozinho
 *   no fim, a não ser que alguém tenha mudado o preço no meio (aí fica como está, com aviso).
 * - Oferta: e-mail para quem compra da mesma categoria E aceitou receber novidades, com link de descadastro.
 * O Jett nunca fala com fornecedor.
 */
import { prisma } from "../db";
import { assertCan, systemCtx, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { requestApproval } from "./approvals";
import { getOrg } from "./settings";
import { pushPriceSafe } from "../stores/engine";
import { promoPrice } from "@/lib/smart-stock";
import { addDays, todayKey, type DateKey } from "@/lib/dates";
import { formatBRL } from "@/lib/money";

export const PROMO_DAYS = [7, 15, 30] as const;
const br = (k: string) => k.split("-").reverse().join("/");

async function productOf(ctx: Ctx, productId: string) {
  const p = await prisma.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
  if (!p) throw notFound("Produto");
  return p;
}

async function pendingApproval(orgId: string, type: "PROMOCAO_ESTOQUE" | "OFERTA_PARADO", productId: string) {
  return prisma.approvalRequest.findFirst({ where: { organizationId: orgId, actionType: type, state: "PENDENTE", entityType: "Product", entityId: productId } });
}

const STORE_NOTE: Record<string, string> = {
  ENVIADO: " Preço atualizado na loja virtual também.",
  FALHOU: " A loja virtual não aceitou o preço agora: mude lá à mão.",
  SEM_LOJA: "",
};

// ------------------------------------------------------------------ promoção

/** Pede a promoção: vai para Aprovações; o preço só muda depois de aprovada. */
export async function requestPromotion(ctx: Ctx, productId: string, pct: number, days: number) {
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador propõe promoção.");
  if (!Number.isInteger(pct) || pct < 5 || pct > 60) throw badRequest("O desconto da promoção deve ficar entre 5% e 60%.");
  if (!(PROMO_DAYS as readonly number[]).includes(days)) throw badRequest("Escolha 7, 15 ou 30 dias.");
  const p = await productOf(ctx, productId);
  if (await prisma.stockPromotion.count({ where: { organizationId: ctx.orgId, productId, status: "ATIVA" } })) throw badRequest("Este produto já está em promoção.");
  if (await pendingApproval(ctx.orgId, "PROMOCAO_ESTOQUE", productId)) throw badRequest("Já existe uma promoção deste produto esperando aprovação.");
  const toCents = promoPrice(p.priceCents, pct);
  if (toCents <= 0 || toCents >= p.priceCents) throw badRequest("Preço inválido para promoção.");
  const cost = (await prisma.lotMetric.findFirst({ where: { organizationId: ctx.orgId, productId, unitCostCents: { not: null } }, orderBy: { receivedAt: "desc" }, select: { unitCostCents: true } }))?.unitCostCents ?? null;
  const below = cost != null && toCents < cost;
  await requestApproval(ctx, {
    actionType: "PROMOCAO_ESTOQUE",
    payload: { productId, pct, days, fromCents: p.priceCents, toCents },
    reason: `Promoção de ${p.name}: de ${formatBRL(p.priceCents)} por ${formatBRL(toCents)} (${pct}%) por ${days} dias. Depois, o preço volta sozinho.${below ? ` Atenção: fica abaixo do custo (${formatBRL(cost!)}).` : ""}`,
    entityType: "Product",
    entityId: productId,
  });
  await audit(prisma, ctx, "estoque.promocao_pedida", "Product", productId, { pct, dias: days, precoAntigo: p.priceCents, precoNovo: toCents });
  return "Promoção enviada para Aprovações. O preço só muda depois de aprovado.";
}

/** Executada pela aprovação: revalida o preço e liga a promoção. */
export async function applyPromotion(ctx: Ctx, payload: Record<string, unknown>, approvalId: string | null) {
  assertCan(ctx, "inventory:write");
  const productId = String(payload.productId);
  const fromCents = Number(payload.fromCents);
  const toCents = Number(payload.toCents);
  const pct = Number(payload.pct);
  const days = Number(payload.days);
  if (!Number.isFinite(fromCents) || !Number.isFinite(toCents) || !(PROMO_DAYS as readonly number[]).includes(days)) throw badRequest("Pedido de promoção inválido.");
  const tz = (await getOrg(ctx.orgId)).timezone;
  const endsOn = addDays(todayKey(tz), days);
  const promo = await prisma.$transaction(async (tx) => {
    const p = await tx.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
    if (!p) throw notFound("Produto");
    if (p.priceCents !== fromCents) throw badRequest(`O preço mudou desde o pedido (agora ${formatBRL(p.priceCents)}). Peça a promoção de novo.`);
    if (await tx.stockPromotion.count({ where: { organizationId: ctx.orgId, productId, status: "ATIVA" } })) throw badRequest("Este produto já está em promoção.");
    const flip = await tx.product.updateMany({ where: { id: p.id, priceCents: fromCents }, data: { priceCents: toCents } });
    if (flip.count !== 1) throw badRequest("O preço mudou durante a aprovação. Peça a promoção de novo.");
    const created = await tx.stockPromotion.create({ data: { organizationId: ctx.orgId, productId, pct, fromCents, toCents, endsOn, approvalId, approvedById: ctx.userId } });
    await audit(tx, ctx, "estoque.promocao_ligada", "Product", productId, { pct, precoAntigo: fromCents, precoNovo: toCents, ate: endsOn });
    return { created, name: p.name };
  });
  const store = await pushPriceSafe(ctx.orgId, productId);
  if (store === "ENVIADO") await prisma.stockPromotion.update({ where: { id: promo.created.id }, data: { storeSynced: true } });
  return `Promoção ligada: ${promo.name} por ${formatBRL(toCents)} até ${br(endsOn)}. Depois, volta para ${formatBRL(fromCents)}.${STORE_NOTE[store]}`;
}

/** Encerra (na hora ou na data de fim). O preço original só volta se ninguém mexeu no preço durante a promoção. */
export async function endPromotion(ctx: Ctx, productId: string, auto = false) {
  if (!auto) assertCan(ctx, "inventory:write", "Somente gestor ou administrador encerra promoção.");
  const promo = await prisma.stockPromotion.findFirst({ where: { organizationId: ctx.orgId, productId, status: "ATIVA" } });
  if (!promo) throw notFound("Promoção");
  const res = await prisma.$transaction(async (tx) => {
    const p = await tx.product.findFirst({ where: { id: productId, organizationId: ctx.orgId } });
    const restored = !!p && (await tx.product.updateMany({ where: { id: productId, priceCents: promo.toCents }, data: { priceCents: promo.fromCents } })).count === 1;
    const note = restored
      ? `Preço de volta a ${formatBRL(promo.fromCents)}.`
      : `O preço foi mudado durante a promoção (agora ${p ? formatBRL(p.priceCents) : "—"}): ficou como está.`;
    const flip = await tx.stockPromotion.updateMany({ where: { id: promo.id, status: "ATIVA" }, data: { status: "ENCERRADA", endedAt: new Date(), endNote: auto ? `Terminou na data marcada. ${note}` : note } });
    if (flip.count !== 1) throw badRequest("Promoção já encerrada.");
    await audit(tx, ctx, auto ? "estoque.promocao_fim" : "estoque.promocao_encerrada", "Product", productId, { restaurado: restored, preco: restored ? promo.fromCents : p?.priceCents ?? null });
    return { restored, note, name: p?.name ?? "Produto" };
  });
  const store = res.restored ? await pushPriceSafe(ctx.orgId, productId) : "SEM_LOJA";
  if (auto) await notify(prisma, ctx.orgId, { type: "ESTOQUE", title: `Promoção de ${res.name} terminou`, body: res.note + STORE_NOTE[store], entityType: "Product", entityId: productId, href: `/inventario?tab=avisos&p=${productId}` });
  return `Promoção encerrada. ${res.note}${STORE_NOTE[store]}`;
}

/** Promoções que passaram da data de fim (cron diário e abertura da tela). */
export async function expirePromotions(orgId?: string) {
  const rows = await prisma.stockPromotion.findMany({ where: { status: "ATIVA", ...(orgId ? { organizationId: orgId } : {}) }, select: { organizationId: true, productId: true, endsOn: true } });
  const tzs = new Map<string, string>();
  let ended = 0;
  for (const r of rows) {
    if (!tzs.has(r.organizationId)) tzs.set(r.organizationId, (await getOrg(r.organizationId)).timezone);
    const tz = tzs.get(r.organizationId)!;
    if (r.endsOn >= (todayKey(tz) as DateKey)) continue;
    try {
      await endPromotion(systemCtx(r.organizationId, tz), r.productId, true);
      ended++;
    } catch (e) {
      console.error("[promoção] não encerrada", r.productId, e);
    }
  }
  return ended;
}

/** Promoções ligadas e pedidos esperando aprovação, por produto (para a tela). */
export async function promotionsByProduct(orgId: string) {
  const [active, pendingPromo, pendingOffer] = await Promise.all([
    prisma.stockPromotion.findMany({ where: { organizationId: orgId, status: "ATIVA" } }),
    prisma.approvalRequest.findMany({ where: { organizationId: orgId, actionType: "PROMOCAO_ESTOQUE", state: "PENDENTE", entityType: "Product" }, select: { entityId: true } }),
    prisma.approvalRequest.findMany({ where: { organizationId: orgId, actionType: "OFERTA_PARADO", state: "PENDENTE", entityType: "Product" }, select: { entityId: true } }),
  ]);
  return {
    active: Object.fromEntries(active.map((p) => [p.productId, { fromCents: p.fromCents, toCents: p.toCents, endsOn: p.endsOn, pct: p.pct, storeSynced: p.storeSynced }])),
    pendingPromo: pendingPromo.map((a) => a.entityId!).filter(Boolean),
    pendingOffer: pendingOffer.map((a) => a.entityId!).filter(Boolean),
  };
}

// ------------------------------------------------------------------ oferta por e-mail

/** Quem compra da mesma categoria, está ativo, tem e-mail e aceitou receber novidades. */
async function similarBuyers(orgId: string, category: string) {
  return prisma.customer.findMany({
    where: { organizationId: orgId, active: true, marketingAllowed: true, email: { not: null }, orders: { some: { status: "CONFIRMED", items: { some: { product: { category } } } } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 500,
  });
}

/** Pede a oferta: vai para Aprovações com o texto, que quem aprova pode editar. */
export async function requestOffer(ctx: Ctx, productId: string) {
  assertCan(ctx, "inventory:write", "Somente gestor ou administrador oferece produto a clientes.");
  const p = await productOf(ctx, productId);
  if (await pendingApproval(ctx.orgId, "OFERTA_PARADO", productId)) throw badRequest("Já existe uma oferta deste produto esperando aprovação.");
  const people = await similarBuyers(ctx.orgId, p.category);
  if (!people.length) throw badRequest("Nenhum cliente que compra dessa categoria aceitou receber novidades.");
  const org = await getOrg(ctx.orgId);
  const store = org.parsed.company?.displayName || org.name;
  const promo = await prisma.stockPromotion.findFirst({ where: { organizationId: ctx.orgId, productId, status: "ATIVA" } });
  const price = promo ? ` Ele está em promoção: de ${formatBRL(promo.fromCents)} por ${formatBRL(promo.toCents)} até ${br(promo.endsOn)}.` : "";
  const text = `Olá, {{cliente}}! Separamos o ${p.name} para você, que combina com o que você costuma comprar na ${store}.${price} Se quiser saber mais ou reservar, é só responder este e-mail.`;
  const n = people.length;
  await requestApproval(ctx, {
    actionType: "OFERTA_PARADO",
    payload: { productId, customerIds: people.map((c) => c.id), subject: `Novidade para você na ${store}`, text },
    reason: `Oferecer ${p.name} a ${n} cliente${n === 1 ? "" : "s"} que compra${n === 1 ? "" : "m"} ${p.category} e aceit${n === 1 ? "ou" : "aram"} receber novidades. Cada e-mail sai com o link para não receber mais.`,
    entityType: "Product",
    entityId: productId,
  });
  await audit(prisma, ctx, "estoque.oferta_pedida", "Product", productId, { clientes: n });
  return `Mensagem para ${n} cliente${n === 1 ? "" : "s"} em Aprovações.`;
}

/** Executada pela aprovação: um e-mail por cliente que AINDA aceita novidades (revalidado agora). */
export async function sendOffer(ctx: Ctx, payload: Record<string, unknown>, editedText?: string) {
  assertCan(ctx, "mail:approve");
  const { createEmailDraftTx, sendEmail } = await import("./mailx");
  const productId = String(payload.productId);
  await productOf(ctx, productId);
  const ids = Array.isArray(payload.customerIds) ? (payload.customerIds as unknown[]).map(String).slice(0, 500) : [];
  const text = (editedText?.trim() || String(payload.text ?? "")).trim();
  const subject = String(payload.subject ?? "Novidade para você").slice(0, 160);
  if (text.length < 10) throw badRequest("Texto da oferta muito curto.");
  const people = await prisma.customer.findMany({ where: { id: { in: ids }, organizationId: ctx.orgId, active: true, marketingAllowed: true, email: { not: null } }, select: { id: true, name: true } });
  let sent = 0;
  let failed = 0;
  let simulated = false;
  for (const c of people) {
    const first = c.name.split(" ")[0];
    try {
      const d = await prisma.$transaction(async (tx) => {
        const draft = await createEmailDraftTx(tx, ctx, { customerId: c.id, orderId: null, type: "OFERTA_PERSONALIZADA", subject, body: text.replace(/\{\{cliente\}\}/g, first) });
        return tx.emailDraft.update({ where: { id: draft.id }, data: { state: "APROVADO", approvedVersion: draft.version, approvedById: ctx.userId, approvedAt: new Date() } });
      });
      const r = await sendEmail(ctx, d.id);
      if (r.dispatch?.mode === "SIMULATION") simulated = true;
      sent++;
    } catch (e) {
      failed++;
      console.error("[oferta] e-mail não enviado", c.id, e);
    }
  }
  await audit(prisma, ctx, "estoque.oferta_enviada", "Product", productId, { enviados: sent, falhas: failed, semPermissaoAgora: ids.length - people.length });
  const skipped = ids.length - people.length;
  return `Oferta enviada a ${sent} cliente${sent === 1 ? "" : "s"}${simulated ? " (envio simulado: nenhum e-mail real saiu)" : ""}.${failed ? ` ${failed} não saíram (veja em E-mail).` : ""}${skipped ? ` ${skipped} deixaram de aceitar novidades e ficaram de fora.` : ""}`;
}
