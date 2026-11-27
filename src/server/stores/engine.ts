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
import { addLot, consumeFifo, defaultWarehouseId, notifyIfLowStock } from "../services/inventory";
import { confirmOrderTx, cancelOrder, nextNumber } from "../services/sales";
import { createEmailDraftTx } from "../services/mailx";
import { getOrg } from "../services/settings";
import { isLocked, syncSubscription } from "../billing/service";
import { recomputeProductsSafe } from "../services/intelligence";
import { supplierRestockCheckSafe } from "../agents/restock";
import { hint, randomToken, seal, sealJson, sha256, unseal, unsealJson } from "./crypto";
import { StoreApiError, cleanStoreUrl } from "./http";
import { parseOptions, storeOptionsSchema, STORE_OPTION_LABEL, type StoreOptions } from "./options";
import { adapterFor, AUTH_LABEL, isPlatform, PLATFORM_ORDER } from "./registry";
import { simulateStoreCancel, simulateStoreCart, simulateStoreOrder, simulationAllowed } from "./adapters/simulacao";
import type { ConnectResult, ExtCart, ExtCustomer, ExtLine, ExtOrder, ExtProduct, IncomingRequest, StoreAdapter, StoreConn, StorePlatform } from "./types";

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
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
  if (fresh && auth) await notify(prisma, L.row.organizationId, { type: "LOJA", title: "A loja virtual parou de sincronizar", body: msg, href: "/configuracoes?tab=loja" });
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

type ProductResult = { productId: string; created: boolean; linked: boolean; stockChanged: boolean };

/** Liga (ou cria) o produto do Jett correspondente a uma variação da loja. Trata o saldo conforme quem manda no estoque. */
async function upsertProduct(L: Loaded, ext: ExtProduct, opts: { allowCreate: boolean }): Promise<ProductResult | null> {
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
            active: ext.active,
          },
        });
        if (ext.stock !== null && ext.stock > 0)
          await addLot(tx, L.ctx, { productId: p.id, warehouseId: await defaultWarehouseId(orgId, tx), quantity: ext.stock, unitCostCents: null, receivedAt: new Date(), sourceType: "IMPORT", sourceRef: `loja:${key}`, reason: "Saldo trazido da loja virtual (custo a informar)", movementType: "IMPORT" });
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
  if (!created && L.options.stock && ext.stock !== null) {
    const p = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    if (p.tracksStock && p.quantity !== ext.stock) {
      if (L.options.stockSource === "LOJA") {
        await setJettBalance(L, p.id, p.sku, ext.stock - p.quantity);
        stockChanged = true;
      } else {
        await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { pushPending: true, lastPushedQty: ext.stock } });
        stockChanged = true;
      }
    }
  }
  return { productId, created, linked, stockChanged };
}

/** A loja manda no estoque: iguala o saldo do Jett ao da loja (entrada ou saída de ajuste, com motivo). */
async function setJettBalance(L: Loaded, productId: string, sku: string, delta: number) {
  if (!delta) return;
  const reason = "Saldo igualado ao da loja virtual";
  await prisma.$transaction(async (tx) => {
    if (delta > 0) {
      await addLot(tx, L.ctx, { productId, warehouseId: await defaultWarehouseId(L.row.organizationId, tx), quantity: delta, unitCostCents: null, receivedAt: new Date(), sourceType: "ADJUSTMENT", reason, movementType: "ADJUSTMENT_IN" });
    } else {
      const takes = await consumeFifo(tx, L.ctx, { productId, warehouseId: null, quantity: -delta, productLabel: sku });
      for (const t of takes)
        await tx.inventoryMovement.create({ data: { organizationId: L.row.organizationId, productId, lotId: t.lotId, warehouseId: t.warehouseId, type: "ADJUSTMENT_OUT", quantityDelta: -t.quantity, reason, actorId: null } });
      await notifyIfLowStock(tx, L.row.organizationId, productId);
    }
    await audit(tx, L.ctx, "estoque.ajustar", "Product", productId, { delta, motivo: reason });
  });
  await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id, productId }, data: { pushPending: false } });
}

async function processProductRef(L: Loaded, externalId: string) {
  if (!L.options.catalog && !(L.options.stock && L.options.stockSource === "LOJA")) return;
  const variants = await L.adapter.getProduct(L.conn, externalId);
  for (const v of variants) await upsertProduct(L, v, { allowCreate: L.options.catalog });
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

async function resolveLineProduct(L: Loaded, line: ExtLine): Promise<string> {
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
  const r = await upsertProduct(L, ext, { allowCreate: true });
  return r!.productId;
}

export async function ingestOrder(L: Loaded, ext: ExtOrder): Promise<{ result: IngestResult; orderId?: string }> {
  if (!L.options.orders) return { result: "IGNORADO" };
  const link = await prisma.storeOrderLink.findUnique({ where: { connectionId_externalId: { connectionId: L.row.id, externalId: ext.externalId } } });
  if (ext.status === "CANCELLED") {
    if (!link || !L.options.cancellations) return { result: "IGNORADO" };
    return cancelFromStore(L, link.orderId, ext.number);
  }
  if (ext.status !== "PAID") return { result: "IGNORADO" }; // espera o pagamento
  if (link) return { result: "JA_EXISTE", orderId: link.orderId };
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
  try {
    res = await prisma.$transaction((tx) => write(tx, true));
  } catch (e) {
    if (isUnique(e)) return { result: "JA_EXISTE" };
    if (!(e instanceof AppError && e.code === "ESTOQUE_INSUFICIENTE")) throw e;
    try {
      res = await prisma.$transaction((tx) => write(tx, false));
    } catch (e2) {
      if (isUnique(e2)) return { result: "JA_EXISTE" };
      throw e2;
    }
    draft = true;
  }
  const who = ext.customer?.name ?? "comprador sem cadastro";
  const href = `/vendas/${res.order.id}`;
  if (draft) {
    await logEvent(L, "PEDIDO", `Pedido #${ext.number} de ${who} (${formatBRL(ext.totalCents)}) chegou pago, mas falta estoque no Jett. Ficou como rascunho #${res.order.number}: confira o estoque e confirme a venda.`, { ok: false, href });
    await notify(prisma, orgId, { type: "LOJA", title: `Pedido da loja sem estoque no Jett (#${ext.number})`, body: "Confira o estoque e confirme a venda.", entityType: "Order", entityId: res.order.id, href });
  } else {
    await logEvent(L, "PEDIDO", `Pedido #${ext.number} de ${who}${customer?.created ? " (cliente novo)" : ""} — ${ext.lines.map((l) => `${l.quantity}× ${l.sku ?? l.name}`).join(", ")} — ${formatBRL(ext.totalCents)} pago. Virou a venda #${res.order.number}.`, { href });
    await notify(prisma, orgId, { type: "LOJA", title: `Novo pedido da loja virtual #${ext.number}`, body: `${who} — ${formatBRL(res.order.totalCents)}`, entityType: "Order", entityId: res.order.id, href });
  }
  // a loja já baixou o próprio saldo com esta venda: registra isso para não reenviar o mesmo número
  if (!draft) await shiftStoreSnapshot(L, lines, -1);
  if (res.productIds.length) {
    await recomputeProductsSafe(orgId, res.productIds);
    await supplierRestockCheckSafe(orgId, res.productIds);
  }
  return { result: draft ? "RASCUNHO" : "CRIADO", orderId: res.order.id };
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
  const mail = await prisma.$transaction(async (tx) => {
    const op = await tx.opportunity.create({ data: { organizationId: orgId, customerId: c.id, title, estimatedValueCents: Math.max(0, cart.totalCents) } });
    await audit(tx, L.ctx, "oportunidade.criar", "Opportunity", op.id, { titulo: title, origem: "carrinho abandonado" });
    if (!c.marketingAllowed || !c.email) return false;
    const first = c.name.split(" ")[0];
    const company = (await getOrg(orgId, tx)).parsed.company.displayName;
    await createEmailDraftTx(tx, L.ctx, {
      customerId: c.id,
      orderId: null,
      type: "ACOMPANHAMENTO",
      eventKey: `cart:${L.row.id}:${cart.externalId}`.slice(0, 190),
      createdByAi: true,
      subject: `${first}, os itens ainda estão no seu carrinho`,
      body: `Olá, ${first}!\n\nVimos que você deixou ${cart.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ")} no carrinho da nossa loja.${cart.recoveryUrl ? `\n\nPara continuar de onde parou: ${cart.recoveryUrl}` : ""}\n\nSe ficou alguma dúvida sobre tamanho, prazo ou troca, é só responder este e-mail.\n\n${company}`,
    });
    return true;
  });
  await prisma.storeSyncEvent.updateMany({
    where: { connectionId: L.row.id, dedupKey: `cart:${cart.externalId}` },
    data: { detail: `${c.name} deixou ${title.replace("Carrinho abandonado na loja: ", "")} (${formatBRL(cart.totalCents)}) no carrinho. Virou oportunidade.${mail ? " A IA preparou um e-mail de lembrete, que só sai depois de aprovado." : " Sem e-mail: o cliente não aceitou receber novidades."}`, href: "/crm?tab=oportunidades" },
  });
  return true;
}

// ------------------------------------------------------------------ Jett → loja

/** Envia para a loja o saldo dos produtos marcados como pendentes. Falhas ficam pendentes para a próxima vez. */
export async function pushStock(L: Loaded, limit = 60) {
  if (!L.options.stock || L.options.stockSource !== "JETT" || L.row.status !== "CONECTADA") return 0;
  const links = await prisma.storeProductLink.findMany({ where: { connectionId: L.row.id, pushPending: true }, take: limit, orderBy: { createdAt: "asc" } });
  if (!links.length) return 0;
  const products = new Map((await prisma.product.findMany({ where: { id: { in: links.map((l) => l.productId) } }, select: { id: true, quantity: true, tracksStock: true } })).map((p) => [p.id, p]));
  let sent = 0;
  for (const l of links) {
    const p = products.get(l.productId);
    if (!p || !p.tracksStock) {
      await prisma.storeProductLink.update({ where: { id: l.id }, data: { pushPending: false } });
      continue;
    }
    const qty = Math.max(0, p.quantity);
    if (qty !== l.lastPushedQty) {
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
    if (!o.stock || o.stockSource !== "JETT") return;
    const r = await prisma.storeProductLink.updateMany({ where: { connectionId: row.id, productId: { in: productIds } }, data: { pushPending: true } });
    if (r.count) await pushStock(await load(row));
  } catch (e) {
    console.error("[loja] envio de estoque adiado", e);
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

type ImportState = { phase: "PRODUTOS" | "CLIENTES" | "FIM"; cursor: string | null; linked: number; created: number; stockDiff: number; customersNew: number; customersLinked: number; pages: number };
const freshImport = (): ImportState => ({ phase: "PRODUTOS", cursor: null, linked: 0, created: 0, stockDiff: 0, customersNew: 0, customersLinked: 0, pages: 0 });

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
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importState: JSON.stringify(st) } });
  }
  if (st.phase === "FIM" && !L.row.importedAt) {
    const now = new Date();
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { importedAt: now, lastSyncAt: now, lastOrderSyncAt: now, lastCartSyncAt: now, importState: JSON.stringify(st) } });
    L.row = { ...L.row, importedAt: now };
    const parts = [
      (L.options.catalog || L.options.stock) && `${st.linked + st.created} produtos sincronizados (${st.linked} já existiam no Jett e foram ligados pelo SKU; ${st.created} criados a partir da loja)`,
      L.options.stock && st.stockDiff && `${st.stockDiff} saldo(s) diferente(s) ${L.options.stockSource === "JETT" ? "corrigidos na loja com o saldo do Jett" : "igualados no Jett ao saldo da loja"}`,
      L.options.customers && `${st.customersNew + st.customersLinked} clientes (${st.customersLinked} já existiam e foram juntados pelo e-mail)`,
    ].filter(Boolean);
    await logEvent(L, "CATALOGO", `Importação concluída: ${parts.join("; ") || "nada a trazer"}.${L.options.orders ? " A partir de agora, cada pedido pago na loja entra em Vendas sozinho." : ""}`, { href: "/estoque", dedupKey: "importacao" });
    if (st.created) await logEvent(L, "CATALOGO", `${st.created} produtos vieram sem custo de compra. Informe o custo em Estoque para o lucro sair certo.`, { ok: false, href: "/estoque", dedupKey: "importacao:custo" });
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
    if (!L.row.importedAt) {
      const r = await runImport(L, budgetMs);
      if (!r.done) return { importing: true, progress: r.progress };
    }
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
    const pushed = await pushStock(L, 200);
    await refreshWebhooksDaily(L);
    await prisma.storeConnection.update({ where: { id: L.row.id }, data: { lastSyncAt: new Date(), errorCount: 0 } });
    return { orders, carts, pushed };
  } catch (e) {
    await recordError(L, e, "Sincronizar com a loja");
    return { error: true };
  }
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
export async function runStoreCron(budgetPerStoreMs = 15_000) {
  const rows = await prisma.storeConnection.findMany({ where: { status: "CONECTADA" }, orderBy: { lastSyncAt: { sort: "asc", nulls: "first" } }, take: 200 });
  let synced = 0;
  for (const row of rows) {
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
  const sales = await prisma.order.aggregate({ where: { id: { in: orders.map((o) => o.orderId) }, status: "CONFIRMED" }, _sum: { totalCents: true }, _count: true });
  return {
    connection: publicView(L),
    platforms,
    active,
    events: events.map((e) => ({ id: e.id, at: e.createdAt, kind: e.kind, ok: e.ok, detail: e.detail, href: e.href })),
    stats: { products, onlyInJett: onlyInJett.length, orders: sales._count, revenueCents: sales._sum.totalCents ?? 0, customers },
    onlyInJett,
    simulation: simulationAllowed(),
  };
}

async function requireL(ctx: Ctx) {
  const L = await loadForOrg(ctx.orgId);
  if (!L) throw badRequest("Nenhuma loja virtual conectada.");
  return L;
}

export async function updateStoreOptions(ctx: Ctx, patch: unknown) {
  assertCan(ctx, "settings:write", "Somente administradores e gestores alteram a integração.");
  const L = await requireL(ctx);
  const next = storeOptionsSchema.parse({ ...L.options, ...(patch as object) });
  await prisma.storeConnection.update({ where: { id: L.row.id }, data: { options: JSON.stringify(next) } });
  const changed = (Object.keys(STORE_OPTION_LABEL) as (keyof typeof STORE_OPTION_LABEL)[]).filter((k) => next[k] !== L.options[k]);
  for (const k of changed) await logEvent(L, "CONEXAO", `${STORE_OPTION_LABEL[k]}: ${next[k] ? "ligado" : "desligado"}${ctx.userName ? ` por ${ctx.userName}` : ""}.`);
  if (next.stockSource !== L.options.stockSource) await logEvent(L, "ESTOQUE", next.stockSource === "JETT" ? "O Jett passa a mandar no estoque: o saldo daqui vai para a loja." : "A loja passa a mandar no estoque: o saldo da loja vem para o Jett.");
  await audit(prisma, ctx, "loja.opcoes", "StoreConnection", L.row.id, next);
  if (next.chat && !L.options.chat) await installChatSafe({ ...L, options: next });
  if (next.stock && next.stockSource === "JETT" && (!L.options.stock || L.options.stockSource !== "JETT")) {
    await prisma.storeProductLink.updateMany({ where: { connectionId: L.row.id }, data: { pushPending: true } });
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

export async function simulateEvent(ctx: Ctx, kind: "PEDIDO" | "CANCELAMENTO" | "CARRINHO"): Promise<{ result: IngestResult; orderId?: string }> {
  assertCan(ctx, "settings:write");
  const L = await requireL(ctx);
  if (L.row.platform !== "SIMULACAO") throw badRequest("Só a loja de teste aceita eventos simulados.");
  if (!L.row.importedAt) throw badRequest("Espere a importação inicial terminar.");
  if (!(await orgActive(ctx.orgId))) throw new AppError(402, "A conta está aguardando pagamento: a loja só sincroniza depois da liberação.", "ASSINATURA_SUSPENSA");
  if (kind === "PEDIDO") {
    const o = await simulateStoreOrder(L.conn);
    return ingestOrder(L, o);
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
