/**
 * Núcleo da integração com a loja virtual. Fala com qualquer plataforma pelo `StoreAdapter` e usa as
 * mesmas regras do resto do Jett (FIFO, recebimento, e-mails de confirmação, auditoria, estoque baixo).
 *
 * Garantias:
 * - Idempotente: o mesmo pedido/cliente/carrinho chegando 2× (webhook repetido + varredura) não duplica nada.
 *   Pedido: (organização, externalRef) único + StoreOrderLink (conexão, id externo) único.
 * - Pedido pago sem estoque suficiente no Jett: entra como RASCUNHO e a equipe é avisada (nunca saldo negativo).
 * - Conta aguardando pagamento/suspensa: a conexão fica salva, mas nada é sincronizado até liberar.
 * - Credenciais só existem decifradas em memória, dentro desta camada.
 */
import { Prisma, type StoreConnection } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { systemCtx, assertCan, type Ctx } from "../context";
import { audit, notify } from "../audit/audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { allocateProportional, formatBRL } from "@/lib/money";
import { FULFILLMENT_LABEL } from "@/lib/constants";
import { addLot, consumeFifo, defaultWarehouseId } from "../services/inventory";
import { confirmOrderTx, cancelOrder, nextNumber } from "../services/sales";
import { allowedFulfillment, registerReturn, updateFulfillment } from "../services/crm";
import { createEmailDraftTx } from "../services/mailx";
import { getOrg } from "../services/settings";
import { isLocked, syncSubscription } from "../billing/service";
import { recomputeProductsSafe } from "../services/intelligence";
import { hint, randomToken, seal, sealJson, sha256, unseal, unsealJson } from "./crypto";
import { StoreApiError, cleanStoreUrl } from "./http";
import { parseOptions, storeOptionsSchema, STORE_OPTION_LABEL, type StoreOptions } from "./options";
import { adapterFor, AUTH_LABEL, isPlatform, PLATFORM_ORDER } from "./registry";
import { simulateStoreCancel, simulateStoreCart, simulateStoreOrder, simulateStoreRefund, simulateStoreShipment, simulateStoreStockEdit, simulationAllowed } from "./adapters/simulacao";
import type { ConnectResult, ExtCart, ExtCustomer, ExtFulfillment, ExtLine, ExtOrder, ExtProduct, IncomingRequest, StoreAdapter, StoreConn, StorePlatform } from "./types";
import { platformEnv } from "@/server/platform/env";

export const appUrl = () => (platformEnv("APP_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

type Loaded = { row: StoreConnection; conn: StoreConn; adapter: StoreAdapter; options: StoreOptions; ctx: Ctx };

// ------------------------------------------------------------------ carregar

function toConn(row: StoreConnection): StoreConn {
  const conn: StoreConn = {
    id: row.id,
    platform: row.platform as StorePlatform,
    storeUrl: row.storeUrl,
    externalStoreId: row.externalStoreId,
    credentials: unsealJson<Record<string, string>>(row.credentials),
    webhookUrl: `${appUrl()}/api/lojas/webhook/${row.id}`,
    webhookSecret: unseal(row.webhookSecret),
    async persistCredentials(next) {
      conn.credentials = next;
      await prisma.storeConnection.update({ where: { id: row.id }, data: { credentials: sealJson(next) } });
    },
  };
  return conn;
}

async function load(row: StoreConnection): Promise<Loaded> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: row.organizationId }, select: { timezone: true } });
  return { row, conn: toConn(row), adapter: adapterFor(row.platform), options: parseOptions(row.options), ctx: systemCtx(row.organizationId, org.timezone) };
}

export async function loadForOrg(orgId: string): Promise<Loaded | null> {
  const row = await prisma.storeConnection.findUnique({ where: { organizationId: orgId } });
  return row ? load(row) : null;
}

async function orgActive(orgId: string) {
  return !isLocked((await syncSubscription(orgId)).status);
}

// ------------------------------------------------------------------ histórico

export async function logEvent(L: Pick<Loaded, "row">, kind: string, detail: string, o: { ok?: boolean; href?: string | null; dedupKey?: string | null } = {}) {
  try {
    await prisma.storeSyncEvent.create({ data: { organizationId: L.row.organizationId, connectionId: L.row.id, kind, detail: detail.slice(0, 600), ok: o.ok ?? true, href: o.href ?? null, dedupKey: o.dedupKey ?? null } });
    return true;
  } catch (e) {
    if (isUnique(e)) return false;
    throw e;
  }
}

/** Erro de comunicação: conta, guarda a mensagem e, se a credencial caiu, pede reconexão. Não repete o mesmo aviso na mesma hora. */
async function recordError(L: Loaded, e: unknown, what: string) {
  const msg = e instanceof StoreApiError ? e.message : e instanceof AppError ? e.message : "Erro inesperado na integração.";
  if (!(e instanceof StoreApiError) && !(e instanceof AppError)) console.error(`[loja] ${what}`, e);
  const auth = e instanceof StoreApiError && e.authFailed;
  await prisma.storeConnection.update({ where: { id: L.row.id }, data: { errorCount: { increment: 1 }, lastError: `${what}: ${msg}`.slice(0, 300), ...(auth ? { status: "ERRO" } : {}) } });
  const hour = new Date().toISOString().slice(0, 13);
  const fresh = await logEvent(L, "ERRO", `${what}: ${msg}`, { ok: false, dedupKey: `erro:${hour}:${what}:${msg}`.slice(0, 190) });
  // Automações › "Aviso de falha com a loja virtual": painel, sino e e-mail para a gestão (desligada: só o sino quando o acesso cai)
  if (fresh) await (await import("../automations/run")).syncFailureSafe(L.row.organizationId, what, msg, auth);
}

// ------------------------------------------------------------------ conectar

export type PublicPlatform = { id: StorePlatform; name: string; auth: StoreAdapter["auth"]; authLabel: string; fields: StoreAdapter["fields"]; available: boolean; reason: string | null };

export function listPlatforms(): PublicPlatform[] {
  return PLATFORM_ORDER.filter((p) => p !== "SIMULACAO" || simulationAllowed()).map((p) => {
    const a = adapterFor(p);
    const av = a.available();
    return { id: p, name: a.name, auth: a.auth, authLabel: p === "SIMULACAO" ? "Dados de exemplo, sem chave" : AUTH_LABEL[a.auth], fields: a.fields, available: av.ok, reason: av.ok ? null : av.reason };
  });
}

async function createConnection(ctx: Ctx, platform: StorePlatform, res: ConnectResult, optionsRaw: unknown) {
  const options = storeOptionsSchema.parse(optionsRaw ?? {});
  const apiToken = platform === "API" ? `jett_${randomToken(24)}` : null;
  const secrets = Object.values(res.credentials).filter((v) => typeof v === "string" && v.length >= 12);
  let row: StoreConnection;
  try {
    row = await prisma.storeConnection.create({
      data: {
        organizationId: ctx.orgId,
        platform,
        storeUrl: cleanStoreUrl(res.storeUrl),
        storeName: res.storeName,
        externalStoreId: res.externalStoreId,
        credentials: sealJson(res.credentials),
        credentialHint: apiToken ? hint(apiToken) : secrets.length ? hint(secrets[secrets.length - 1]) : null,
        webhookSecret: seal(randomToken(24)),
        apiTokenHash: apiToken ? sha256(apiToken) : null,
        options: JSON.stringify(options),
        connectedById: ctx.userId,
      },
    });
  } catch (e) {
    if (isUnique(e)) throw conflict("Já existe uma loja conectada. Desconecte antes de trocar.");
    throw e;
  }
  const L = await load(row);
  const name = L.adapter.name;
  await logEvent(L, "CONEXAO", `Loja ${row.storeUrl} conectada (${name})${ctx.userName ? ` por ${ctx.userName}` : ""}.`);
  await audit(prisma, ctx, "loja.conectar", "StoreConnection", row.id, { plataforma: platform, loja: row.storeUrl });
  await afterConnect(L);
  return { connectionId: row.id, apiToken };
}

/** Webhooks e chat: melhor esforço (a varredura periódica cobre falhas). */
async function afterConnect(L: Loaded) {
  if (L.adapter.registerWebhooks) {
    try {
      await L.adapter.registerWebhooks(L.conn);
      await logEvent(L, "CONEXAO", "Avisos automáticos (webhooks) cadastrados na loja.");
    } catch (e) {
      await recordError(L, e, "Cadastrar avisos automáticos");
    }
  }
  await installChatSafe(L);
}

async function installChatSafe(L: Loaded) {
  if (!L.options.chat) return;
  const org = await getOrg(L.row.organizationId);
  if (!org.parsed.publicChat.enabled) {
    await logEvent(L, "CHAT", "O chat do site está fechado. Abra em Configurações → Empresa → Chat do site para o botão aparecer na loja.", { ok: false, dedupKey: "chat:fechado" });
    return;
  }
  const url = `${appUrl()}/jett-chat.js?loja=${encodeURIComponent(org.slug)}`;
  if (!L.adapter.installChat) {
    await logEvent(L, "CHAT", `Esta plataforma não instala scripts sozinha. Cole no rodapé da loja: <script src="${url}" async></script>`, { dedupKey: "chat:manual" });
    return;
  }
  try {
    await L.adapter.installChat(L.conn, url);
    await logEvent(L, "CHAT", "Botão do chat com a IA instalado nas páginas da loja.", { dedupKey: "chat:instalado" });
  } catch (e) {
    await recordError(L, e, "Instalar o chat na loja");
  }
}

/** Plataformas por chave, API própria e loja de teste. */
export async function connectWithKeys(ctx: Ctx, platform: string, fields: Record<string, string>, options?: unknown) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores conectam a loja virtual.");
  if (!isPlatform(platform)) throw badRequest("Escolha a plataforma da loja.");
  const adapter = adapterFor(platform);
  const av = adapter.available();
  if (!av.ok) throw badRequest(av.reason);
  if (adapter.auth === "OAUTH" || !adapter.connectWithKeys) throw badRequest(`A ${adapter.name} conecta por autorização. Use o botão Autorizar.`);
  if (await prisma.storeConnection.findUnique({ where: { organizationId: ctx.orgId } })) throw conflict("Já existe uma loja conectada. Desconecte antes de trocar.");
  for (const f of adapter.fields) if (!(fields[f.key] ?? "").trim()) throw badRequest(`Preencha: ${f.label}.`);
  if (fields.storeUrl !== undefined && adapter.fields.some((f) => f.key === "storeUrl")) {
    const u = cleanStoreUrl(fields.storeUrl);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[\w\-./]*)?$/.test(u)) throw badRequest("Endereço da loja inválido. Exemplo: www.sualoja.com.br");
    fields = { ...fields, storeUrl: u };
  }
  let res: ConnectResult;
  try {
    res = await adapter.connectWithKeys(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim()])));
  } catch (e) {
    if (e instanceof StoreApiError) throw badRequest(e.message);
    throw e;
  }
  return createConnection(ctx, platform, res, options);
}

// -------- OAuth (Nuvemshop, Shopify, Tray)

type OAuthState = { state: string; orgId: string; userId: string | null; platform: StorePlatform; options: unknown; exp: number };
export const OAUTH_COOKIE = "jett_loja_oauth";
export const redirectUriFor = (p: StorePlatform) => `${appUrl()}/api/lojas/oauth/${p.toLowerCase()}/retorno`;

export async function startOAuth(ctx: Ctx, platform: string, fields: Record<string, string>, options?: unknown) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores conectam a loja virtual.");
  if (!isPlatform(platform)) throw badRequest("Escolha a plataforma da loja.");
  const adapter = adapterFor(platform);
  const av = adapter.available();
  if (!av.ok) throw badRequest(av.reason);
  if (adapter.auth !== "OAUTH" || !adapter.authorizeUrl) throw badRequest("Esta plataforma não usa autorização.");
  if (await prisma.storeConnection.findUnique({ where: { organizationId: ctx.orgId } })) throw conflict("Já existe uma loja conectada. Desconecte antes de trocar.");
  for (const f of adapter.fields) if (!(fields[f.key] ?? "").trim()) throw badRequest(`Preencha: ${f.label}.`);
  const st: OAuthState = { state: randomToken(24), orgId: ctx.orgId, userId: ctx.userId, platform, options: storeOptionsSchema.parse(options ?? {}), exp: Date.now() + 15 * 60_000 };
  let url: string;
  try {
    url = adapter.authorizeUrl({ state: st.state, redirectUri: redirectUriFor(platform), fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim()])) });
  } catch (e) {
    throw badRequest(e instanceof Error ? e.message : "Não foi possível iniciar a autorização.");
  }
  return { url, cookie: sealJson(st) };
}

export async function finishOAuth(ctx: Ctx, platform: string, query: URLSearchParams, cookie: string | undefined) {
  if (!isPlatform(platform)) throw badRequest("Plataforma desconhecida.");
  let st: OAuthState;
  try {
    st = unsealJson<OAuthState>(cookie ?? "");
  } catch {
    throw badRequest("A autorização expirou ou foi aberta em outro navegador. Comece de novo em Configurações → Loja virtual.");
  }
  const got = query.get("state") ?? "";
  if (st.exp < Date.now() || st.orgId !== ctx.orgId || st.platform !== platform || !got || got !== st.state) {
    throw badRequest("A autorização não confere com este acesso. Comece de novo em Configurações → Loja virtual.");
  }
  if (query.get("error")) throw badRequest("A autorização foi cancelada na plataforma.");
  const adapter = adapterFor(platform);
  if (!adapter.exchangeCode) throw badRequest("Esta plataforma não usa autorização.");
  let res: ConnectResult;
  try {
    res = await adapter.exchangeCode({ query, redirectUri: redirectUriFor(platform) });
  } catch (e) {
    if (e instanceof StoreApiError) throw badRequest(e.message);
    throw badRequest(e instanceof Error ? e.message : "A plataforma não confirmou a autorização.");
  }
  return createConnection(ctx, platform, res, st.options);
}

// ------------------------------------------------------------------ produtos

const SKU_RE = /^[A-Za-z0-9._\-/]+$/;
function cleanSku(ext: ExtProduct | ExtLine, platform: string, fallbackId: string) {
  const raw = (ext.sku ?? "").trim().toUpperCase().replace(/\s+/g, "-").replace(/[^A-Z0-9._\-/]/g, "");
  if (raw && SKU_RE.test(raw)) return raw.slice(0, 60);
  return `${platform.slice(0, 4)}-${fallbackId}`.toUpperCase().replace(/[^A-Z0-9._\-/]/g, "-").slice(0, 60);
}
const keyOf = (externalId: string, variantId: string | null) => `${externalId}:${variantId ?? ""}`;

type ProductResult = { productId: string; created: boolean; linked: boolean; stockChanged: boolean; storeDrift?: string | null; costFilled?: boolean };

/** Liga (ou cria) o produto do Jett correspondente a uma variação da loja. Trata o saldo conforme quem manda no estoque. */
async function upsertProduct(L: Loaded, ext: ExtProduct, opts: { allowCreate: boolean; inactive?: boolean }): Promise<ProductResult | null> {
  const key = keyOf(ext.externalId, ext.externalVariantId);
  const orgId = L.row.organizationId;
  const existingLink = await prisma.storeProductLink.findUnique({ where: { connectionId_externalKey: { connectionId: L.row.id, externalKey: key } } });
  let productId = existingLink?.productId ?? null;
  let created = false;
  let linked = false;
  if (!productId) {
    const sku = cleanSku(ext, L.row.platform, ext.externalVariantId ?? ext.externalId);
    const bySku = await prisma.product.findUnique({ where: { organizationId_sku: { organizationId: orgId, sku } } });
    const skuTaken = bySku && (await prisma.storeProductLink.findUnique({ where: { connectionId_productId: { connectionId: L.row.id, productId: bySku.id } } }));
    if (bySku && !skuTaken) {
      productId = bySku.id;
    } else if (opts.allowCreate) {
      const finalSku = bySku ? `${sku.slice(0, 50)}-${(ext.externalVariantId ?? ext.externalId).slice(-6)}`.toUpperCase() : sku;
      const p = await prisma.$transaction(async (tx) => {
        const p = await tx.product.create({
          data: {
            organizationId: orgId,
            sku: finalSku,
            name: ext.name.slice(0, 160) || finalSku,
            baseName: ext.baseName?.slice(0, 160) ?? null,
            variant: ext.variant?.slice(0, 40) ?? null,
            category: (ext.category ?? "Loja virtual").slice(0, 80),
            description: ext.description.slice(0, 2000),
            priceCents: Math.max(0, ext.priceCents),
            tracksStock: ext.stock !== null,
            quantity: 0,
            active: opts.inactive ? false : ext.active,
          },
        });
        const cost = ext.costCents != null && ext.costCents > 0 ? Math.round(ext.costCents) : null;
        if (ext.stock !== null && ext.stock > 0)
          await addLot(tx, L.ctx, { productId: p.id, warehouseId: await defaultWarehouseId(orgId, tx), quantity: ext.stock, unitCostCents: cost, receivedAt: new Date(), sourceType: "IMPORT", sourceRef: `loja:${key}`, reason: cost !== null ? "Saldo e custo trazidos da loja virtual" : "Saldo trazido da loja virtual (custo a informar)", movementType: "IMPORT" });
        await audit(tx, L.ctx, "produto.criar", "Product", p.id, { sku: p.sku, origem: "loja virtual" });
        return p;
      });
      productId = p.id;
      created = true;
    } else return null;
    try {
      await prisma.storeProductLink.create({ data: { organizationId: orgId, connectionId: L.row.id, productId, externalId: ext.externalId, externalVariantId: ext.externalVariantId, externalKey: key, lastPushedQty: ext.stock, lastPushedPriceCents: ext.priceCents } });
      linked = true;
    } catch (e) {
      if (!isUnique(e)) throw e;
    }
  }
  // saldo
  let stockChanged = false;
  let storeDrift: string | null = null;
  if (!created && L.options.stock && ext.stock !== null) {
    const p = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    if (p.tracksStock && L.options.stockSource === "AMBOS" && existingLink?.lastPushedQty != null) {
      // os dois lados valem: o que a loja mudou por conta própria vem para o Jett; o resto do Jett vai para a loja
      const r = await absorbStoreChange(L, { productId, sku: p.sku, storeQty: ext.stock, lastQty: existingLink.lastPushedQty });
      storeDrift = r.drift;
      stockChanged = r.changed;
    } else if (p.tracksStock && p.quantity !== ext.stock) {
      // LOJA, JETT, ou AMBOS no primeiro encontro (ainda sem saldo de referência: vale o Jett)
      if (L.options.stockSource === "LOJA") {
        await setJettBalance(L, p.id, p.sku, ext.stock - p.quantity);
        await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { lastPushedQty: ext.stock } });
      } else {
        await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { pushPending: true, lastPushedQty: ext.stock } });
      }
      stockChanged = true;
    } else if (p.tracksStock && existingLink?.lastPushedQty == null) {
      await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { lastPushedQty: ext.stock } });
    }
  }
  return { productId, created, linked, stockChanged, storeDrift, costFilled: created && ext.costCents != null && ext.costCents > 0 };
}

const PENDING_DAYS = 7;

/** A loja tem pedido desse produto esperando pagamento (a peça pode já estar reservada lá)? */
async function hasPendingOrder(L: Pick<Loaded, "row">, productId: string) {
  const since = new Date(Date.now() - PENDING_DAYS * 86_400_000);
  return (await prisma.storePendingOrder.count({ where: { connectionId: L.row.id, productIds: { has: productId }, createdAt: { gte: since } } })) > 0;
}

/**
 * Modo "os dois valem". `lastQty` é o saldo que o Jett sabe que a loja tem (o último enviado, já descontadas as vendas
 * e devoluções que a própria loja movimentou). Se a loja mostra outro número, alguém mexeu no estoque lá (contagem,
 * peça avariada, mercadoria lançada na loja): a diferença vira ajuste no Jett. Depois, se o Jett ainda tiver outro
 * número (ex.: compra lançada aqui e ainda não enviada), ele segue para a loja.
 */
async function absorbStoreChange(L: Loaded, a: { productId: string; sku: string; storeQty: number; lastQty: number }): Promise<{ drift: string | null; changed: boolean }> {
  const delta = a.storeQty - a.lastQty;
  if (delta !== 0 && (await hasPendingOrder(L, a.productId))) return { drift: null, changed: false }; // o pagamento decide; vê depois
  let drift: string | null = null;
  if (delta !== 0) {
    const applied = await setJettBalance(L, a.productId, a.sku, delta, "Ajuste feito na loja virtual");
    await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId: a.productId }, data: { lastPushedQty: a.storeQty } });
    drift = `${a.sku} ${delta > 0 ? "+" : ""}${delta}${applied !== delta ? ` (o Jett só tinha ${-applied} para tirar)` : ""}`;
  }
  const p = await prisma.product.findUniqueOrThrow({ where: { id: a.productId }, select: { quantity: true } });
  const differs = Math.max(0, p.quantity) !== a.storeQty;
  if (differs) await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId: a.productId }, data: { pushPending: true } });
  return { drift, changed: delta !== 0 || differs };
}

async function logStoreDrift(L: Loaded, drifts: string[]) {
  if (!drifts.length) return;
  await logEvent(L, "ESTOQUE", `Ajuste feito direto na loja trazido para o Jett: ${drifts.join("; ")}. Fica no histórico do produto como "Ajuste feito na loja virtual".`, { href: "/estoque" });
}

/** A loja manda no estoque: iguala o saldo do Jett ao da loja (entrada ou saída de ajuste, com motivo). */
async function setJettBalance(L: Loaded, productId: string, sku: string, wanted: number, reason = "Saldo igualado ao da loja virtual"): Promise<number> {
  if (!wanted) return 0;
  let delta = wanted;
  await prisma.$transaction(async (tx) => {
    // não dá para tirar mais do que o Jett tem
    if (delta < 0) {
      const p = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { quantity: true } });
      delta = -Math.min(-delta, Math.max(0, p.quantity));
      if (!delta) return;
    }
    if (delta > 0) {
      await addLot(tx, L.ctx, { productId, warehouseId: await defaultWarehouseId(L.row.organizationId, tx), quantity: delta, unitCostCents: null, receivedAt: new Date(), sourceType: "ADJUSTMENT", reason, movementType: "ADJUSTMENT_IN" });
    } else {
      const takes = await consumeFifo(tx, L.ctx, { productId, warehouseId: null, quantity: -delta, productLabel: sku });
      for (const t of takes)
        await tx.inventoryMovement.create({ data: { organizationId: L.row.organizationId, productId, lotId: t.lotId, warehouseId: t.warehouseId, type: "ADJUSTMENT_OUT", quantityDelta: -t.quantity, reason, actorId: null } });
    }
    await audit(tx, L.ctx, "estoque.ajustar", "Product", productId, { delta, motivo: reason });
  });
  await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { pushPending: false } });
  return delta;
}

async function processProductRef(L: Loaded, externalId: string): Promise<string[]> {
  if (!L.options.catalog && !(L.options.stock && L.options.stockSource !== "JETT")) return [];
  const variants = await L.adapter.getProduct(L.conn, externalId);
  const drifts: string[] = [];
  let push = false;
  for (const v of variants) {
    const r = await upsertProduct(L, v, { allowCreate: L.options.catalog });
    if (r?.storeDrift) drifts.push(r.storeDrift);
    if (r?.stockChanged) push = true;
  }
  await logStoreDrift(L, drifts);
  if (push) await pushStock(L);
  return drifts;
}

// ------------------------------------------------------------------ clientes

async function upsertCustomer(L: Loaded, ext: ExtCustomer): Promise<{ id: string; created: boolean } | null> {
  const orgId = L.row.organizationId;
  const link = await prisma.storeCustomerLink.findUnique({ where: { connectionId_externalId: { connectionId: L.row.id, externalId: ext.externalId } } });
  if (link && (await prisma.customer.findFirst({ where: { id: link.customerId, organizationId: orgId }, select: { id: true } }))) return { id: link.customerId, created: false };
  const email = ext.email?.trim().toLowerCase() || null;
  let customerId: string | null = null;
  let created = false;
  if (email) customerId = (await prisma.customer.findFirst({ where: { organizationId: orgId, email }, select: { id: true } }))?.id ?? null;
  if (!customerId) {
    if (!L.options.customers) return null;
    const name = (ext.name || email || "Cliente da loja virtual").slice(0, 120);
    const c = await prisma.customer.create({
      data: {
        organizationId: orgId,
        name: name.length >= 2 ? name : "Cliente da loja virtual",
        email,
        phone: ext.phone?.slice(0, 40) ?? null,
        preferredChannel: "EMAIL",
        marketingAllowed: ext.acceptsMarketing === true,
        marketingUpdatedAt: ext.acceptsMarketing === null ? null : new Date(),
        notes: `Cadastro vindo da loja virtual (${L.adapter.name}).${ext.acceptsMarketing ? " Aceitou receber novidades na loja." : ""}`,
      },
    });
    await audit(prisma, L.ctx, "cliente.criar", "Customer", c.id, { origem: "loja virtual", marketing: c.marketingAllowed });
    customerId = c.id;
    created = true;
  }
  try {
    if (link) await prisma.storeCustomerLink.update({ where: { id: link.id }, data: { customerId } });
    else await prisma.storeCustomerLink.create({ data: { organizationId: orgId, connectionId: L.row.id, customerId, externalId: ext.externalId } });
  } catch (e) {
    if (!isUnique(e)) throw e;
  }
  return { id: customerId, created };
}

// ------------------------------------------------------------------ pedidos

export type IngestResult = "CRIADO" | "RASCUNHO" | "CANCELADO" | "IGNORADO" | "JA_EXISTE";

/** `historical`: item de pedido antigo que nem existe mais na loja vira produto inativo (não aparece como "acabou"). */
async function resolveLineProduct(L: Loaded, line: ExtLine, historical = false): Promise<string> {
  if (line.externalProductId) {
    const link = await prisma.storeProductLink.findUnique({ where: { connectionId_externalKey: { connectionId: L.row.id, externalKey: keyOf(line.externalProductId, line.externalVariantId) } } });
    if (link) return link.productId;
    // produto ainda não visto: busca na loja (traz SKU, nome e saldo certos)
    try {
      const variants = await L.adapter.getProduct(L.conn, line.externalProductId);
      const v = variants.find((x) => (x.externalVariantId ?? null) === (line.externalVariantId ?? null)) ?? (variants.length === 1 ? variants[0] : null);
      if (v) {
        const r = await upsertProduct(L, v, { allowCreate: true });
        if (r) return r.productId;
      }
    } catch (e) {
      if (!(e instanceof StoreApiError)) throw e;
    }
  }
  const ext: ExtProduct = { externalId: line.externalProductId ?? `linha-${cleanSku(line, L.row.platform, line.name.slice(0, 20))}`, externalVariantId: line.externalVariantId, sku: line.sku, name: line.name, baseName: null, variant: null, priceCents: line.unitPriceCents, stock: 0, active: true, category: null, description: "" };
  const r = await upsertProduct(L, ext, { allowCreate: true, inactive: historical });
  return r!.productId;
}

export async function ingestOrder(L: Loaded, ext: ExtOrder): Promise<{ result: IngestResult; orderId?: string }> {
  if (!L.options.orders) return { result: "IGNORADO" };
  const link = await prisma.storeOrderLink.findUnique({ where: { connectionId_externalId: { connectionId: L.row.id, externalId: ext.externalId } } });
  if (ext.status !== "PAID" && ext.status !== "CANCELLED") {
    if (!link) await markPending(L, ext);
    return { result: "IGNORADO" }; // espera o pagamento
  }
  // pago ou cancelado: o pedido deixa de estar "esperando" (a venda ou o cancelamento acerta o saldo)
  await prisma.storePendingOrder.deleteMany({ where: { connectionId: L.row.id, externalId: ext.externalId } });
  if (ext.status === "CANCELLED") {
    if (!link || !L.options.cancellations) return { result: "IGNORADO" };
    // reembolso total feito item a item (com devoluções): registra as devoluções em vez de cancelar a venda
    if (ext.refunds?.some((r) => r.lines.length)) {
      await applyRefunds(L, link.orderId, ext);
      if (await prisma.returnRecord.count({ where: { orderId: link.orderId } })) return { result: "JA_EXISTE", orderId: link.orderId };
    }
    return cancelFromStore(L, link.orderId, ext.number);
  }
  if (link) {
    await applyOrderUpdates(L, link.orderId, ext);
    return { result: "JA_EXISTE", orderId: link.orderId };
  }
  if (!ext.lines.length) return { result: "IGNORADO" };

  const orgId = L.row.organizationId;
  const customer = ext.customer ? await upsertCustomer(L, ext.customer) : null;
  const lines: { productId: string; quantity: number; unit: number }[] = [];
  for (const l of ext.lines) if (l.quantity > 0) lines.push({ productId: await resolveLineProduct(L, l), quantity: Math.round(l.quantity), unit: Math.max(0, l.unitPriceCents) });
  const products = new Map((await prisma.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } })).map((p) => [p.id, p]));
  const lineTotals = lines.map((l) => l.quantity * l.unit);
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const discount = Math.min(subtotal, Math.max(0, ext.discountCents));
  const parts = allocateProportional(discount, lineTotals);
  const platformName = L.adapter.name;
  const externalRef = `${L.row.platform}:${ext.externalId}`.slice(0, 80);
  const notes = `Pedido #${ext.number} da loja virtual (${platformName}).${ext.shippingCents ? ` Frete ${formatBRL(ext.shippingCents)} cobrado na loja (fora do total do Jett).` : ""}`;
  const at = new Date();

  const write = async (tx: Tx, confirm: boolean) => {
    const number = await nextNumber(tx, orgId, "order");
    const order = await tx.order.create({
      data: {
        organizationId: orgId,
        number,
        customerId: customer?.id ?? null,
        channel: "LOJA_VIRTUAL",
        warehouseId: await defaultWarehouseId(orgId, tx),
        paymentMethod: ext.payment ?? "OUTRO",
        receiptTracking: "TRACKED",
        subtotalCents: subtotal,
        discountCents: discount,
        totalCents: subtotal - discount,
        notes,
        externalRef,
        createdById: null,
        items: {
          create: lines.map((l, i) => {
            const p = products.get(l.productId)!;
            return { productId: p.id, skuSnapshot: p.sku, nameSnapshot: p.name, quantity: l.quantity, unitPriceCents: l.unit, discountCents: parts[i], totalCents: lineTotals[i] - parts[i], tracksStockSnapshot: p.tracksStock };
          }),
        },
      },
    });
    await tx.storeOrderLink.create({ data: { organizationId: orgId, connectionId: L.row.id, orderId: order.id, externalId: ext.externalId, externalNumber: ext.number.slice(0, 40) } });
    await audit(tx, L.ctx, "pedido.criar", "Order", order.id, { numero: number, total: order.totalCents, canal: "LOJA_VIRTUAL", loja: ext.number });
    if (!confirm) return { order, productIds: [] as string[] };
    const c = await confirmOrderTx(tx, L.ctx, order.id, at);
    if (c.order.totalCents > 0) {
      await tx.customerReceipt.create({ data: { organizationId: orgId, orderId: order.id, amountCents: c.order.totalCents, receivedAt: at, method: ext.payment ?? null, note: `Pago na loja virtual (pedido #${ext.number})`, externalRef: `loja:${externalRef}`.slice(0, 80) } });
      await audit(tx, L.ctx, "pedido.recebimento", "Order", order.id, { valor: c.order.totalCents, origem: "loja virtual" });
    }
    return { order: c.order, productIds: c.productIds };
  };

  let res: { order: { id: string; number: number; totalCents: number }; productIds: string[] };
  let draft = false;
  let fixes: string[] = [];
  try {
    res = await prisma.$transaction((tx) => write(tx, true));
  } catch (e) {
    if (isUnique(e)) return { result: "JA_EXISTE" };
    if (!(e instanceof AppError && e.code === "ESTOQUE_INSUFICIENTE")) throw e;
    // A loja já vendeu (a peça saiu de verdade): o saldo do Jett estava errado. Acerta e confirma a venda.
    try {
      res = await prisma.$transaction(async (tx) => {
        fixes = await coverShortage(tx, L, lines, products, ext.number);
        return write(tx, true);
      });
    } catch (e1) {
      if (isUnique(e1)) return { result: "JA_EXISTE" };
      if (!(e1 instanceof AppError && e1.code === "ESTOQUE_INSUFICIENTE")) throw e1;
      fixes = [];
      try {
        res = await prisma.$transaction((tx) => write(tx, false));
      } catch (e2) {
        if (isUnique(e2)) return { result: "JA_EXISTE" };
        throw e2;
      }
      draft = true;
    }
  }
  const who = ext.customer?.name ?? "comprador sem cadastro";
  const href = `/vendas/${res.order.id}`;
  if (draft) {
    await logEvent(L, "PEDIDO", `Pedido #${ext.number} de ${who} (${formatBRL(ext.totalCents)}) chegou pago, mas falta estoque no Jett. Ficou como rascunho #${res.order.number}: confira o estoque e confirme a venda.`, { ok: false, href });
    await notify(prisma, orgId, { type: "LOJA", title: `Pedido da loja sem estoque no Jett (#${ext.number})`, body: "Confira o estoque e confirme a venda.", entityType: "Order", entityId: res.order.id, href });
  } else {
    await logEvent(L, "PEDIDO", `Pedido #${ext.number} de ${who}${customer?.created ? " (cliente novo)" : ""} — ${ext.lines.map((l) => `${l.quantity}× ${l.sku ?? l.name}`).join(", ")} — ${formatBRL(ext.totalCents)} pago. Virou a venda #${res.order.number}.`, { href });
    await notify(prisma, orgId, { type: "LOJA", title: `Novo pedido da loja virtual #${ext.number}`, body: `${who} — ${formatBRL(res.order.totalCents)}`, entityType: "Order", entityId: res.order.id, href });
    if (fixes.length) {
      const fixHref = `/estoque/sku/${lines[0].productId}`;
      await logEvent(L, "AVISO", `Pedido #${ext.number} vendeu mais do que o Jett tinha em estoque: ${fixes.join("; ")}. A venda entrou mesmo assim e o saldo foi acertado. Vale contar a prateleira desse produto para ver por que estava diferente.`, { ok: false, href: fixHref });
      await notify(prisma, orgId, { type: "LOJA", title: `Saldo acertado pelo pedido da loja #${ext.number}`, body: `A loja vendeu ${fixes.join("; ")}. Confira a contagem.`, entityType: "Order", entityId: res.order.id, href: fixHref });
    }
  }
  // a loja já baixou o próprio saldo com esta venda: registra isso para não reenviar o mesmo número
  if (!draft) await shiftStoreSnapshot(L, lines, -1);
  if (res.productIds.length) {
    await recomputeProductsSafe(orgId, res.productIds);
  }
  // pedido que já chegou enviado ou com devolução (ex.: visto pela varredura depois)
  if (!draft) await applyOrderUpdates(L, res.order.id, ext);
  return { result: draft ? "RASCUNHO" : "CRIADO", orderId: res.order.id };
}

/**
 * Pedido pago ANTES da conexão: entra como venda já concluída e recebida, para relatórios, histórico do cliente
 * e ritmo de venda dos avisos de estoque. Não baixa estoque (o saldo da loja trazido na conexão já desconta
 * esta venda), não manda e-mail nem notificação.
 */
async function ingestHistoricalOrder(L: Loaded, ext: ExtOrder): Promise<{ created: boolean; totalCents: number; productIds: string[] }> {
  const none = { created: false, totalCents: 0, productIds: [] as string[] };
  if (ext.status !== "PAID" || !ext.lines.length) return none;
  if (await prisma.storeOrderLink.findUnique({ where: { connectionId_externalId: { connectionId: L.row.id, externalId: ext.externalId } } })) return none;
  const orgId = L.row.organizationId;
  const customer = L.options.customers && ext.customer ? await upsertCustomer(L, ext.customer) : null;
  const lines: { productId: string; quantity: number; unit: number }[] = [];
  for (const l of ext.lines) if (l.quantity > 0) lines.push({ productId: await resolveLineProduct(L, l, true), quantity: Math.round(l.quantity), unit: Math.max(0, l.unitPriceCents) });
  if (!lines.length) return none;
  const products = new Map((await prisma.product.findMany({ where: { id: { in: lines.map((l) => l.productId) } } })).map((p) => [p.id, p]));
  const lineTotals = lines.map((l) => l.quantity * l.unit);
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const discount = Math.min(subtotal, Math.max(0, ext.discountCents));
  const parts = allocateProportional(discount, lineTotals);
  const at = new Date(ext.createdAt);
  const externalRef = `${L.row.platform}:${ext.externalId}`.slice(0, 80);
  try {
    const total = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, orgId, "order");
      const order = await tx.order.create({
        data: {
          organizationId: orgId,
          number,
          customerId: customer?.id ?? null,
          channel: "LOJA_VIRTUAL",
          status: "CONFIRMED",
          fulfillmentStatus: "CONCLUIDO",
          warehouseId: await defaultWarehouseId(orgId, tx),
          paymentMethod: ext.payment ?? "OUTRO",
          receiptTracking: "TRACKED",
          subtotalCents: subtotal,
          discountCents: discount,
          totalCents: subtotal - discount,
          notes: `Pedido #${ext.number} da loja virtual (${L.adapter.name}), trazido como histórico na conexão. O estoque não foi mexido: o saldo da loja já descontava esta venda.`,
          externalRef,
          createdById: null,
          confirmedAt: at,
          createdAt: at,
          items: {
            create: lines.map((l, i) => {
              const p = products.get(l.productId)!;
              return { productId: p.id, skuSnapshot: p.sku, nameSnapshot: p.name, quantity: l.quantity, unitPriceCents: l.unit, discountCents: parts[i], totalCents: lineTotals[i] - parts[i], tracksStockSnapshot: p.tracksStock };
            }),
          },
        },
      });
      await tx.storeOrderLink.create({ data: { organizationId: orgId, connectionId: L.row.id, orderId: order.id, externalId: ext.externalId, externalNumber: ext.number.slice(0, 40), lastFulfillment: "CONCLUIDO" } });
      if (order.totalCents > 0) await tx.customerReceipt.create({ data: { organizationId: orgId, orderId: order.id, amountCents: order.totalCents, receivedAt: at, method: ext.payment ?? null, note: `Pago na loja virtual (pedido #${ext.number})`, externalRef: `loja:${externalRef}`.slice(0, 80) } });
      return order.totalCents;
    });
    return { created: true, totalCents: total, productIds: lines.map((l) => l.productId) };
  } catch (e) {
    if (isUnique(e)) return none;
    throw e;
  }
}

type HistoryState = { cursor: string | null; done: boolean; count: number; cents: number; live: number };
const HISTORY_DAYS = 365;

/**
 * Vendas antigas, em partes (retoma de onde parou). Pedidos de antes da conexão entram como histórico;
 * os que chegaram depois (webhook perdido durante a importação) entram como venda normal.
 */
/** Devolve true enquanto ainda faltar trazer vendas antigas. */
async function runHistory(L: Loaded, budgetMs: number): Promise<boolean> {
  if (!L.options.orders || !L.options.history) return false;
  const raw = JSON.parse(L.row.importState || "{}") as { history?: HistoryState };
  let st: HistoryState = { cursor: null, done: false, count: 0, cents: 0, live: 0, ...(raw.history ?? {}) };
  if (st.done) return false;
  if (budgetMs <= 0) return true;
  const start = Date.now();
  const cutoff = L.row.createdAt;
  const since = new Date(cutoff.getTime() - HISTORY_DAYS * 86_400_000);
  const touched = new Set<string>();
  const save = async () => {
    const fresh = await prisma.storeConnection.findUniqueOrThrow({ where: { id: L.row.id }, select: { importState: true } });
    const importState = JSON.stringify({ ...JSON.parse(fresh.importState || "{}"), history: st });
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importState } });
    L.row = { ...L.row, importState };
  };
  while (!st.done && Date.now() - start < budgetMs) {
    const page = await L.adapter.listOrders(L.conn, since, st.cursor);
    for (const o of page.items) {
      const created = new Date(o.createdAt);
      if (created < since) continue;
      if (created < cutoff) {
        const r = await ingestHistoricalOrder(L, o);
        if (r.created) {
          st.count++;
          st.cents += r.totalCents;
          r.productIds.forEach((id) => touched.add(id));
        }
      } else {
        const r = await ingestOrder(L, o);
        if (r.result === "CRIADO" || r.result === "RASCUNHO") st.live++;
      }
    }
    st = { ...st, cursor: page.next, done: !page.next };
    await save();
  }
  if (touched.size) await recomputeProductsSafe(L.row.organizationId, [...touched]);
  if (st.done) {
    await audit(prisma, L.ctx, "loja.historico", "StoreConnection", L.row.id, { pedidos: st.count, total: st.cents });
    await logEvent(
      L,
      "PEDIDO",
      st.count
        ? `${st.count} vendas dos últimos 12 meses trazidas como histórico (${formatBRL(st.cents)}). Já contam nos relatórios, no histórico de cada cliente e no ritmo de venda dos avisos de estoque. O estoque não foi mexido: o saldo da loja já desconta essas vendas.`
        : "Nenhuma venda paga nos últimos 12 meses para trazer como histórico.",
      { href: "/vendas", dedupKey: "historico" },
    );
  }
  return !st.done;
}

/** Saldo que falta no depósito para a loja ter vendido estas peças: cria a entrada de acerto (com o último custo conhecido). */
async function coverShortage(tx: Tx, L: Loaded, lines: { productId: string; quantity: number }[], products: Map<string, { id: string; sku: string; tracksStock: boolean }>, number: string) {
  const orgId = L.row.organizationId;
  const warehouseId = await defaultWarehouseId(orgId, tx);
  const need = new Map<string, number>();
  for (const l of lines) if (products.get(l.productId)?.tracksStock) need.set(l.productId, (need.get(l.productId) ?? 0) + l.quantity);
  const fixes: string[] = [];
  for (const [productId, qty] of need) {
    const have = (await tx.inventoryLot.aggregate({ where: { organizationId: orgId, productId, warehouseId, quantityRemaining: { gt: 0 } }, _sum: { quantityRemaining: true } }))._sum.quantityRemaining ?? 0;
    if (have >= qty) continue;
    const last = await tx.inventoryLot.findFirst({ where: { organizationId: orgId, productId, unitCostCents: { not: null } }, orderBy: [{ receivedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { unitCostCents: true } });
    const sku = products.get(productId)!.sku;
    await addLot(tx, L.ctx, { productId, warehouseId, quantity: qty - have, unitCostCents: last?.unitCostCents ?? null, receivedAt: new Date(), sourceType: "ADJUSTMENT", sourceRef: `loja:pedido:${number}`.slice(0, 80), reason: `Acerto automático: o pedido #${number} da loja vendeu ${qty} e o Jett tinha ${have}`, movementType: "ADJUSTMENT_IN" });
    await audit(tx, L.ctx, "estoque.ajustar", "Product", productId, { delta: qty - have, motivo: "acerto automático por pedido da loja", pedidoLoja: number });
    fixes.push(`${sku} (loja vendeu ${qty}, Jett tinha ${have})`);
  }
  return fixes;
}

/** Envio e devoluções informados pela loja para uma venda que já existe no Jett. Nunca interrompe o recebimento do pedido. */
async function applyOrderUpdates(L: Loaded, orderId: string, ext: ExtOrder) {
  try {
    if (ext.fulfillment) await applyFulfillment(L, orderId, ext, ext.fulfillment);
    if (ext.refunds?.length) await applyRefunds(L, orderId, ext);
  } catch (e) {
    await recordError(L, e, `Atualizar a venda do pedido #${ext.number}`);
  }
}

/** A loja marcou enviado (com rastreio) ou entregue: a venda acompanha, sem mandar de volta para a loja. */
async function applyFulfillment(L: Loaded, orderId: string, ext: ExtOrder, f: ExtFulfillment) {
  if (!L.options.fulfillment) return;
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, number: true, fulfillmentStatus: true, externalRef: true } });
  if (!o || o.status !== "CONFIRMED") return;
  // pedido trazido como histórico já fica concluído
  const to = f.status === "ENTREGUE" ? "CONCLUIDO" : "ENVIADO";
  if (o.fulfillmentStatus === to || !allowedFulfillment(o.fulfillmentStatus).includes(to)) return;
  // marca antes como "já sabido pela loja": o aviso automático Jett → loja não repete o mesmo status
  await prisma.storeOrderLink.update({ where: { orderId }, data: { lastFulfillment: to } });
  const track = f.trackingCode ? ` Rastreio ${f.carrier ? `${f.carrier} ` : ""}${f.trackingCode}.` : "";
  const note = `${to === "ENVIADO" ? "Enviado" : "Entregue ao cliente"}, informado pela loja virtual (pedido #${ext.number}).${track}`.slice(0, 500);
  const r = await updateFulfillment(L.ctx, orderId, to, note);
  if (r.already) return;
  await logEvent(
    L,
    "ENTREGA",
    to === "ENVIADO" ? `Pedido #${ext.number} marcado como enviado na loja.${track} A venda #${o.number} passou para “Enviado” no Jett.` : `Pedido #${ext.number} entregue, segundo a loja. A venda #${o.number} foi concluída: a tarefa de pós-venda e a pesquisa de satisfação já foram preparadas.`,
    { href: `/vendas/${orderId}`, dedupKey: `entrega:${ext.externalId}:${to}` },
  );
}

/**
 * Devolução/reembolso de parte do pedido feito na loja: cada reembolso entra uma vez só (dedupKey),
 * vira devolução no Jett (peça volta ao estoque se a loja devolveu ao estoque) e o valor sai do recebido.
 */
async function applyRefunds(L: Loaded, orderId: string, ext: ExtOrder) {
  if (!L.options.cancellations || !ext.refunds?.length) return;
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!o || o.status !== "CONFIRMED") return;
  for (const r of ext.refunds) {
    const dedupKey = `devolucao:${ext.externalId}:${r.externalId}`.slice(0, 190);
    if (await prisma.storeSyncEvent.findFirst({ where: { connectionId: L.row.id, dedupKey }, select: { id: true } })) continue;
    if (!r.lines.length) continue; // só dinheiro: nenhuma peça para devolver (o valor fica registrado na loja)
    const done: string[] = [];
    for (const line of r.lines) {
      let productId: string | null = null;
      if (line.externalProductId) {
        const pl = await prisma.storeProductLink.findUnique({ where: { connectionId_externalKey: { connectionId: L.row.id, externalKey: keyOf(line.externalProductId, line.externalVariantId) } } });
        productId = pl?.productId ?? null;
      }
      const fresh = await prisma.orderItem.findMany({ where: { orderId } });
      const it = fresh.find((i) => (productId ? i.productId === productId : !!line.sku && i.skuSnapshot === line.sku.toUpperCase()) && i.quantity > i.returnedQuantity);
      if (!it) continue;
      const qty = Math.min(Math.round(line.quantity), it.quantity - it.returnedQuantity);
      if (qty <= 0) continue;
      // a loja já somou a peça devolvida no próprio saldo: registra isso para não reenviar o mesmo número
      if (r.restock) await shiftStoreSnapshot(L, [{ productId: it.productId, quantity: qty }], 1);
      await registerReturn(L.ctx, { orderId, orderItemId: it.id, quantity: qty, condition: "VENDAVEL", restock: r.restock, registerRefund: true, note: `Devolução/reembolso feito na loja virtual (pedido #${ext.number})` });
      done.push(`${qty}× ${it.skuSnapshot}`);
    }
    if (!done.length) continue;
    await logEvent(
      L,
      "CANCELAMENTO",
      `Devolução na loja: ${done.join(", ")} do pedido #${ext.number}${r.amountCents ? `, reembolso de ${formatBRL(r.amountCents)}` : ""}. Registrada na venda #${o.number}: ${r.restock ? "as peças voltaram ao estoque e " : ""}o valor saiu do recebido.${r.restockUnknown ? ` A ${L.adapter.name} não informa se as peças voltaram ao estoque: se voltaram, registre a entrada em Estoque.` : ""}`,
      { href: `/vendas/${orderId}`, dedupKey, ok: !r.restockUnknown },
    );
    await notify(prisma, L.row.organizationId, { type: "LOJA", title: `Devolução na loja (pedido #${ext.number})`, body: `${done.join(", ")}. Venda #${o.number} atualizada.`, entityType: "Order", entityId: orderId, href: `/vendas/${orderId}` });
  }
}

/** Ajusta o "último saldo conhecido na loja" pelos itens de um pedido que a própria loja já movimentou. */
async function shiftStoreSnapshot(L: Loaded, lines: { productId: string; quantity: number }[], sign: 1 | -1) {
  for (const l of lines)
    await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId: l.productId, lastPushedQty: { not: null } }, data: { lastPushedQty: { increment: sign * l.quantity } } });
}

async function cancelFromStore(L: Loaded, orderId: string, number: string): Promise<{ result: IngestResult; orderId: string }> {
  const o = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!o || o.status === "CANCELLED") return { result: "JA_EXISTE", orderId };
  try {
    if (o.status === "CONFIRMED") await shiftStoreSnapshot(L, o.items.map((i) => ({ productId: i.productId, quantity: i.quantity })), 1);
    await cancelOrder(L.ctx, orderId, `Cancelado na loja virtual (pedido #${number})`);
  } catch (e) {
    if (e instanceof AppError) {
      await logEvent(L, "CANCELAMENTO", `Pedido #${number} foi cancelado na loja, mas a venda #${o.number} não pôde ser cancelada no Jett: ${e.message}`, { ok: false, href: `/vendas/${orderId}`, dedupKey: `cancel-falhou:${orderId}` });
      await notify(prisma, L.row.organizationId, { type: "LOJA", title: `Cancelamento da loja precisa de atenção (#${number})`, body: e.message, href: `/vendas/${orderId}` });
      return { result: "IGNORADO", orderId };
    }
    throw e;
  }
  await logEvent(L, "CANCELAMENTO", `Pedido #${number} cancelado na loja. A venda #${o.number} foi cancelada${o.status === "CONFIRMED" ? " e as peças voltaram para o estoque" : ""}.`, { href: `/vendas/${orderId}` });
  await notify(prisma, L.row.organizationId, { type: "LOJA", title: `Pedido #${number} cancelado na loja`, body: `Venda #${o.number} cancelada no Jett.`, href: `/vendas/${orderId}` });
  return { result: "CANCELADO", orderId };
}

/**
 * Pedido esperando pagamento: guarda quem comprou, o valor e o link (para o lembrete de Pix/boleto) e quais produtos
 * ele tem (no estoque, só importa quando os dois lados valem).
 */
async function markPending(L: Loaded, ext: ExtOrder) {
  if (ext.status !== "PENDING") return;
  const customer = ext.customer?.email ? await upsertCustomer(L, ext.customer).catch(() => null) : null;
  const info = { number: ext.number, customerId: customer?.id ?? null, totalCents: ext.totalCents, payment: ext.payment, payUrl: ext.paymentUrl ?? null };
  const ids = new Set<string>();
  // produtos só travam o acerto de saldo quando os dois lados valem no estoque
  const twoWay = L.options.stock && L.options.stockSource === "AMBOS";
  for (const l of twoWay ? ext.lines : []) {
    const byLink = l.externalProductId ? await prisma.storeProductLink.findUnique({ where: { connectionId_externalKey: { connectionId: L.row.id, externalKey: keyOf(l.externalProductId, l.externalVariantId) } }, select: { productId: true } }) : null;
    const id = byLink?.productId ?? (l.sku ? (await prisma.product.findUnique({ where: { organizationId_sku: { organizationId: L.row.organizationId, sku: l.sku } }, select: { id: true } }))?.id : null);
    if (id) ids.add(id);
  }
  if (!ids.size && !info.customerId) return;
  await prisma.storePendingOrder.upsert({
    where: { connectionId_externalId: { connectionId: L.row.id, externalId: ext.externalId } },
    create: { organizationId: L.row.organizationId, connectionId: L.row.id, externalId: ext.externalId, productIds: [...ids], ...info },
    update: { productIds: [...ids], ...info },
  });
}

// ------------------------------------------------------------------ carrinhos abandonados

async function ingestCart(L: Loaded, cart: ExtCart) {
  if (!L.options.carts || !cart.customer?.email || !cart.lines.length) return false;
  const customer = await upsertCustomer(L, cart.customer);
  if (!customer) return false;
  const fresh = await logEvent(L, "CARRINHO", "…", { dedupKey: `cart:${cart.externalId}` });
  if (!fresh) return false;
  const first = cart.lines[0];
  const title = `Carrinho abandonado na loja: ${first.name}${cart.lines.length > 1 ? ` e mais ${cart.lines.length - 1}` : ""}`.slice(0, 160);
  const c = await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } });
  const orgId = L.row.organizationId;
  await prisma.$transaction(async (tx) => {
    const op = await tx.opportunity.create({ data: { organizationId: orgId, customerId: c.id, title, estimatedValueCents: Math.max(0, cart.totalCents) } });
    await audit(tx, L.ctx, "oportunidade.criar", "Opportunity", op.id, { titulo: title, origem: "carrinho abandonado" });
  });
  // Automações › "Carrinho abandonado em sequência": lembrete programado conforme o modo escolhido
  const what = title.replace("Carrinho abandonado na loja: ", "");
  const note = await (await import("../automations/run"))
    .cartDetected(orgId, { connectionId: L.row.id, cartId: cart.externalId, customerId: c.id, customerName: c.name, productName: what, totalCents: cart.totalCents, recoveryUrl: cart.recoveryUrl, at: new Date(cart.updatedAt || Date.now()) })
    .catch((e) => (console.error("[loja] carrinho sem automação", e), "Virou oportunidade."));
  await prisma.storeSyncEvent.updateMany({
    where: { connectionId: L.row.id, dedupKey: `cart:${cart.externalId}` },
    data: { detail: `${c.name} deixou ${what} (${formatBRL(cart.totalCents)}) no carrinho. ${note}`, href: "/agentes?tab=automacoes&a=CARRINHO" },
  });
  return true;
}

// ------------------------------------------------------------------ Jett → loja

/** Envia para a loja o saldo dos produtos marcados como pendentes. Falhas ficam pendentes para a próxima vez. */
export async function pushStock(L: Loaded, limit = 60) {
  if (!L.options.stock || L.options.stockSource === "LOJA" || L.row.status !== "CONECTADA") return 0;
  const links = await prisma.storeProductLink.findMany({ where: { connectionId: L.row.id, pushPending: true }, take: limit, orderBy: { createdAt: "asc" } });
  if (!links.length) return 0;
  const products = new Map((await prisma.product.findMany({ where: { id: { in: links.map((l) => l.productId) } }, select: { id: true, sku: true, quantity: true, tracksStock: true } })).map((p) => [p.id, p]));
  const twoWay = L.options.stockSource === "AMBOS";
  const storeCache = new Map<string, ExtProduct[]>();
  const drifts: string[] = [];
  let sent = 0;
  for (const l of links) {
    const p = products.get(l.productId);
    if (!p || !p.tracksStock) {
      await prisma.storeProductLink.update({ where: { id: l.id }, data: { pushPending: false } });
      continue;
    }
    let known = l.lastPushedQty;
    let qty = Math.max(0, p.quantity);
    if (twoWay) {
      // antes de escrever, lê a loja: um ajuste feito lá não pode ser apagado pelo número do Jett
      if (await hasPendingOrder(L, l.productId)) continue; // fica pendente até o pagamento decidir
      let storeQty: number | null;
      try {
        if (!storeCache.has(l.externalId)) storeCache.set(l.externalId, await L.adapter.getProduct(L.conn, l.externalId));
        const vs = storeCache.get(l.externalId)!;
        storeQty = (vs.find((v) => (v.externalVariantId ?? null) === (l.externalVariantId ?? null)) ?? (vs.length === 1 ? vs[0] : null))?.stock ?? null;
      } catch (e) {
        await recordError(L, e, "Ler estoque da loja");
        if (e instanceof StoreApiError && e.authFailed) break;
        continue;
      }
      if (storeQty !== null) {
        if (known !== null && storeQty !== known) {
          const r = await absorbStoreChange(L, { productId: l.productId, sku: p.sku, storeQty, lastQty: known });
          if (r.drift) drifts.push(r.drift);
          qty = Math.max(0, (await prisma.product.findUniqueOrThrow({ where: { id: l.productId }, select: { quantity: true } })).quantity);
        }
        known = storeQty;
      }
    }
    if (qty !== known) {
      try {
        await L.adapter.setStock(L.conn, { externalId: l.externalId, externalVariantId: l.externalVariantId, quantity: qty });
      } catch (e) {
        await recordError(L, e, "Atualizar estoque na loja");
        if (e instanceof StoreApiError && e.authFailed) break;
        continue;
      }
      sent++;
    }
    await prisma.storeProductLink.update({ where: { id: l.id }, data: { pushPending: false, lastPushedQty: qty } });
  }
  await logStoreDrift(L, drifts);
  if (sent) await logEvent(L, "ESTOQUE", `Saldo de ${sent} produto(s) atualizado na loja.`);
  return sent;
}

/**
 * Chamado depois de qualquer mudança de estoque no Jett (venda, compra, devolução, ajuste, importação).
 * Nunca lança erro: a varredura periódica reenvia o que falhar.
 */
export async function queueStorePushSafe(orgId: string, productIds: string[]) {
  try {
    const row = await prisma.storeConnection.findUnique({ where: { organizationId: orgId } });
    if (!row || row.status !== "CONECTADA" || !row.importedAt) return;
    const o = parseOptions(row.options);
    if (!o.stock || o.stockSource === "LOJA") return;
    const r = await prisma.storeProductLink.updateMany({ where: { connectionId: row.id, productId: { in: productIds } }, data: { pushPending: true } });
    if (r.count) await pushStock(await load(row));
  } catch (e) {
    console.error("[loja] envio de estoque adiado", e);
  }
}

/**
 * Preço novo de um produto (ex.: promoção aprovada ou fim dela) vai para a loja virtual, se ela estiver ligada
 * com "Produtos e preços" e o produto estiver ligado a um produto da loja. Nunca lança erro.
 * Retorna "ENVIADO", "SEM_LOJA" (nada a fazer) ou "FALHOU" (a tela avisa para mudar à mão).
 */
export async function pushPriceSafe(orgId: string, productId: string): Promise<"ENVIADO" | "SEM_LOJA" | "FALHOU"> {
  try {
    const row = await prisma.storeConnection.findUnique({ where: { organizationId: orgId } });
    if (!row || row.status !== "CONECTADA" || !row.importedAt) return "SEM_LOJA";
    const L = await load(row);
    if (!L.options.catalog || !L.adapter.setPrice) return "SEM_LOJA";
    const link = await prisma.storeProductLink.findUnique({ where: { connectionId_productId: { connectionId: row.id, productId } } });
    if (!link) return "SEM_LOJA";
    const p = await prisma.product.findFirst({ where: { id: productId, organizationId: orgId }, select: { name: true, priceCents: true } });
    if (!p) return "SEM_LOJA";
    try {
      await L.adapter.setPrice(L.conn, { externalId: link.externalId, externalVariantId: link.externalVariantId, priceCents: p.priceCents });
    } catch (e) {
      await recordError(L, e, `Atualizar o preço de ${p.name} na loja`);
      return "FALHOU";
    }
    await prisma.storeProductLink.update({ where: { id: link.id }, data: { lastPushedPriceCents: p.priceCents } });
    await logEvent(L, "PRECO", `Preço de ${p.name} atualizado na loja: ${formatBRL(p.priceCents)}.`, { href: `/inventario/sku/${productId}` });
    return "ENVIADO";
  } catch (e) {
    console.error("[loja] preço não enviado", e);
    return "FALHOU";
  }
}

/** A equipe mudou o status de entrega de um pedido que veio da loja: avisa a loja (que avisa o cliente). */
export async function pushFulfillmentSafe(orgId: string, orderId: string, to: string) {
  try {
    if (to !== "ENVIADO" && to !== "CONCLUIDO") return;
    const link = await prisma.storeOrderLink.findUnique({ where: { orderId } });
    if (!link || link.lastFulfillment === to) return;
    const row = await prisma.storeConnection.findUnique({ where: { id: link.connectionId } });
    if (!row || row.organizationId !== orgId || row.status !== "CONECTADA") return;
    const L = await load(row);
    if (!L.options.fulfillment || !L.adapter.setFulfillment) return;
    try {
      await L.adapter.setFulfillment(L.conn, { externalOrderId: link.externalId, status: to });
    } catch (e) {
      await recordError(L, e, `Avisar a loja sobre o pedido #${link.externalNumber}`);
      return;
    }
    await prisma.storeOrderLink.update({ where: { id: link.id }, data: { lastFulfillment: to } });
    await logEvent(L, "ENTREGA", `Pedido #${link.externalNumber}: status “${FULFILLMENT_LABEL[to] ?? to}” enviado para a loja.`, { href: `/vendas/${orderId}` });
  } catch (e) {
    console.error("[loja] aviso de entrega não enviado", e);
  }
}

// ------------------------------------------------------------------ importação inicial (em etapas)

type ImportState = { phase: "PRODUTOS" | "CLIENTES" | "FIM"; cursor: string | null; linked: number; created: number; costFilled: number; stockDiff: number; customersNew: number; customersLinked: number; pages: number };
const freshImport = (): ImportState => ({ phase: "PRODUTOS", cursor: null, linked: 0, created: 0, costFilled: 0, stockDiff: 0, customersNew: 0, customersLinked: 0, pages: 0 });

/** Processa páginas até o tempo acabar. A tela chama de novo até `done`. */
export async function runImport(L: Loaded, budgetMs = 20_000) {
  const start = Date.now();
  let st: ImportState = { ...freshImport(), ...(JSON.parse(L.row.importState || "{}") as Partial<ImportState>) };
  while (st.phase !== "FIM" && Date.now() - start < budgetMs) {
    if (st.phase === "PRODUTOS") {
      if (!L.options.catalog && !L.options.stock) {
        st = { ...st, phase: "CLIENTES", cursor: null };
        continue;
      }
      const page = await L.adapter.listProducts(L.conn, st.cursor);
      for (const p of page.items) {
        const r = await upsertProduct(L, p, { allowCreate: L.options.catalog });
        if (!r) continue;
        if (r.created) st.created++;
        if (r.costFilled) st.costFilled++;
        else if (r.linked) st.linked++;
        if (r.stockChanged) st.stockDiff++;
      }
      st = { ...st, cursor: page.next, pages: st.pages + 1, phase: page.next ? "PRODUTOS" : "CLIENTES" };
      if (!page.next) st.cursor = null;
    } else if (st.phase === "CLIENTES") {
      if (!L.options.customers || !L.adapter.listCustomers) {
        st = { ...st, phase: "FIM", cursor: null };
        continue;
      }
      const page = await L.adapter.listCustomers(L.conn, st.cursor);
      for (const c of page.items) {
        const r = await upsertCustomer(L, c);
        if (r?.created) st.customersNew++;
        else if (r) st.customersLinked++;
      }
      st = { ...st, cursor: page.next, pages: st.pages + 1, phase: page.next ? "CLIENTES" : "FIM" };
    }
    // preserva o que mais estiver guardado no mesmo campo (ex.: progresso das vendas antigas)
    const fresh = await prisma.storeConnection.findUniqueOrThrow({ where: { id: L.row.id }, select: { importState: true } });
    const f = JSON.parse(fresh.importState || "{}") as Record<string, unknown>;
    const importState = JSON.stringify({ ...f, ...st, history: f.history, webhooksAt: f.webhooksAt, reconcile: f.reconcile });
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importState } });
    L.row = { ...L.row, importState };
  }
  if (st.phase === "FIM" && !L.row.importedAt) {
    const now = new Date();
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importedAt: now, lastSyncAt: now, lastOrderSyncAt: now, lastCartSyncAt: now } });
    L.row = { ...L.row, importedAt: now };
    const parts = [
      (L.options.catalog || L.options.stock) && `${st.linked + st.created} produtos sincronizados (${st.linked} já existiam no Jett e foram ligados pelo SKU; ${st.created} criados a partir da loja${st.costFilled ? `, ${st.costFilled} já com custo` : ""})`,
      L.options.stock && st.stockDiff && `${st.stockDiff} saldo(s) diferente(s) ${L.options.stockSource === "LOJA" ? "igualados no Jett ao saldo da loja" : "corrigidos na loja com o saldo do Jett"}`,
      L.options.customers && `${st.customersNew + st.customersLinked} clientes (${st.customersLinked} já existiam e foram juntados pelo e-mail)`,
    ].filter(Boolean);
    await logEvent(L, "CATALOGO", `Importação concluída: ${parts.join("; ") || "nada a trazer"}.${L.options.orders ? ` A partir de agora, cada pedido pago na loja entra em Vendas sozinho.${L.options.history ? " As vendas dos últimos 12 meses chegam em seguida, como histórico." : ""}` : ""}`, { href: "/estoque", dedupKey: "importacao" });
    const noCost = st.created - (st.costFilled ?? 0);
    if (noCost > 0) await logEvent(L, "CATALOGO", `${noCost} produtos vieram sem custo de compra (a ${L.adapter.name} não informou). Informe o custo em Estoque para o lucro sair certo.`, { ok: false, href: "/estoque", dedupKey: "importacao:custo" });
    await notify(prisma, L.row.organizationId, { type: "LOJA", title: "Loja virtual sincronizada", body: parts.join("; "), href: "/configuracoes?tab=loja" });
    await pushStock(L, 200);
  }
  return { done: st.phase === "FIM", progress: st };
}

// ------------------------------------------------------------------ varredura (rede de segurança)

/** Uma rodada para uma conexão: importa o que faltar, busca pedidos perdidos, carrinhos e envia saldos pendentes. */
export async function syncConnection(L: Loaded, budgetMs = 20_000) {
  if (L.row.status !== "CONECTADA") return { skipped: "pausada" as const };
  if (!(await orgActive(L.row.organizationId))) return { skipped: "assinatura" as const };
  try {
    const began = Date.now();
    if (!L.row.importedAt) {
      const r = await runImport(L, budgetMs);
      if (!r.done) return { importing: true, progress: r.progress };
    }
    // vendas antigas (uma vez, em partes): metade do tempo que sobrou, o resto fica para a próxima rodada
    const historyPending = await runHistory(L, Math.floor((budgetMs - (Date.now() - began)) / 2));
    const startedAt = new Date();
    let orders = 0;
    if (L.options.orders) {
      const since = new Date((L.row.lastOrderSyncAt ?? L.row.importedAt ?? L.row.createdAt).getTime() - 15 * 60_000);
      let cursor: string | null = null;
      for (let page = 0; page < 5; page++) {
        const r = await L.adapter.listOrders(L.conn, since, cursor);
        for (const o of r.items) {
          const x = await ingestOrder(L, o);
          if (x.result === "CRIADO" || x.result === "RASCUNHO" || x.result === "CANCELADO") orders++;
        }
        cursor = r.next;
        if (!cursor) break;
      }
      await prisma.storeConnection.update({ where: { id: L.row.id }, data: { lastOrderSyncAt: startedAt } });
    }
    let carts = 0;
    if (L.options.carts && L.adapter.listAbandonedCarts) {
      const since = L.row.lastCartSyncAt ?? L.row.importedAt ?? L.row.createdAt;
      for (const c of await L.adapter.listAbandonedCarts(L.conn, since)) if (await ingestCart(L, c)) carts++;
      await prisma.storeConnection.update({ where: { id: L.row.id }, data: { lastCartSyncAt: startedAt } });
    }
    // depois dos pedidos (que já descontam as vendas): confere os saldos da loja para achar ajustes feitos lá
    const adjusted = await reconcileStock(L, budgetMs - (Date.now() - began) - 3_000);
    const pushed = await pushStock(L, 200);
    await refreshWebhooksDaily(L);
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { lastSyncAt: new Date(), errorCount: 0 } });
    if (L.row.errorCount > 0) await (await import("../automations/run")).resolveSyncIssues(L.row.organizationId, "a sincronização seguinte deu certo").catch(() => 0);
    return { orders, carts, pushed, adjusted, historyPending };
  } catch (e) {
    await recordError(L, e, "Sincronizar com a loja");
    return { error: true };
  }
}

/**
 * Modo "os dois valem": passa pelos produtos da loja (em partes, continuando de onde parou) e traz para o Jett
 * o que foi ajustado direto lá. Uma volta completa no máximo uma vez por minuto.
 */
async function reconcileStock(L: Loaded, budgetMs: number): Promise<number> {
  if (!L.options.stock || L.options.stockSource !== "AMBOS" || budgetMs <= 0) return 0;
  type St = { cursor: string | null; doneAt: string | null };
  const raw = JSON.parse(L.row.importState || "{}") as { reconcile?: St };
  let st: St = { cursor: null, doneAt: null, ...(raw.reconcile ?? {}) };
  if (!st.cursor && st.doneAt && Date.now() - new Date(st.doneAt).getTime() < 60_000) return 0;
  const start = Date.now();
  const drifts: string[] = [];
  do {
    const page = await L.adapter.listProducts(L.conn, st.cursor);
    for (const p of page.items) {
      const r = await upsertProduct(L, p, { allowCreate: L.options.catalog });
      if (r?.storeDrift) drifts.push(r.storeDrift);
    }
    st = page.next ? { cursor: page.next, doneAt: st.doneAt } : { cursor: null, doneAt: new Date().toISOString() };
  } while (st.cursor && Date.now() - start < budgetMs);
  const fresh = await prisma.storeConnection.findUniqueOrThrow({ where: { id: L.row.id }, select: { importState: true } });
  const importState = JSON.stringify({ ...JSON.parse(fresh.importState || "{}"), reconcile: st });
  await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importState } });
  L.row = { ...L.row, importState };
  // pedidos parados há mais de uma semana sem pagar nem cancelar não seguram mais nada
  await prisma.storePendingOrder.deleteMany({ where: { connectionId: L.row.id, createdAt: { lt: new Date(Date.now() - PENDING_DAYS * 86_400_000) } } });
  await logStoreDrift(L, drifts);
  return drifts.length;
}

/** Recadastra os avisos automáticos uma vez por dia (a VTEX apaga avisos parados há 3 dias). Idempotente nos adaptadores. */
async function refreshWebhooksDaily(L: Loaded) {
  if (!L.adapter.registerWebhooks) return;
  const st = JSON.parse(L.row.importState || "{}") as { webhooksAt?: string };
  if (st.webhooksAt && Date.now() - new Date(st.webhooksAt).getTime() < 20 * 3600_000) return;
  try {
    await L.adapter.registerWebhooks(L.conn);
    const fresh = await prisma.storeConnection.findUniqueOrThrow({ where: { id: L.row.id }, select: { importState: true } });
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importState: JSON.stringify({ ...JSON.parse(fresh.importState || "{}"), webhooksAt: new Date().toISOString() }) } });
  } catch (e) {
    await recordError(L, e, "Renovar avisos automáticos");
  }
}

/** Cron: todas as lojas conectadas. */
export async function runStoreCron(budgetPerStoreMs = 15_000, opts: { minAgeMs?: number; budgetMs?: number } = {}) {
  const began = Date.now();
  // no agendador frequente: só as lojas que não sincronizam há um tempo (no máximo uma vez por hora cada)
  const stale = opts.minAgeMs ? { OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(Date.now() - opts.minAgeMs) } }] } : {};
  const rows = await prisma.storeConnection.findMany({ where: { status: "CONECTADA", ...stale }, orderBy: { lastSyncAt: { sort: "asc", nulls: "first" } }, take: 200 });
  let synced = 0;
  for (const row of rows) {
    if (opts.budgetMs && Date.now() - began > opts.budgetMs - budgetPerStoreMs) break;
    const r = await syncConnection(await load(row), budgetPerStoreMs);
    if (!("error" in r)) synced++;
  }
  return { stores: rows.length, synced };
}

// ------------------------------------------------------------------ webhooks

export async function handleWebhook(connectionId: string, req: IncomingRequest) {
  const row = await prisma.storeConnection.findUnique({ where: { id: connectionId } });
  if (!row) throw notFound("Conexão");
  const L = await load(row);
  if (!L.adapter.verifyWebhook(L.conn, req)) throw new AppError(401, "Assinatura inválida.", "NAO_AUTORIZADO");
  const events = await L.adapter.parseWebhook(L.conn, req);
  if (row.status !== "CONECTADA" || !(await orgActive(row.organizationId)) || !row.importedAt) {
    if (events.some((e) => e.kind === "UNINSTALLED")) await markUninstalled(L);
    return { received: events.length, processed: 0 }; // a varredura recupera os pedidos depois
  }
  let processed = 0;
  for (const ev of events) {
    try {
      if (ev.kind === "ORDER") await ingestOrder(L, ev.order);
      else if (ev.kind === "ORDER_REF") {
        const o = await L.adapter.getOrder(L.conn, ev.externalId);
        if (o) await ingestOrder(L, o);
      } else if (ev.kind === "PRODUCT") await processProductRef(L, ev.externalId);
      else if (ev.kind === "CUSTOMER") {
        if (L.options.customers) await upsertCustomer(L, ev.customer);
      } else if (ev.kind === "CART") await ingestCart(L, ev.cart);
      else if (ev.kind === "UNINSTALLED") await markUninstalled(L);
      else continue;
      processed++;
    } catch (e) {
      await recordError(L, e, "Processar aviso da loja");
    }
  }
  return { received: events.length, processed };
}

async function markUninstalled(L: Loaded) {
  await prisma.storeConnection.update({ where: { id: L.row.id }, data: { status: "ERRO", lastError: "A loja removeu o acesso do Jett. Conecte de novo para voltar a sincronizar." } });
  await logEvent(L, "CONEXAO", "A loja removeu o acesso do Jett (aplicativo desinstalado ou acesso revogado).", { ok: false });
  await notify(prisma, L.row.organizationId, { type: "LOJA", title: "A loja virtual removeu o acesso do Jett", body: "Conecte de novo em Configurações → Loja virtual.", href: "/configuracoes?tab=loja" });
}

// ------------------------------------------------------------------ API própria (site da loja envia ao Jett)

export async function loadByApiToken(token: string) {
  if (!token.startsWith("jett_") || token.length < 20) return null;
  const row = await prisma.storeConnection.findUnique({ where: { apiTokenHash: sha256(token) } });
  if (!row || row.platform !== "API") return null;
  return load(row);
}

export async function apiIngestOrder(L: Loaded, ext: ExtOrder) {
  if (L.row.status !== "CONECTADA") throw new AppError(409, "A sincronização está pausada na loja.", "PAUSADA");
  if (!(await orgActive(L.row.organizationId))) throw new AppError(402, "A conta Jett desta loja está suspensa.", "ASSINATURA_SUSPENSA");
  if (!L.row.importedAt) {
    const now = new Date();
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importedAt: now } });
    L.row = { ...L.row, importedAt: now };
  }
  return ingestOrder(L, ext);
}

export async function apiStock(L: Loaded) {
  const products = await prisma.product.findMany({ where: { organizationId: L.row.organizationId, active: true }, select: { sku: true, name: true, priceCents: true, quantity: true, tracksStock: true }, orderBy: { sku: "asc" }, take: 5000 });
  return products.map((p) => ({ sku: p.sku, nome: p.name, preco: p.priceCents / 100, estoque: p.tracksStock ? Math.max(0, p.quantity) : null }));
}

// ------------------------------------------------------------------ telas (sessão da equipe)

export function publicView(L: Loaded) {
  const { row } = L;
  return {
    id: row.id,
    platform: row.platform,
    platformName: L.adapter.name,
    auth: L.adapter.auth,
    status: row.status,
    storeUrl: row.storeUrl,
    storeName: row.storeName,
    credentialHint: row.credentialHint,
    options: L.options,
    importedAt: row.importedAt,
    importState: JSON.parse(row.importState || "{}") as Partial<ImportState>,
    lastSyncAt: row.lastSyncAt,
    lastError: row.lastError,
    createdAt: row.createdAt,
    canPublish: !!L.adapter.createProduct,
    canFulfill: !!L.adapter.setFulfillment,
    hasWebhooks: !!L.adapter.registerWebhooks || row.platform === "API",
    api: row.platform === "API" ? { ordersUrl: `${appUrl()}/api/lojas/externa/pedidos`, stockUrl: `${appUrl()}/api/lojas/externa/estoque` } : null,
  };
}

export async function getStoreStatus(ctx: Ctx) {
  const L = await loadForOrg(ctx.orgId);
  const platforms = listPlatforms();
  const active = await orgActive(ctx.orgId);
  if (!L) return { connection: null, platforms, active, events: [], stats: null, onlyInJett: [], simulation: simulationAllowed() };
  const [events, products, orders, customers, onlyInJett] = await Promise.all([
    prisma.storeSyncEvent.findMany({ where: { connectionId: L.row.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.storeProductLink.count({ where: { connectionId: L.row.id } }),
    prisma.storeOrderLink.findMany({ where: { connectionId: L.row.id }, select: { orderId: true } }),
    prisma.storeCustomerLink.count({ where: { connectionId: L.row.id } }),
    prisma.product.findMany({ where: { organizationId: ctx.orgId, active: true, id: { notIn: (await prisma.storeProductLink.findMany({ where: { connectionId: L.row.id }, select: { productId: true } })).map((x) => x.productId) } }, select: { id: true, sku: true, name: true }, orderBy: { sku: "asc" }, take: 200 }),
  ]);
  const ids = orders.map((o) => o.orderId);
  // pedidos desde a conexão × vendas antigas trazidas como histórico
  const [sales, history] = await Promise.all([
    prisma.order.aggregate({ where: { id: { in: ids }, status: "CONFIRMED", createdAt: { gte: L.row.createdAt } }, _sum: { totalCents: true }, _count: true }),
    prisma.order.count({ where: { id: { in: ids }, status: "CONFIRMED", createdAt: { lt: L.row.createdAt } } }),
  ]);
  return {
    connection: publicView(L),
    platforms,
    active,
    events: events.map((e) => ({ id: e.id, at: e.createdAt, kind: e.kind, ok: e.ok, detail: e.detail, href: e.href })),
    stats: { products, onlyInJett: onlyInJett.length, orders: sales._count, revenueCents: sales._sum.totalCents ?? 0, historyOrders: history, customers },
    onlyInJett,
    simulation: simulationAllowed(),
  };
}

async function requireL(ctx: Ctx) {
  const L = await loadForOrg(ctx.orgId);
  if (!L) throw badRequest("Nenhuma loja virtual conectada.");
  return L;
}

const STOCK_SOURCE_LOG: Record<StoreOptions["stockSource"], string> = {
  AMBOS: "Estoque nos dois sentidos: o que muda no Jett vai para a loja, e o ajuste feito direto na loja vem para o Jett.",
  JETT: "O Jett passa a mandar no estoque: o saldo daqui vai para a loja.",
  LOJA: "A loja passa a mandar no estoque: o saldo da loja vem para o Jett.",
};

export async function updateStoreOptions(ctx: Ctx, patch: unknown) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores alteram a integração.");
  const L = await requireL(ctx);
  const next = storeOptionsSchema.parse({ ...L.options, ...(patch as object) });
  await prisma.storeConnection.update({ where: { id: L.row.id }, data: { options: JSON.stringify(next) } });
  const changed = (Object.keys(STORE_OPTION_LABEL) as (keyof typeof STORE_OPTION_LABEL)[]).filter((k) => next[k] !== L.options[k]);
  for (const k of changed) await logEvent(L, "CONEXAO", `${STORE_OPTION_LABEL[k]}: ${next[k] ? "ligado" : "desligado"}${ctx.userName ? ` por ${ctx.userName}` : ""}.`);
  if (next.stockSource !== L.options.stockSource) await logEvent(L, "ESTOQUE", STOCK_SOURCE_LOG[next.stockSource]);
  await audit(prisma, ctx, "loja.opcoes", "StoreConnection", L.row.id, next);
  if (next.chat && !L.options.chat) await installChatSafe({ ...L, options: next });
  const was = L.options.stock ? L.options.stockSource : null;
  if (next.stock && next.stockSource !== "LOJA" && was !== next.stockSource && !(was === "AMBOS" && next.stockSource === "JETT")) {
    // o saldo de referência da loja pode estar velho: o próximo envio lê a loja e parte do número do Jett
    await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id }, data: { pushPending: true, ...(next.stockSource === "AMBOS" ? { lastPushedQty: null } : {}) } });
    // já marca o ponto de partida (lê a loja e envia o saldo do Jett), para o próximo ajuste feito lá ser reconhecido
    if (L.row.importedAt) {
      try {
        await pushStock({ ...L, options: next }, 200);
      } catch (e) {
        console.error("[loja] envio de estoque adiado", e);
      }
    }
  }
  return { options: next };
}

export async function setStorePaused(ctx: Ctx, paused: boolean) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores alteram a integração.");
  const L = await requireL(ctx);
  if (!paused && L.row.status === "ERRO" && L.adapter.auth === "OAUTH") throw badRequest("O acesso à loja caiu. Desconecte e conecte de novo para autorizar outra vez.");
  const row = await prisma.storeConnection.update({ where: { id: L.row.id }, data: { status: paused ? "PAUSADA" : "CONECTADA", ...(paused ? {} : { lastError: null, errorCount: 0 }) } });
  await logEvent(L, "CONEXAO", paused ? "Sincronização pausada. A loja continua vendendo; nada é trocado até retomar." : "Sincronização retomada.", { ok: !paused });
  await audit(prisma, ctx, paused ? "loja.pausar" : "loja.retomar", "StoreConnection", L.row.id, {});
  if (!paused) await syncConnection(await load(row), 15_000);
}

export async function disconnectStore(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores desconectam a loja virtual.");
  const L = await requireL(ctx);
  if (L.adapter.disconnect) {
    try {
      await L.adapter.disconnect(L.conn);
    } catch (e) {
      console.error("[loja] desconexão na plataforma falhou (seguindo)", e instanceof Error ? e.message : e);
    }
  }
  await prisma.storeConnection.delete({ where: { id: L.row.id } });
  await audit(prisma, ctx, "loja.desconectar", "StoreConnection", L.row.id, { plataforma: L.row.platform, loja: L.row.storeUrl });
}

/** Botão "Conferir agora" e o laço da importação inicial na tela. */
export async function syncNow(ctx: Ctx) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores sincronizam a loja.");
  const L = await requireL(ctx);
  return syncConnection(L, 20_000);
}

export async function publishProducts(ctx: Ctx, productIds: string[]) {
  assertCan(ctx, "inventory:write", "Seu perfil não pode publicar produtos na loja.");
  const L = await requireL(ctx);
  if (!L.adapter.createProduct) throw badRequest(`A ${L.adapter.name} não permite que o Jett crie produtos. Cadastre na loja com o mesmo SKU que o Jett liga sozinho.`);
  if (!L.options.catalog) throw badRequest("Ligue “Produtos e preços” para publicar produtos na loja.");
  const products = await prisma.product.findMany({ where: { organizationId: ctx.orgId, id: { in: productIds.slice(0, 50) }, active: true } });
  const done: string[] = [];
  for (const p of products) {
    if (await prisma.storeProductLink.findUnique({ where: { connectionId_productId: { connectionId: L.row.id, productId: p.id } } })) continue;
    try {
      const r = await L.adapter.createProduct(L.conn, { sku: p.sku, name: p.name, priceCents: p.priceCents, stock: p.tracksStock ? Math.max(0, p.quantity) : null, description: p.description });
      await prisma.storeProductLink.create({ data: { organizationId: ctx.orgId, connectionId: L.row.id, productId: p.id, externalId: r.externalId, externalVariantId: r.externalVariantId, externalKey: keyOf(r.externalId, r.externalVariantId), lastPushedQty: p.tracksStock ? Math.max(0, p.quantity) : null, lastPushedPriceCents: p.priceCents } });
      done.push(p.sku);
    } catch (e) {
      await recordError(L, e, `Publicar ${p.sku} na loja`);
    }
  }
  if (done.length) await logEvent(L, "CATALOGO", `Publicados na loja: ${done.join(", ")}. Revise fotos e descrição na loja antes de mostrar aos clientes.`);
  await audit(prisma, ctx, "loja.publicar", "StoreConnection", L.row.id, { skus: done });
  return { published: done.length };
}

// -------- loja de teste: eventos que "acontecem na loja"

export type SimKind = "PEDIDO" | "SEM_SALDO" | "ENVIO" | "DEVOLUCAO" | "CANCELAMENTO" | "CARRINHO" | "AJUSTE_LOJA";

export async function simulateEvent(ctx: Ctx, kind: SimKind): Promise<{ result: IngestResult; orderId?: string }> {
  assertCan(ctx, "settings:write");
  const L = await requireL(ctx);
  if (L.row.platform !== "SIMULACAO") throw badRequest("Só a loja de teste aceita eventos simulados.");
  if (!L.row.importedAt) throw badRequest("Espere a importação inicial terminar.");
  if (!(await orgActive(ctx.orgId))) throw new AppError(402, "A conta está aguardando pagamento: a loja só sincroniza depois da liberação.", "ASSINATURA_SUSPENSA");
  if (kind === "PEDIDO") {
    const o = await simulateStoreOrder(L.conn);
    return ingestOrder(L, o);
  }
  if (kind === "SEM_SALDO") {
    // o item com menos saldo no Jett: a loja vende 1 a mais do que o Jett tem
    const links = await prisma.storeProductLink.findMany({ where: { connectionId: L.row.id }, select: { externalId: true, productId: true } });
    const prods = await prisma.product.findMany({ where: { id: { in: links.map((l) => l.productId) }, tracksStock: true, active: true }, select: { id: true, quantity: true }, orderBy: { quantity: "asc" }, take: 1 });
    if (!prods.length) throw badRequest("Nenhum produto da loja controla estoque.");
    const link = links.find((l) => l.productId === prods[0].id)!;
    const o = await simulateStoreOrder(L.conn, { externalId: link.externalId, quantity: Math.max(0, prods[0].quantity) + 1 });
    return ingestOrder(L, o);
  }
  if (kind === "ENVIO" || kind === "DEVOLUCAO") {
    const links = await prisma.storeOrderLink.findMany({ where: { connectionId: L.row.id }, orderBy: { createdAt: "desc" }, take: 30 });
    // só pedidos feitos depois da conexão (os do histórico já estão concluídos)
    const orders = new Map((await prisma.order.findMany({ where: { id: { in: links.map((l) => l.orderId) }, status: "CONFIRMED", createdAt: { gte: L.row.createdAt } }, select: { id: true, fulfillmentStatus: true } })).map((o) => [o.id, o]));
    const live = links.filter((l) => orders.has(l.orderId));
    const target = kind === "ENVIO" ? live.find((l) => orders.get(l.orderId)!.fulfillmentStatus !== "CONCLUIDO") : live[0];
    if (!target) throw badRequest(kind === "ENVIO" ? "Nenhum pedido da loja esperando envio. Simule uma compra primeiro." : "Nenhum pedido da loja para devolver. Simule uma compra primeiro.");
    const o = kind === "ENVIO" ? await simulateStoreShipment(L.conn, target.externalId) : await simulateStoreRefund(L.conn, target.externalId);
    if (!o) throw badRequest("A loja de teste não tem mais o que fazer com este pedido. Simule uma compra nova.");
    return ingestOrder(L, o);
  }
  if (kind === "AJUSTE_LOJA") {
    // alguém mexeu no estoque direto no painel da loja (contagem, avaria, mercadoria lançada lá)
    const links = await prisma.storeProductLink.findMany({ where: { connectionId: L.row.id }, select: { externalId: true, productId: true } });
    const free = [];
    for (const l of links) if (!(await hasPendingOrder(L, l.productId))) free.push(l.externalId);
    const edit = await simulateStoreStockEdit(L.conn, free);
    if (!edit) throw badRequest("Nenhum produto da loja de teste para ajustar.");
    const drifts = await processProductRef(L, edit.externalId);
    return { result: drifts.length ? "CRIADO" : "IGNORADO" };
  }
  if (kind === "CANCELAMENTO") {
    const lastLink = await prisma.storeOrderLink.findFirst({ where: { connectionId: L.row.id }, orderBy: { createdAt: "desc" } });
    const o = await simulateStoreCancel(L.conn, lastLink?.externalId);
    if (!o) throw badRequest("Nenhum pedido da loja de teste para cancelar. Simule uma compra primeiro.");
    return ingestOrder(L, o);
  }
  const cart = await simulateStoreCart(L.conn);
  return { result: (await ingestCart(L, cart)) ? "CRIADO" : "IGNORADO" } as const;
}
