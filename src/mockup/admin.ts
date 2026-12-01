/**
 * Painel de administração do Jett na demonstração (/mockup-publico/admin): as mesmas telas do sistema real,
 * com lojas fictícias guardadas no navegador. A "Loja Movimento" (a loja desta demonstração) aparece no painel
 * ligada à cobrança dela: confirmar o Pix aqui libera a loja na demonstração.
 */
import type { DateKey } from "@/lib/dates";
import type { MockState } from "./types";
import { MockError, nowIso, today, uid } from "./logic";
import { PLANS, monthlyValueOf, priceOf, type Cycle, type PlanId, type SubStatus } from "@/lib/plans";
import { INVOICE_DUE_DAYS } from "@/lib/plans";
import { AI_MODEL_OPTIONS, DEFAULT_AI_MODEL, isAiModel } from "@/lib/ai-models";
import { addDays, addMonths, daysBetween, nextInvoiceNumber, payInvoice, readBilling, usageOf } from "./billing";
import { adminSaveChat, readReal } from "./extra-real";
import type { OverviewData } from "@/app/admin/(painel)/OverviewView";
import type { StoreRow } from "@/app/admin/(painel)/lojas/StoresView";
import type { StoreDetailData, StoreInvoice } from "@/app/admin/(painel)/lojas/[id]/StoreView";
import type { PaymentRow } from "@/app/admin/(painel)/pagamentos/PaymentsView";
import type { SettingsData } from "@/app/admin/(painel)/configuracoes/SettingsView";

type Inv = { id: string; number: string; description: string; amountCents: number; status: "ABERTA" | "PAGA" | "VENCIDA" | "CANCELADA"; issuedAt: string; dueDate: string; paidAt: string | null; confirmedBy: string | null; method: string };
type Sub = { plan: PlanId; cycle: Cycle; status: SubStatus; periodStart: string | null; periodEnd: string | null; trialEndsAt: string | null; cancelAtPeriodEnd: boolean; cancelReason: string | null; canceledAt: string | null; method: string | null; billingEmail: string | null; billingDocument: string | null; internalNote: string | null };
type MStore = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  owner: { name: string; email: string };
  sub: Sub;
  invoices: Inv[];
  members: { name: string; email: string; role: string; active: boolean; since: string }[];
  usage: { users: number; aiConversations: number; emails: number };
  events: { id: string; at: string; action: string }[];
  lastAccess: string | null;
  chat?: { enabled: boolean; greeting: string; autoRegister: boolean };
};
type MAdmin = { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null };
export type MAdminPanel = {
  stores: MStore[];
  settings: { pixKey: string; pixHolder: string; contact: string };
  admins: MAdmin[];
  /** quem está "logado" no painel da demonstração */
  session: { adminId: string; mustChangePassword: boolean } | null;
  resets: { token: string; adminId: string; used: boolean }[];
  /** chave da IA salva no painel (na demonstração só guardamos o final; nenhuma chave de verdade). undefined = a da demonstração */
  aiKey?: { hint: string; model: string; savedAt: string; savedBy: string } | null;
};

export const DEMO_STORE_ID = "loja-movimento-demo";
const iso = (d: DateKey, h = 12) => `${d}T${String(h).padStart(2, "0")}:00:00.000Z`;

function seed(s: MockState): MAdminPanel {
  const t = today(s);
  const price = PLANS.UNICO.monthlyCents;
  let n = 0;
  const num = () => `JT-${t.slice(0, 4)}-${String(200 + ++n).padStart(6, "0")}`;
  const paid = (daysAgo: number): Inv => ({ id: uid("fat"), number: num(), description: `Plano ${PLANS.UNICO.name} — mensalidade`, amountCents: price, status: "PAGA", issuedAt: iso(addDays(t, -daysAgo)), dueDate: iso(addDays(t, -daysAgo + INVOICE_DUE_DAYS)), paidAt: iso(addDays(t, -daysAgo + 1), 15), confirmedBy: "equipe Jett", method: "PIX" });
  const open = (daysAgo: number, overdue = false): Inv => ({ id: uid("fat"), number: num(), description: overdue ? `Plano ${PLANS.UNICO.name} — mensalidade` : `Plano ${PLANS.UNICO.name} — primeira mensalidade`, amountCents: price, status: overdue ? "VENCIDA" : "ABERTA", issuedAt: iso(addDays(t, -daysAgo)), dueDate: iso(addDays(t, -daysAgo + INVOICE_DUE_DAYS)), paidAt: null, confirmedBy: null, method: "PIX" });
  const store = (o: { id: string; name: string; owner: string; email: string; since: number; status: SubStatus; periodEnd?: number | null; invoices: Inv[]; users: number; ai: number; seen: number; note?: string; cancel?: string }): MStore => ({
    id: o.id,
    name: o.name,
    slug: o.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
    createdAt: iso(addDays(t, -o.since)),
    owner: { name: o.owner, email: o.email },
    sub: { plan: "UNICO", cycle: "MENSAL", status: o.status, periodStart: o.periodEnd != null ? iso(addMonths(addDays(t, o.periodEnd), -1)) : null, periodEnd: o.periodEnd != null ? iso(addDays(t, o.periodEnd)) : null, trialEndsAt: null, cancelAtPeriodEnd: false, cancelReason: o.cancel ?? null, canceledAt: o.cancel ? iso(addDays(t, -10)) : null, method: "PIX", billingEmail: o.email, billingDocument: null, internalNote: o.note ?? null },
    invoices: o.invoices,
    members: [{ name: o.owner, email: o.email, role: "ADMIN", active: true, since: iso(addDays(t, -o.since)) }, ...Array.from({ length: Math.max(0, o.users - 1) }, (_, i) => ({ name: `Pessoa ${i + 2} da equipe`, email: `equipe${i + 2}@${o.email.split("@")[1]}`, role: i === 0 ? "GESTOR" : "OPERADOR", active: true, since: iso(addDays(t, -o.since + 3)) }))],
    usage: { users: o.users, aiConversations: o.ai, emails: Math.round(o.ai * 2.4) },
    events: [
      { id: uid("ev"), at: iso(addDays(t, -o.since)), action: "organizacao.cadastro_site" },
      ...o.invoices.filter((i) => i.paidAt).map((i) => ({ id: uid("ev"), at: i.paidAt!, action: "fatura.paga" })),
      ...(o.cancel ? [{ id: uid("ev"), at: iso(addDays(t, -10)), action: "assinatura.cancelar" }] : []),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    lastAccess: iso(addDays(t, -o.seen), 10),
  });
  return {
    stores: [
      store({ id: "s1", name: "Casa Aurora Presentes", owner: "Marina Couto", email: "marina@casaaurora.example", since: 210, status: "ATIVA", periodEnd: 9, invoices: [paid(21), paid(51), paid(81)], users: 6, ai: 812, seen: 0, note: "cliente do beta" }),
      store({ id: "s2", name: "Ponto Fit Suplementos", owner: "Diego Prado", email: "diego@pontofit.example", since: 95, status: "ATIVA", periodEnd: 3, invoices: [paid(27), paid(57)], users: 2, ai: 141, seen: 1, note: "cliente do beta" }),
      store({ id: "s3", name: "Bella Calçados", owner: "Renata Lopes", email: "renata@bellacalcados.example", since: 300, status: "ATIVA", periodEnd: 22, invoices: [paid(8), paid(38), paid(68)], users: 18, ai: 980, seen: 0 }),
      store({ id: "s4", name: "Empório Serra Verde", owner: "Tiago Andrade", email: "tiago@serraverde.example", since: 150, status: "ATRASADA", periodEnd: -4, invoices: [open(7, true), paid(37)], users: 5, ai: 640, seen: 2 }),
      store({ id: "s5", name: "Bike Norte", owner: "Paulo Siqueira", email: "paulo@bikenorte.example", since: 1, status: "PENDENTE", periodEnd: null, invoices: [open(1)], users: 1, ai: 0, seen: 1 }),
      store({ id: "s6", name: "Ateliê Dona Flor", owner: "Flora Matos", email: "flora@donaflor.example", since: 0, status: "PENDENTE", periodEnd: null, invoices: [open(0)], users: 1, ai: 0, seen: 0 }),
      store({ id: "s7", name: "Mercadinho Bom Preço", owner: "Júlio Barros", email: "julio@bompreco.example", since: 40, status: "ATIVA", periodEnd: 20, invoices: [paid(10)], users: 3, ai: 233, seen: 0 }),
      store({ id: "s8", name: "Ótica Visão Clara", owner: "Clara Nunes", email: "clara@visaoclara.example", since: 400, status: "CANCELADA", periodEnd: -35, invoices: [paid(65)], users: 4, ai: 0, seen: 35, cancel: "Vou usar outro sistema" }),
    ],
    settings: { pixKey: "00.000.000/0001-00", pixHolder: "Jett Tecnologia (demonstração)", contact: "(11) 90000-0000" },
    admins: [{ id: "adm1", name: "Dona do Jett", email: "admin@jett.example", active: true, lastLoginAt: iso(t, 9) }],
    session: null,
    resets: [],
  };
}

export function readAdmin(s: MockState): MAdminPanel {
  return (s.adminPanel as MAdminPanel | undefined) ?? seed(s);
}
function admin(s: MockState): MAdminPanel {
  if (!s.adminPanel) s.adminPanel = seed(s);
  return s.adminPanel as MAdminPanel;
}

// ---------------------------------------------------------------- a loja desta demonstração, vista pelo painel

/** Loja Movimento montada a partir da cobrança da demonstração (fonte única: o que a loja vê e o que o painel vê). */
function demoStore(s: MockState): MStore {
  const t = today(s);
  const b = readBilling(s);
  const u = usageOf(s);
  const adminUser = s.users.find((x) => x.role === "ADMIN");
  return {
    id: DEMO_STORE_ID,
    name: s.settings.company.displayName,
    slug: "loja-movimento",
    createdAt: iso(addDays(t, -60)),
    owner: { name: adminUser?.name ?? "Administrador", email: adminUser?.email ?? "admin@lojamovimento.example" },
    sub: { plan: b.plan, cycle: b.cycle, status: b.status, periodStart: b.periodEnd ? iso(addMonths(b.periodEnd, -1)) : null, periodEnd: b.periodEnd ? iso(b.periodEnd) : null, trialEndsAt: null, cancelAtPeriodEnd: b.cancelAtPeriodEnd, cancelReason: b.cancelReason, canceledAt: null, method: b.method, billingEmail: s.settings.company.email, billingDocument: null, internalNote: "Loja desta demonstração" },
    invoices: b.invoices.map((i) => ({ id: i.id, number: i.number, description: i.description, amountCents: i.amountCents, status: i.state, issuedAt: iso(i.issuedAt), dueDate: iso(i.dueDate), paidAt: i.paidAt ?? null, confirmedBy: i.confirmedBy ?? null, method: i.method })),
    members: s.users.map((x) => ({ name: x.name, email: x.email, role: x.role, active: !(s.real?.disabledUserIds ?? []).includes(x.id), since: iso(addDays(t, -60)) })),
    usage: u,
    events: s.audit
      .filter((a) => ["ASSINATURA_CRIADA", "FATURA_PAGA", "ASSINATURA_CANCELADA", "PLANO_ALTERADO", "ASSINATURA_REATIVADA", "integracao.chat"].includes(a.action))
      .slice(0, 20)
      .map((a) => ({ id: a.id, at: a.at, action: ({ ASSINATURA_CRIADA: "organizacao.cadastro_site", FATURA_PAGA: "fatura.paga", ASSINATURA_CANCELADA: "assinatura.cancelar", PLANO_ALTERADO: "assinatura.plano", ASSINATURA_REATIVADA: "assinatura.manter", "integracao.chat": "plataforma.chat" } as Record<string, string>)[a.action] })),
    lastAccess: nowIso(),
  };
}

function allStores(s: MockState) {
  return [demoStore(s), ...readAdmin(s).stores];
}

// ---------------------------------------------------------------- dados das telas (mesmos formatos do sistema real)

const PAYING: SubStatus[] = ["ATIVA", "ATRASADA"];
const PROBLEM: SubStatus[] = ["ATRASADA", "SUSPENSA"];

export function overviewData(s: MockState): OverviewData {
  const stores = allStores(s);
  const now = Date.now();
  const month = today(s).slice(0, 7);
  const paying = stores.filter((x) => PAYING.includes(x.sub.status));
  const invoices = stores.flatMap((x) => x.invoices.map((i) => ({ ...i, orgId: x.id, orgName: x.name })));
  const paidMonth = invoices.filter((i) => i.status === "PAGA" && (i.paidAt ?? "").slice(0, 7) === month);
  return {
    mrrCents: paying.reduce((a, x) => a + monthlyValueOf(x.sub.plan, x.sub.cycle), 0),
    receivedThisMonthCents: paidMonth.reduce((a, i) => a + i.amountCents, 0),
    paymentsThisMonth: paidMonth.length,
    counts: {
      total: stores.length,
      paying: paying.length,
      pending: stores.filter((x) => x.sub.status === "PENDENTE").length,
      problem: stores.filter((x) => PROBLEM.includes(x.sub.status)).length,
      courtesy: stores.filter((x) => x.sub.status === "CORTESIA" || x.sub.status === "TESTE").length,
      canceled: stores.filter((x) => x.sub.status === "CANCELADA").length,
      new30: stores.filter((x) => now - Date.parse(x.createdAt) <= 30 * 86_400_000).length,
      canceled30: stores.filter((x) => x.sub.status === "CANCELADA" && x.sub.canceledAt && now - Date.parse(x.sub.canceledAt) <= 30 * 86_400_000).length,
    },
    byPlan: [{ plan: "UNICO", stores: paying.length, mrrCents: paying.reduce((a, x) => a + monthlyValueOf(x.sub.plan, x.sub.cycle), 0) }],
    pendingInvoices: invoices.filter((i) => i.status === "ABERTA" || i.status === "VENCIDA").sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((i) => ({ id: i.id, number: i.number, orgId: i.orgId, orgName: i.orgName, description: i.description, amountCents: i.amountCents, dueDate: i.dueDate, status: i.status })),
    recentStores: [...stores].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6).map((x) => ({ id: x.id, name: x.name, createdAt: x.createdAt, status: x.sub.status, plan: x.sub.plan })),
    activity: stores.flatMap((x) => x.events.map((e) => ({ ...e, orgName: x.name }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
    mode: "manual",
  };
}

export function storeRows(s: MockState, f: { q?: string; status?: string }): StoreRow[] {
  const q = f.q?.trim().toLowerCase();
  return allStores(s)
    .filter((x) => {
      if (q && !`${x.name} ${x.owner.name} ${x.owner.email}`.toLowerCase().includes(q)) return false;
      if (f.status === "PAGANTES") return PAYING.includes(x.sub.status);
      if (f.status === "PROBLEMA") return PROBLEM.includes(x.sub.status);
      if (f.status === "CORTESIA") return x.sub.status === "CORTESIA" || x.sub.status === "TESTE";
      if (f.status) return x.sub.status === f.status;
      return true;
    })
    .map((x) => ({ id: x.id, name: x.name, slug: x.slug, createdAt: x.createdAt, dataMode: "REAL", owner: x.owner, sub: { plan: x.sub.plan, cycle: x.sub.cycle, status: x.sub.status, periodEnd: x.sub.periodEnd, trialEndsAt: x.sub.trialEndsAt, cancelAtPeriodEnd: x.sub.cancelAtPeriodEnd }, users: x.members.filter((m) => m.active).length, lastAccess: x.lastAccess }));
}

export function storeDetail(s: MockState, id: string): StoreDetailData | null {
  const x = allStores(s).find((st) => st.id === id);
  if (!x) return null;
  return {
    org: { id: x.id, name: x.name, slug: x.slug, createdAt: x.createdAt, dataMode: "REAL" },
    chat: chatOf(s, x),
    sub: { ...x.sub, nextPlan: null, nextCycle: null },
    invoices: x.invoices as unknown as StoreInvoice[],
    members: x.members,
    usage: x.usage,
    events: x.events,
    lastAccess: x.lastAccess,
    receivedCents: x.invoices.filter((i) => i.status === "PAGA").reduce((a, i) => a + i.amountCents, 0),
  };
}

export function paymentRows(s: MockState, status: string): PaymentRow[] {
  return allStores(s)
    .flatMap((x) => x.invoices.map((i) => ({ id: i.id, number: i.number, organizationId: x.id, orgName: x.name, description: i.description, amountCents: i.amountCents, status: i.status, dueDate: i.dueDate, paidAt: i.paidAt, confirmedBy: i.confirmedBy, issuedAt: i.issuedAt })))
    .filter((i) => (status === "PENDENTES" ? i.status === "ABERTA" || i.status === "VENCIDA" : status === "TODAS" ? true : i.status === status))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

/** Chat do site: o da Loja Movimento é o mesmo que a loja vê na demonstração; o das fictícias fica no painel. */
function chatOf(s: MockState, x: MStore) {
  if (x.id === DEMO_STORE_ID) {
    const c = readReal(s).chat;
    return { enabled: c.enabled, greeting: c.greeting, autoRegister: c.autoRegister !== false };
  }
  return x.chat ?? { enabled: x.sub.status === "ATIVA" || x.sub.status === "ATRASADA", greeting: "", autoRegister: true };
}

/** Chave da IA na demonstração: começa "salva" para a loja ver a IA ligada; a equipe pode trocar ou remover. */
const DEMO_AI_KEY = { hint: "•••• demo", model: DEFAULT_AI_MODEL, savedAt: "2026-11-01T12:00:00.000Z", savedBy: "equipe@jett.example" };
const aiKeyOf = (a: MAdminPanel) => (a.aiKey === undefined ? DEMO_AI_KEY : a.aiKey);

function demoServices(a: MAdminPanel): SettingsData["services"] {
  const k = aiKeyOf(a);
  return {
    ai: {
      live: !!k,
      provider: "Anthropic (Claude)",
      model: k?.model ?? DEFAULT_AI_MODEL,
      keyFound: !!k,
      source: k ? "painel" : null,
      keyHint: k?.hint ?? null,
      keyUnreadable: false,
      savedAt: k?.savedAt ?? null,
      savedBy: k?.savedBy ?? null,
      models: AI_MODEL_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    },
    mail: { live: true, host: "smtp.provedor-de-email.example", from: "Jett <naoresponda@jett.example>" },
  };
}

/** Configurações da plataforma na demonstração: quase tudo pronto; Shopify e Tray ainda sem aplicativo. */
type DemoPlatform = { schedulerOn: boolean; apps: Record<string, boolean>; mailOn: boolean };
const platformOf = (a: MAdminPanel): DemoPlatform => (a as MAdminPanel & { platform?: DemoPlatform }).platform ?? { schedulerOn: true, apps: { SHOPIFY: false, NUVEMSHOP: true, TRAY: false, LOJA_INTEGRADA: true }, mailOn: true };
const ev = (name: string, label: string, o: { value?: string; secret?: boolean; set?: boolean } = {}) => ({
  name,
  label,
  secret: !!o.secret,
  source: (o.set ?? !!o.value) ? ("painel" as const) : null,
  value: o.secret ? null : (o.value ?? ""),
  hint: o.secret && o.set ? "•••• demo" : null,
  unreadable: false,
  savedAt: (o.set ?? !!o.value) ? "2026-11-20T12:00:00.000Z" : null,
  savedBy: (o.set ?? !!o.value) ? "admin@jett.example" : null,
});
const DEMO_SITE = "https://jett.example";
const APPS_DEMO = [
  { id: "SHOPIFY", name: "Shopify", where: "partners.shopify.com → Apps → seu app → Client credentials", fields: [["SHOPIFY_API_KEY", "Shopify: Client ID", false], ["SHOPIFY_API_SECRET", "Shopify: Client secret", true]] },
  { id: "NUVEMSHOP", name: "Nuvemshop", where: "partners.nuvemshop.com.br → Aplicativos → seu app", fields: [["NUVEMSHOP_APP_ID", "Nuvemshop: ID do aplicativo", false], ["NUVEMSHOP_CLIENT_SECRET", "Nuvemshop: Client secret", true], ["NUVEMSHOP_CHAT_SCRIPT_ID", "Nuvemshop: ID do script do chat", false]] },
  { id: "TRAY", name: "Tray", where: "Painel de parceiros da Tray (as chaves chegam pelo suporte de parceiros)", fields: [["TRAY_CONSUMER_KEY", "Tray: Consumer key", false], ["TRAY_CONSUMER_SECRET", "Tray: Consumer secret", true], ["TRAY_WEBHOOK_TOKEN", "Tray: token das notificações", true]] },
  { id: "LOJA_INTEGRADA", name: "Loja Integrada", where: "Programa de parceiros da Loja Integrada (chave de aplicação)", fields: [["LOJA_INTEGRADA_APP_KEY", "Loja Integrada: chave de aplicação", true]] },
] as const;

function demoConfig(a: MAdminPanel): SettingsData["config"] {
  const p = platformOf(a);
  const k = aiKeyOf(a);
  const t = new Date();
  const runs = p.schedulerOn ? Array.from({ length: 4 }, (_, i) => ({ at: new Date(t.getTime() - (i + 1) * 600_000).toISOString(), ok: true, message: "Chamou o Jett" })) : [];
  const apps = APPS_DEMO.map((x) => ({
    id: x.id,
    name: x.name,
    where: x.where,
    fields: x.fields.map(([n, l, sec]) => ev(n, l, { secret: sec, set: p.apps[x.id], value: !sec && p.apps[x.id] ? `${x.id.toLowerCase()}-demo-123` : "" })),
    urls:
      x.id === "TRAY"
        ? [{ label: "URL de retorno", value: `${DEMO_SITE}/api/lojas/oauth/tray/retorno` }, { label: "URL das notificações (com o token)", value: `${DEMO_SITE}/api/lojas/webhook/tray?t=TOKEN-DAS-NOTIFICACOES` }]
        : x.id === "LOJA_INTEGRADA"
          ? [{ label: "Endereço do Jett", value: DEMO_SITE }]
          : [{ label: "URL de redirecionamento", value: `${DEMO_SITE}/api/lojas/oauth/${x.id.toLowerCase()}/retorno` }, { label: "Avisos de privacidade", value: `${DEMO_SITE}/api/lojas/privacidade/${x.id.toLowerCase()}` }],
  }));
  const ok = (id: string) => APPS_DEMO.find((x) => x.id === id) && p.apps[id];
  return {
    readiness: [
      { id: "site", title: "Endereço do site", ok: true, level: "obrigatorio", detail: DEMO_SITE, tab: "geral" },
      { id: "segredos", title: "Segredos do servidor", ok: true, level: "obrigatorio", detail: "SESSION_SECRET e STORE_CREDENTIALS_KEY estão na hospedagem.", tab: "geral" },
      { id: "ia", title: "IA do atendimento", ok: !!k, level: "obrigatorio", detail: k ? "Ligada para todas as lojas." : "Sem a chave, as lojas recebem respostas prontas do sistema.", tab: "ia" },
      { id: "email", title: "Envio de e-mail", ok: p.mailOn, level: "obrigatorio", detail: p.mailOn ? "Enviando por smtp.provedor-de-email.example." : "Em simulação: confirmações, convites e cobranças não saem.", tab: "email" },
      { id: "pix", title: "Pix para receber as mensalidades", ok: !!a.settings.pixKey, level: "obrigatorio", detail: a.settings.pixKey ? `Chave ${a.settings.pixKey}.` : "Sem chave Pix, as lojas não sabem como pagar.", tab: "cobranca" },
      { id: "agendador", title: "Agendador das automações (a cada 10 min)", ok: p.schedulerOn, level: "recomendado", detail: p.schedulerOn ? "Última rodada: certa." : "Desligado: lembretes saem só uma vez por dia.", tab: "agendador" },
      ...APPS_DEMO.map((x) => ({ id: `loja-${x.id}`, title: `Lojas ${x.name}`, ok: !!ok(x.id), level: "opcional" as const, detail: ok(x.id) ? "Aplicativo cadastrado: as lojas conseguem conectar." : `Só para lojas na ${x.name}: cadastre o aplicativo do Jett lá e cole as chaves.`, tab: "lojas" })),
      { id: "loja-outras", title: "Lojas WooCommerce, VTEX e API própria", ok: true, level: "opcional", detail: "Não precisam de cadastro: cada loja cola as próprias chaves.", tab: "lojas" },
      { id: "demo", title: "Conta de demonstração no site", ok: true, level: "opcional", detail: "Existe (demo@jett.example).", tab: "geral" },
    ],
    general: { APP_URL: ev("APP_URL", "Endereço do site", { value: DEMO_SITE }), AI_DAILY_LIMIT: ev("AI_DAILY_LIMIT", "Limite diário de respostas da IA por loja", { value: "1000" }), PLATFORM_ADMIN_EMAILS: ev("PLATFORM_ADMIN_EMAILS", "E-mails extras para avisos da plataforma") },
    mail: {
      MAIL_MODE: ev("MAIL_MODE", "Envio de e-mail", { value: p.mailOn ? "smtp" : "simulation" }),
      SMTP_HOST: ev("SMTP_HOST", "Servidor SMTP", { value: "smtp.provedor-de-email.example" }),
      SMTP_PORT: ev("SMTP_PORT", "Porta", { value: "465" }),
      SMTP_SECURE: ev("SMTP_SECURE", "Conexão segura (SSL)", { value: "true" }),
      SMTP_USER: ev("SMTP_USER", "Usuário", { value: "naoresponda@jett.example" }),
      SMTP_PASS: ev("SMTP_PASS", "Senha (ou senha de app)", { secret: true, set: true }),
      MAIL_FROM: ev("MAIL_FROM", "Remetente", { value: "Jett <naoresponda@jett.example>" }),
    },
    storeApps: apps,
    scheduler: { available: true, on: p.schedulerOn, schedule: p.schedulerOn ? "*/10 * * * *" : null, runs, reason: null },
    billingMode: "manual",
  } as SettingsData["config"];
}

export function settingsData(s: MockState): SettingsData {
  const a = readAdmin(s);
  return { settings: a.settings, admins: a.admins, mode: "manual", plans: PLANS, services: demoServices(a), config: demoConfig(a) };
}

export const pendingPaymentsCount = (s: MockState) => paymentRows(s, "PENDENTES").length;

// ---------------------------------------------------------------- ações (mesmas do painel real)

const tempPassword = () => `DEMO-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

function findStore(s: MockState, id: string) {
  const st = admin(s).stores.find((x) => x.id === id);
  if (!st) throw new MockError("Loja não encontrada.");
  return st;
}
function findInvoice(s: MockState, invoiceId: string) {
  for (const st of admin(s).stores) {
    const inv = st.invoices.find((i) => i.id === invoiceId);
    if (inv) return { st, inv };
  }
  return null;
}
const log = (st: MStore, action: string) => st.events.unshift({ id: uid("ev"), at: nowIso(), action });

function activate(s: MockState, st: MStore) {
  const t = today(s);
  st.sub.status = "ATIVA";
  st.sub.periodStart = iso(t);
  st.sub.periodEnd = iso(addMonths(t, 1));
  st.sub.cancelAtPeriodEnd = false;
  st.sub.canceledAt = null;
}

/** Executa um comando do painel na demonstração. Devolve o mesmo formato da API real. */
export function runAdminCommand(s: MockState, path: string, body: Record<string, unknown>): Record<string, unknown> {
  const a = admin(s);
  const me = a.admins.find((x) => x.id === a.session?.adminId) ?? a.admins[0];

  if (path === "/api/admin/auth/login") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const who = a.admins.find((x) => x.email === email && x.active);
    if (!who) throw new MockError(`Na demonstração, entre com ${a.admins.filter((x) => x.active).map((x) => x.email).join(" ou ")} (a senha não é conferida).`);
    a.session = { adminId: who.id, mustChangePassword: false };
    who.lastLoginAt = nowIso();
    return { ok: true };
  }
  if (path === "/api/admin/auth/logout") {
    a.session = null;
    return { ok: true };
  }
  if (path === "/api/admin/auth/forgot") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const who = a.admins.find((x) => x.email === email);
    if (who) a.resets.unshift({ token: uid("rst"), adminId: who.id, used: false });
    return { ok: true };
  }
  if (path === "/api/admin/auth/reset") {
    const r = a.resets.find((x) => x.token === body.token);
    if (!r || r.used) throw new MockError("Este link já foi usado ou venceu. Peça um novo em “Esqueci minha senha”.");
    if (String(body.password ?? "").length < 10) throw new MockError("A senha precisa ter pelo menos 10 caracteres.");
    r.used = true;
    a.session = null;
    return { ok: true };
  }

  // a partir daqui: comandos do painel
  const c = body as { type: string } & Record<string, unknown>;
  switch (c.type) {
    case "confirmInvoice": {
      const id = String(c.invoiceId);
      if (readBilling(s).invoices.some((i) => i.id === id)) {
        payInvoice(s, id, `equipe Jett (${me.email})`);
        return { ok: true, message: "Pagamento confirmado. A Loja Movimento foi liberada." };
      }
      const f = findInvoice(s, id);
      if (!f) throw new MockError("Fatura não encontrada.");
      f.inv.status = "PAGA";
      f.inv.paidAt = nowIso();
      f.inv.confirmedBy = `equipe Jett (${me.email})`;
      if (!f.st.invoices.some((i) => i.status === "VENCIDA")) {
        if (f.st.sub.status !== "ATIVA" || !f.st.sub.periodEnd || Date.parse(f.st.sub.periodEnd) < Date.now()) activate(s, f.st);
        f.st.sub.status = "ATIVA";
      }
      log(f.st, "fatura.paga");
      return { ok: true, message: `Pagamento da fatura ${f.inv.number} confirmado.` };
    }
    case "cancelInvoice": {
      const id = String(c.invoiceId);
      const b = readBilling(s);
      const own = b.invoices.find((i) => i.id === id);
      if (own) {
        if (own.state === "PAGA") throw new MockError("Fatura já paga não pode ser cancelada.");
        own.state = "CANCELADA";
        return { ok: true, message: `Fatura ${own.number} cancelada.` };
      }
      const f = findInvoice(s, id);
      if (!f) throw new MockError("Fatura não encontrada.");
      if (f.inv.status === "PAGA") throw new MockError("Fatura já paga não pode ser cancelada.");
      f.inv.status = "CANCELADA";
      log(f.st, "fatura.cancelar");
      return { ok: true, message: `Fatura ${f.inv.number} cancelada.` };
    }
    case "createStore": {
      const st = c.store as { name?: string; adminName?: string; adminEmail?: string; access?: string; amountCents?: number; note?: string };
      if (!st.name || st.name.trim().length < 2) throw new MockError("Informe o nome da loja.");
      if (!st.adminName || st.adminName.trim().length < 2) throw new MockError("Informe o nome do responsável.");
      if (!st.adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(st.adminEmail)) throw new MockError("E-mail inválido.");
      const t = today(s);
      const id = uid("loja");
      const price = priceOf("UNICO", "MENSAL");
      const store: MStore = {
        id,
        name: st.name.trim(),
        slug: st.name.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-"),
        createdAt: nowIso(),
        owner: { name: st.adminName.trim(), email: st.adminEmail.trim().toLowerCase() },
        sub: { plan: "UNICO", cycle: "MENSAL", status: "PENDENTE", periodStart: null, periodEnd: null, trialEndsAt: null, cancelAtPeriodEnd: false, cancelReason: null, canceledAt: null, method: "PIX", billingEmail: st.adminEmail, billingDocument: null, internalNote: st.note || null },
        invoices: [],
        members: [{ name: st.adminName.trim(), email: st.adminEmail.trim().toLowerCase(), role: "ADMIN", active: true, since: nowIso() }],
        usage: { users: 1, aiConversations: 0, emails: 0 },
        events: [{ id: uid("ev"), at: nowIso(), action: "organizacao.criar" }],
        lastAccess: null,
      };
      if (st.access === "CORTESIA") store.sub.status = "CORTESIA";
      else if (st.access === "PAGA") {
        activate(s, store);
        store.invoices.push({ id: uid("fat"), number: nextInvoiceNumber(s), description: `Plano ${PLANS.UNICO.name} — mensalidade${st.note ? ` (${st.note})` : ""}`, amountCents: st.amountCents ?? price, status: "PAGA", issuedAt: nowIso(), dueDate: nowIso(), paidAt: nowIso(), confirmedBy: `equipe Jett (${me.email})`, method: "PIX" });
        log(store, "plataforma.ativar_pago");
      } else {
        store.invoices.push({ id: uid("fat"), number: nextInvoiceNumber(s), description: `Plano ${PLANS.UNICO.name} — primeira mensalidade`, amountCents: price, status: "ABERTA", issuedAt: nowIso(), dueDate: iso(addDays(t, INVOICE_DUE_DAYS)), paidAt: null, confirmedBy: null, method: "PIX" });
      }
      a.stores.unshift(store);
      return { ok: true, orgId: id, adminEmail: store.owner.email, tempPassword: tempPassword() };
    }
    case "resetOwnerPassword":
      return { ok: true, tempPassword: tempPassword(), message: "Senha temporária criada." };
    case "saveSettings": {
      const v = c.settings as MAdminPanel["settings"];
      a.settings = { pixKey: String(v.pixKey ?? "").trim(), pixHolder: String(v.pixHolder ?? "").trim(), contact: String(v.contact ?? "").trim() };
      return { ok: true, message: "Configurações salvas." };
    }
    case "createAdmin": {
      const v = c.admin as { name?: string; email?: string };
      const email = String(v.email ?? "").trim().toLowerCase();
      if (!v.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new MockError("Informe nome e e-mail válidos.");
      if (a.admins.some((x) => x.email === email)) throw new MockError("Já existe alguém do painel com esse e-mail.");
      a.admins.push({ id: uid("adm"), name: String(v.name).trim(), email, active: true, lastLoginAt: null });
      return { ok: true, email, tempPassword: tempPassword() };
    }
    case "setAdminActive": {
      const who = a.admins.find((x) => x.id === c.id);
      if (!who) throw new MockError("Pessoa não encontrada.");
      if (who.id === me.id && !c.active) throw new MockError("Você não pode desativar o próprio acesso.");
      who.active = !!c.active;
      return { ok: true, message: c.active ? "Acesso reativado." : "Acesso desativado." };
    }
    case "testAi":
      if (!aiKeyOf(a)) throw new MockError("A IA está em modo de demonstração: cole a chave da API da Anthropic aqui no painel e salve.");
      return { ok: true, message: "Demonstração: a IA respondeu em 1,2 s." };
    case "saveAiKey": {
      const v = (c.ai ?? {}) as { apiKey?: string; model?: string };
      const key = String(v.apiKey ?? "").trim();
      const model = String(v.model ?? "");
      if (!isAiModel(model)) throw new MockError("Escolha um dos modelos da lista.");
      const cur = aiKeyOf(a);
      if (!key) {
        if (!cur) throw new MockError("Cole a chave da API da Anthropic.");
        a.aiKey = { ...cur, model };
        return { ok: true, message: "Demonstração: modelo trocado. A IA respondeu em 1,1 s." };
      }
      if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) throw new MockError("Isso não parece uma chave da Anthropic. Ela começa com sk-ant- e fica em console.anthropic.com → API Keys.");
      // na demonstração a chave não é guardada: só o final, para a tela mostrar
      a.aiKey = { hint: `•••• ${key.slice(-4)}`, model, savedAt: nowIso(), savedBy: me.email };
      return { ok: true, message: "Demonstração: chave testada e salva. Já valeria para o atendimento de todas as lojas." };
    }
    case "removeAiKey":
      a.aiKey = null;
      return { ok: true, message: "Chave removida. A IA voltou para o modo demonstração (respostas prontas)." };
    case "testMail":
      return { ok: true, message: `Demonstração: o e-mail de teste iria para ${me.email} (nada é enviado).` };
    case "saveGeneral":
      return { ok: true, message: "Demonstração: salvo (valeria para todas as lojas)." };
    case "saveMail": {
      const m = (c.mail ?? {}) as { MAIL_MODE?: string };
      (a as MAdminPanel & { platform?: DemoPlatform }).platform = { ...platformOf(a), mailOn: m.MAIL_MODE === "smtp" };
      return { ok: true, message: m.MAIL_MODE === "smtp" ? "Demonstração: conexão com o servidor de e-mail conferida e salva." : "Salvo: os e-mails ficam em simulação." };
    }
    case "saveStoreApp":
    case "removeStoreApp": {
      const p = platformOf(a);
      (a as MAdminPanel & { platform?: DemoPlatform }).platform = { ...p, apps: { ...p.apps, [String(c.app)]: c.type === "saveStoreApp" } };
      return { ok: true, message: c.type === "saveStoreApp" ? "Demonstração: aplicativo salvo. As lojas já veriam a opção de conectar." : "Demonstração: dados removidos." };
    }
    case "schedulerOn":
    case "schedulerOff":
      (a as MAdminPanel & { platform?: DemoPlatform }).platform = { ...platformOf(a), schedulerOn: c.type === "schedulerOn" };
      return { ok: true, message: c.type === "schedulerOn" ? "Demonstração: agendador ligado (a cada 10 minutos)." : "Demonstração: agendador desligado." };
    case "runTick":
      return { ok: true, message: "Demonstração: rodada feita em todas as lojas." };
    case "setChat": {
      const patch = (c.chat ?? {}) as { enabled?: boolean; greeting?: string; autoRegister?: boolean };
      if (patch.greeting !== undefined && patch.greeting.length > 300) throw new MockError("A mensagem de boas-vindas aceita até 300 caracteres.");
      const id = String(c.orgId ?? "");
      if (id === DEMO_STORE_ID) adminSaveChat(s, patch);
      else {
        const st = findStore(s, id);
        st.chat = { ...chatOf(s, st), ...patch };
        log(st, "plataforma.chat");
      }
      return { ok: true, message: patch.enabled === undefined ? "Chat do site atualizado." : patch.enabled ? "Chat do site ligado." : "Chat do site desligado." };
    }
    case "changePassword": {
      if (String(c.next ?? "").length < 10) throw new MockError("A senha precisa ter pelo menos 10 caracteres.");
      a.session = null;
      return { ok: true, message: "Senha trocada. Entre de novo com a senha nova." };
    }
  }

  // ações sobre uma loja
  const orgId = String(c.orgId ?? "");
  if (orgId === DEMO_STORE_ID) {
    // a loja desta demonstração: as ações mexem na cobrança que ela mesma vê
    const b = s.billing as ReturnType<typeof readBilling> | undefined;
    const bill = b ?? readBilling(s);
    if (!b) s.billing = bill;
    const t = today(s);
    switch (c.type) {
      case "activatePaid":
        bill.status = "ATIVA";
        bill.periodEnd = addMonths(t, 1);
        bill.invoices.forEach((i) => (i.state === "ABERTA" || i.state === "VENCIDA") && (i.state = "CANCELADA"));
        bill.invoices.unshift({ id: uid("fat"), number: nextInvoiceNumber(s), description: `Plano ${PLANS.UNICO.name} — mensalidade`, amountCents: Number(c.amountCents ?? priceOf("UNICO", "MENSAL")), issuedAt: t, dueDate: t, state: "PAGA", paidAt: nowIso(), method: "PIX", confirmedBy: `equipe Jett (${me.email})` });
        return { ok: true, message: "Loja Movimento ativa." };
      case "courtesy":
        bill.status = "CORTESIA";
        bill.periodEnd = c.until ? (String(c.until) as DateKey) : null;
        return { ok: true, message: "Loja Movimento em cortesia." };
      case "suspend":
        bill.status = "SUSPENSA";
        return { ok: true, message: "Loja Movimento suspensa (só consulta)." };
      case "extendTrial":
        bill.status = "TESTE";
        bill.periodEnd = addDays(t, Number(c.days ?? 7));
        return { ok: true, message: "Acesso temporário liberado." };
      default:
        return { ok: true, message: "Feito (demonstração)." };
    }
  }
  const st = findStore(s, orgId);
  const t = today(s);
  switch (c.type) {
    case "activatePaid":
      activate(s, st);
      st.invoices.forEach((i) => (i.status === "ABERTA" || i.status === "VENCIDA") && (i.status = "CANCELADA"));
      st.invoices.unshift({ id: uid("fat"), number: nextInvoiceNumber(s), description: `Plano ${PLANS.UNICO.name} — mensalidade${c.note ? ` (${c.note})` : ""}`, amountCents: Number(c.amountCents ?? priceOf("UNICO", "MENSAL")), status: "PAGA", issuedAt: nowIso(), dueDate: nowIso(), paidAt: nowIso(), confirmedBy: `equipe Jett (${me.email})`, method: "PIX" });
      log(st, "plataforma.ativar_pago");
      return { ok: true, message: `${st.name} ativa até ${new Date(st.sub.periodEnd!).toLocaleDateString("pt-BR")}.` };
    case "setPlan":
      log(st, "plataforma.plano");
      return { ok: true, message: `${st.name}: plano ${PLANS.UNICO.name}.` };
    case "courtesy":
      st.sub.status = "CORTESIA";
      st.sub.periodEnd = c.until ? iso(String(c.until) as DateKey) : null;
      st.invoices.forEach((i) => (i.status === "ABERTA" || i.status === "VENCIDA") && (i.status = "CANCELADA"));
      log(st, "plataforma.cortesia");
      return { ok: true, message: `${st.name} em cortesia${c.until ? "" : " sem data de fim"}.` };
    case "extendTrial": {
      const until = addDays(t, Number(c.days ?? 7));
      st.sub.status = "TESTE";
      st.sub.trialEndsAt = iso(until);
      log(st, "plataforma.acesso_temporario");
      return { ok: true, message: `${st.name}: acesso temporário até ${until.split("-").reverse().join("/")}.` };
    }
    case "suspend":
      st.sub.status = "SUSPENSA";
      log(st, "plataforma.suspender");
      return { ok: true, message: `${st.name} suspensa (só consulta).` };
    case "note":
      st.sub.internalNote = String(c.note ?? "") || null;
      return { ok: true, message: "Anotação salva." };
  }
  throw new MockError("Ação desconhecida na demonstração.");
}

/** Último link de "esqueci minha senha" gerado na demonstração (o e-mail não sai de verdade). */
export function lastResetToken(s: MockState) {
  return readAdmin(s).resets.find((r) => !r.used)?.token ?? null;
}

export const daysUntil = (s: MockState, iso: string) => daysBetween(today(s), iso.slice(0, 10) as DateKey);
