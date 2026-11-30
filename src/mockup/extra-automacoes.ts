/**
 * Central de automações da demonstração: as seis automações do "fazer já" da pesquisa de automações para lojas.
 *
 * - Avisos internos (só para a equipe): falha na sincronização com a loja virtual e resumo diário para o dono.
 * - Mensagens para clientes: Pix/boleto não pago, carrinho abandonado em sequência, boas-vindas e parcela a receber.
 *   Cada uma pode ficar desligada, em "rascunho para aprovar" (cada mensagem passa por Aprovações) ou em
 *   "automática com texto aprovado" (o dono aprova o texto uma vez; desconto e cupom nunca entram nesse modo).
 *
 * Tudo é simulado: nenhum e-mail sai de verdade. O estado fica em `state.automations`, criado sob demanda (sem
 * mudar o formato salvo da demonstração).
 */
import type { MCustomer, MockState } from "./types";
import type { MStoreLink } from "./extra-loja";
import { B } from "./base";
import { MockError, assertCan, audit, createEmail, customerName, notify, nowIso, sendEmail, submitEmail, today, uid } from "./logic";
import { createOpportunity } from "./extra-vendas-crm";
import { dispatchUrgent, notifyStuck, setSmartSettings, smartAlerts, stuckNotice } from "./extra-estoque-inteligente";
import { formatBRL } from "@/lib/money";
import { addDays, dateKey, daysBetween } from "@/lib/dates";

const fail = (msg: string): never => {
  throw new MockError(msg);
};

// ------------------------------------------------------------------ catálogo

export type AutoId = "SYNC_FALHA" | "RESUMO_DIARIO" | "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO" | "PIX_PENDENTE" | "CARRINHO" | "BOAS_VINDAS" | "PARCELA";
export type AutoMode = "DESLIGADA" | "LIGADA" | "RASCUNHO" | "REGRA";
export type AutoStep = { subject: string; body: string };
export type AutoConfig = { mode: AutoMode; steps: AutoStep[]; approvedAt: string | null; approvedBy: string | null; param: number };
export type AutoOutcome = "ENVIADO" | "AGENDADO" | "RASCUNHO" | "ALERTA" | "RESOLVIDO" | "IGNORADO";
export type MAutoRun = { id: string; at: string; auto: AutoId; outcome: AutoOutcome; detail: string; href?: string; revenueCents?: number };
export type SyncIssueKind = "PEDIDO" | "ESTOQUE" | "CANCELAMENTO" | "SEM_RESPOSTA";
export type MSyncIssue = { id: string; at: string; kind: SyncIssueKind; title: string; detail: string; resolvedAt: string | null; resolvedBy: string | null };
export type MAutomations = { config: Record<AutoId, AutoConfig>; runs: MAutoRun[]; issues: MSyncIssue[] };

export type AutoMeta = {
  name: string;
  /** Para quem vai: a equipe da loja ou o cliente. */
  audience: "EQUIPE" | "CLIENTE";
  when: string;
  does: string;
  why: string;
  modes: AutoMode[];
  /** Momento de cada mensagem da sequência (o índice segue `steps`). */
  stepWhen: string[];
  /** Mensagens que vão sempre como rascunho para aprovar, mesmo no modo automático. */
  alwaysDraft?: number[];
  /** Precisa de permissão para receber novidades (LGPD). */
  needsConsent: boolean;
  param?: { label: string; options: { value: number; label: string }[] };
  depends?: string;
};

export const AUTO_ORDER: AutoId[] = ["SYNC_FALHA", "RESUMO_DIARIO", "ESTOQUE_ACABANDO", "ESTOQUE_PARADO", "PIX_PENDENTE", "CARRINHO", "BOAS_VINDAS", "PARCELA"];

export const AUTO_META: Record<AutoId, AutoMeta> = {
  SYNC_FALHA: {
    name: "Aviso de falha com a loja virtual",
    audience: "EQUIPE",
    when: "Um pedido, cancelamento ou saldo de estoque não passa entre a loja virtual e o Jett, ou a loja para de responder.",
    does: "Mostra o problema no painel “Hoje na loja” e manda um e-mail para quem cuida da loja, com o que falhou e o botão “Tentar de novo”.",
    why: "Sincronização que falha em silêncio é a reclamação mais comum contra sistemas de gestão: estoque errado na loja e pedido que não entrou.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Avisar quando a loja ficar sem responder por", options: [2, 6, 12].map((h) => ({ value: h, label: `${h} horas` })) },
  },
  RESUMO_DIARIO: {
    name: "Resumo do dia para o dono",
    audience: "EQUIPE",
    when: "Todo dia de manhã, no horário escolhido.",
    does: "Um e-mail com as vendas de ontem, o que vence hoje, contas de fornecedor dos próximos 3 dias, produtos acabando, dinheiro parado no estoque e o que espera a equipe.",
    why: "Quem tem loja gasta cerca de 11 horas por semana com controle financeiro e papelada. O resumo junta tudo num lugar só.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Horário do envio", options: [7, 8, 9].map((h) => ({ value: h, label: `${h}h` })) },
  },
  ESTOQUE_ACABANDO: {
    name: "Aviso antes do estoque acabar",
    audience: "EQUIPE",
    when: "Um produto vai acabar antes de uma nova compra conseguir chegar, contando a venda por dia, o tempo que suas compras levam para chegar e uma folga.",
    does: "Na hora, só o urgente: o que acabou e vende, ou o que vai faltar mesmo comprando hoje. Cada produto é avisado uma vez por episódio. O resto vai no resumo do dia, com as novidades no topo. Nos primeiros 14 dias da loja, nada sai na hora (modo aprendizado). Quem decide e faz a compra é você; o Jett não fala com ninguém.",
    why: "Produto que falta é venda perdida e cliente que vai comprar no concorrente. Avisar só quando já acabou é tarde: a compra ainda leva dias para chegar.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Folga de segurança além do tempo de chegada", options: [3, 7, 14].map((d) => ({ value: d, label: `${d} dias` })) },
  },
  ESTOQUE_PARADO: {
    name: "Aviso de produto empacado",
    audience: "EQUIPE",
    when: "Um produto passa do tempo escolhido sem vender, com dinheiro parado no estoque.",
    does: "Toda segunda de manhã, manda a lista dos empacados com o valor parado e uma sugestão para cada um: promoção, kit, oferta a quem compra parecido ou mudar o destaque. Nada muda sem aprovação.",
    why: "Produto parado prende o dinheiro que pagaria a próxima compra. Quanto antes a loja age, menor o desconto necessário para vender.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Avisar quando ficar sem vender por", options: [30, 60, 90].map((d) => ({ value: d, label: `${d} dias` })) },
  },
  PIX_PENDENTE: {
    name: "Lembrete de Pix ou boleto não pago",
    audience: "CLIENTE",
    when: "Um pedido da loja virtual continua aguardando pagamento depois do tempo escolhido.",
    does: "Manda um lembrete com o link do próprio pedido na loja, para o cliente pagar o Pix ou o boleto que já gerou.",
    why: "É o carrinho abandonado do Brasil: o Pix já é a forma de pagamento mais usada no comércio online, e muita gente gera o código e não paga.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Depois do tempo escolhido"],
    needsConsent: false,
    param: { label: "Esperar antes do lembrete", options: [1, 2, 6, 12].map((h) => ({ value: h, label: h === 1 ? "1 hora" : `${h} horas` })) },
    depends: "Funciona com lojas que enviam ao Jett os pedidos ainda não pagos.",
  },
  CARRINHO: {
    name: "Carrinho abandonado em sequência",
    audience: "CLIENTE",
    when: "Um cliente deixa produtos no carrinho da loja virtual sem finalizar.",
    does: "Vira oportunidade em Clientes e manda até duas mensagens: a primeira poucas horas depois e a segunda no dia seguinte, sem desconto.",
    why: "Entre as mensagens automáticas, o lembrete de carrinho é a que mais traz vendas por cliente alcançado.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Depois do tempo escolhido", "24 horas depois"],
    needsConsent: true,
    param: { label: "Primeira mensagem depois de", options: [2, 3, 4].map((h) => ({ value: h, label: `${h} horas` })) },
  },
  BOAS_VINDAS: {
    name: "Série de boas-vindas",
    audience: "CLIENTE",
    when: "Primeira compra confirmada de um cliente que aceitou receber novidades.",
    does: "Três e-mails: no dia, 3 dias depois e 7 dias depois. Apresentam a loja, a política de troca e os mais vendidos.",
    why: "Depois do carrinho, a série de boas-vindas é a mensagem automática que mais traz vendas. Uma série rende mais que um e-mail só.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["No dia da compra", "3 dias depois", "7 dias depois"],
    needsConsent: true,
  },
  PARCELA: {
    name: "Lembrete de parcela a receber",
    audience: "CLIENTE",
    when: "Uma venda a prazo tem parcela perto de vencer ou vencida.",
    does: "Avisa o cliente antes do vencimento, com valor e data calculados pelo Jett. Se a parcela atrasar, prepara um lembrete para a equipe aprovar.",
    why: "Cobrança organizada é o ponto forte dos sistemas financeiros, e controlar o caixa toma tempo de 4 em cada 10 donos de loja.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Antes do vencimento", "1 dia depois do vencimento", "7 dias depois do vencimento"],
    alwaysDraft: [1, 2],
    needsConsent: false,
    param: { label: "Avisar antes do vencimento", options: [1, 3, 5].map((d) => ({ value: d, label: d === 1 ? "1 dia antes" : `${d} dias antes` })) },
  },
};

export const MODE_INFO: Record<AutoMode, { label: string; short: string; hint: string }> = {
  DESLIGADA: { label: "Desligada", short: "Desligada", hint: "Nada acontece." },
  LIGADA: { label: "Ligada", short: "Ligada", hint: "Avisa só a equipe da loja. Nada vai para clientes." },
  RASCUNHO: { label: "Rascunho para aprovar", short: "Para aprovar", hint: "Cada mensagem fica em Aprovações e só sai quando alguém aprova." },
  REGRA: { label: "Automática com texto aprovado", short: "Automática", hint: "Você aprova o texto uma vez e as mensagens saem sozinhas, sempre com o mesmo texto." },
};

export const OUTCOME_LABEL: Record<AutoOutcome, string> = {
  ENVIADO: "Enviado",
  AGENDADO: "Agendado",
  RASCUNHO: "Para aprovar",
  ALERTA: "Alerta",
  RESOLVIDO: "Resolvido",
  IGNORADO: "Não enviado",
};

/** Textos com estas palavras não podem sair sozinhos: desconto é sempre decidido por uma pessoa. */
const NO_AUTO = /desconto|cupom|% ?off|\d+ ?%/i;

const TEXTS: Partial<Record<AutoId, AutoStep[]>> = {
  PIX_PENDENTE: [
    {
      subject: "{nome}, seu pedido {pedido} está esperando o pagamento",
      body: "Olá, {nome}!\n\nSeu pedido {pedido} ({valor}) está reservado, mas o pagamento ainda não apareceu para nós. O código do Pix ou o boleto continua valendo pelo link abaixo:\n\n{link}\n\nSe já pagou, pode ignorar esta mensagem. Qualquer dúvida, é só responder.\n\n{loja}",
    },
  ],
  CARRINHO: [
    {
      subject: "{nome}, o {produto} ainda está no seu carrinho",
      body: "Olá, {nome}!\n\nVimos que você deixou o {produto} ({valor}) no carrinho. Ainda temos em estoque.\n\nSe ficou alguma dúvida sobre tamanho, prazo ou troca, é só responder este e-mail.\n\n{loja}",
    },
    {
      subject: "Separamos o {produto} para você",
      body: "Oi, {nome}!\n\nO {produto} continua disponível, mas o estoque é pequeno. Se quiser finalizar, o carrinho está guardado em:\n\n{link}\n\nQualquer dúvida, responda este e-mail que a equipe ajuda.\n\n{loja}",
    },
  ],
  BOAS_VINDAS: [
    {
      subject: "Boas-vindas à {loja}, {nome}!",
      body: "Olá, {nome}!\n\nObrigado pela sua primeira compra. Estamos por aqui para o que precisar: é só responder este e-mail ou chamar no chat do site.\n\nHorário de atendimento: {horario}.\n\n{loja}",
    },
    {
      subject: "Como funciona a troca na {loja}",
      body: "Oi, {nome}!\n\nSe algo não serviu, a troca é simples: fale com a gente pelo chat do site ou respondendo este e-mail, com o número do pedido.\n\n{loja}",
    },
    {
      subject: "Os mais procurados da semana",
      body: "Oi, {nome}!\n\nSeparamos os produtos mais procurados da loja nesta semana:\n\n{maisVendidos}\n\nSe quiser ajuda para escolher, é só responder.\n\n{loja}",
    },
  ],
  PARCELA: [
    {
      subject: "Lembrete: parcela de {valor} vence em {vencimento}",
      body: "Olá, {nome}!\n\nPassando para lembrar que a parcela de {valor} do pedido {pedido} vence em {vencimento}.\n\nSe já pagou, pode ignorar este aviso.\n\n{loja}",
    },
    {
      subject: "Parcela de {valor} em aberto",
      body: "Olá, {nome}!\n\nNão encontramos o pagamento da parcela de {valor} do pedido {pedido}, que venceu em {vencimento}. Se precisar de ajuda, responda este e-mail que nossa equipe entra em contato.\n\n{loja}",
    },
    {
      subject: "Pedido {pedido}: parcela ainda em aberto",
      body: "Olá, {nome}!\n\nA parcela de {valor} do pedido {pedido}, vencida em {vencimento}, continua em aberto. Fale com a gente para combinar a melhor forma de acertar.\n\n{loja}",
    },
  ],
};

const DEFAULT_MODE: Record<AutoId, AutoMode> = { SYNC_FALHA: "LIGADA", RESUMO_DIARIO: "LIGADA", ESTOQUE_ACABANDO: "LIGADA", ESTOQUE_PARADO: "LIGADA", PIX_PENDENTE: "RASCUNHO", CARRINHO: "RASCUNHO", BOAS_VINDAS: "DESLIGADA", PARCELA: "RASCUNHO" };
const DEFAULT_PARAM: Record<AutoId, number> = { SYNC_FALHA: 6, RESUMO_DIARIO: 8, ESTOQUE_ACABANDO: 7, ESTOQUE_PARADO: 30, PIX_PENDENTE: 2, CARRINHO: 3, BOAS_VINDAS: 0, PARCELA: 3 };

// ------------------------------------------------------------------ estado

type WithAuto = MockState & { automations?: MAutomations };

/** Horário fixo num dia relativo ao de hoje (o histórico de exemplo não muda a cada tela). */
const at = (s: MockState, daysAgo: number, hhmm: string) => new Date(`${addDays(today(s), -daysAgo)}T${hhmm}:00-03:00`).toISOString();

function seed(s: MockState): MAutomations {
  const config = Object.fromEntries(
    AUTO_ORDER.map((id) => [id, { mode: DEFAULT_MODE[id], steps: structuredClone(TEXTS[id] ?? []), approvedAt: null, approvedBy: null, param: DEFAULT_PARAM[id] }]),
  ) as Record<AutoId, AutoConfig>;
  const people = s.customers.filter((c) => c.email).map((c) => c.name);
  const optIn = s.customers.filter((c) => c.email && c.marketingAllowed).map((c) => c.name);
  const optOut = s.customers.filter((c) => c.email && !c.marketingAllowed).map((c) => c.name);
  const who = (i: number) => people[i % Math.max(people.length, 1)] ?? "Cliente";
  const fan = (i: number) => optIn[i % Math.max(optIn.length, 1)] ?? who(i);
  const prods = s.products.filter((p) => p.active && p.tracksStock);
  const prod = (i: number) => prods[i % Math.max(prods.length, 1)];
  const runs: MAutoRun[] = [];
  const add = (r: Omit<MAutoRun, "id">) => runs.push({ id: uid("aut"), ...r });
  for (let d = 1; d <= 6; d++) add({ at: at(s, d, "08:00"), auto: "RESUMO_DIARIO", outcome: "ENVIADO", detail: "Resumo do dia enviado para a gestão da loja." });
  const p0 = prod(0);
  const p1 = prod(1);
  if (p0) add({ at: at(s, 2, "17:40"), auto: "CARRINHO", outcome: "ENVIADO", detail: `1ª mensagem para ${fan(0)} sobre ${p0.name}. Voltou e comprou no mesmo dia.`, revenueCents: p0.priceCents });
  if (p1) add({ at: at(s, 4, "11:15"), auto: "CARRINHO", outcome: "ENVIADO", detail: `2ª mensagem para ${fan(1)} sobre ${p1.name}. Comprou no dia seguinte.`, revenueCents: p1.priceCents });
  if (p0 && optOut.length) add({ at: at(s, 5, "15:05"), auto: "CARRINHO", outcome: "IGNORADO", detail: `${optOut[0]} deixou ${p0.name} no carrinho, mas não aceitou receber novidades. Ficou só a oportunidade.` });
  if (p1) add({ at: at(s, 3, "21:30"), auto: "PIX_PENDENTE", outcome: "ENVIADO", detail: `Lembrete do Pix para ${who(3)} (pedido #1047). Pagou 40 minutos depois.`, revenueCents: p1.priceCents });
  add({ at: at(s, 6, "10:00"), auto: "PARCELA", outcome: "ENVIADO", detail: `Aviso de parcela para ${who(4)}, 3 dias antes do vencimento. Paga em dia.` });
  const short = s.products.find((p) => p.active && p.tracksStock && p.quantity > 0 && p.quantity <= p.minQuantity);
  if (short) add({ at: at(s, 1, "10:20"), auto: "ESTOQUE_ACABANDO", outcome: "ALERTA", detail: `${short.name} acaba antes de a reposição chegar. Aviso no painel e por e-mail para a gestão.`, href: `${B}/inventario?tab=avisos&p=${short.id}` });
  add({ at: at(s, 5, "08:00"), auto: "ESTOQUE_PARADO", outcome: "ALERTA", detail: "Lista semanal de produtos empacados enviada para a gestão, com o valor parado e uma sugestão para cada um.", href: `${B}/inventario?tab=avisos` });
  add({ at: at(s, 3, "09:12"), auto: "SYNC_FALHA", outcome: "ALERTA", detail: "O pedido #1044 da loja virtual não entrou no Jett: a loja respondeu com erro ao enviar os itens." });
  add({ at: at(s, 3, "09:31"), auto: "SYNC_FALHA", outcome: "RESOLVIDO", detail: "Pedido #1044 importado depois de “Tentar de novo”." });
  runs.sort((a, b) => b.at.localeCompare(a.at));
  return { config, runs, issues: [] };
}

const cache = new WeakMap<MockState, MAutomations>();

/** Demonstrações salvas antes de uma automação nova existir ganham a configuração padrão dela. */
function withDefaults(a: MAutomations): MAutomations {
  const missing = AUTO_ORDER.filter((id) => !a.config[id]);
  if (!missing.length) return a;
  const config = { ...a.config };
  for (const id of missing) config[id] = { mode: DEFAULT_MODE[id], steps: structuredClone(TEXTS[id] ?? []), approvedAt: null, approvedBy: null, param: DEFAULT_PARAM[id] };
  return { ...a, config };
}
const filled = new WeakMap<MAutomations, MAutomations>();

export function readAutomations(s: MockState): MAutomations {
  const stored = (s as WithAuto).automations;
  if (stored) {
    let f = filled.get(stored);
    if (!f) filled.set(stored, (f = withDefaults(stored)));
    return f;
  }
  let v = cache.get(s);
  if (!v) cache.set(s, (v = seed(s)));
  return v;
}

function ensure(s: MockState): MAutomations {
  const w = s as WithAuto;
  if (!w.automations) w.automations = seed(s);
  else w.automations = withDefaults(w.automations);
  return w.automations;
}

function addRun(a: MAutomations, r: Omit<MAutoRun, "id" | "at">) {
  const run = { id: uid("aut"), at: nowIso(), ...r };
  a.runs.unshift(run);
  if (a.runs.length > 200) a.runs.length = 200;
  return run;
}

// ------------------------------------------------------------------ leitura

const isOn = (m: AutoMode) => m !== "DESLIGADA";

export function autoStats(s: MockState, id: AutoId) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const runs = readAutomations(s).runs.filter((r) => r.auto === id && r.at >= since);
  return {
    sent: runs.filter((r) => r.outcome === "ENVIADO").length,
    drafts: runs.filter((r) => r.outcome === "RASCUNHO").length,
    alerts: runs.filter((r) => r.outcome === "ALERTA").length,
    revenueCents: runs.reduce((t, r) => t + (r.revenueCents ?? 0), 0),
    last: runs[0] ?? null,
  };
}

export function automationsSummary(s: MockState) {
  const a = readAutomations(s);
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = a.runs.filter((r) => r.at >= since);
  const draftIds = new Set(recent.filter((r) => r.outcome === "RASCUNHO" && r.href).map((r) => r.href!.split("/").pop()));
  return {
    on: AUTO_ORDER.filter((id) => isOn(a.config[id].mode)).length,
    sent: recent.filter((r) => r.outcome === "ENVIADO").length,
    waiting: s.emails.filter((e) => e.state === "AGUARDANDO_APROVACAO" && draftIds.has(e.id)).length,
    revenueCents: recent.reduce((t, r) => t + (r.revenueCents ?? 0), 0),
    openIssues: a.issues.filter((i) => !i.resolvedAt),
  };
}

export function openSyncIssues(s: MockState) {
  return readAutomations(s).issues.filter((i) => !i.resolvedAt);
}

const firstName = (n: string) => n.split(" ")[0];
const brDate = (k: string) => k.split("-").reverse().join("/");

function vars(s: MockState, extra: Record<string, string>) {
  const co = s.settings.company;
  const top = s.products.filter((p) => p.active && p.tracksStock && p.quantity > 0).slice(0, 3).map((p) => `• ${p.name} (${formatBRL(p.priceCents)})`).join("\n");
  return { loja: co.displayName || s.org.name, segmento: co.segment || "varejo", horario: co.businessHours || "segunda a sábado", maisVendidos: top, link: "https://sualoja.com.br/pedido", ...extra };
}

export function fill(t: string, v: Record<string, string>) {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}

/** Exemplo para a prévia do texto, com o primeiro cliente e produto do cadastro. */
export function previewVars(s: MockState, id: AutoId) {
  const c = s.customers.find((x) => x.email) ?? null;
  const p = s.products.find((x) => x.active && x.tracksStock) ?? null;
  return vars(s, {
    nome: c ? firstName(c.name) : "Mariana",
    produto: p?.name ?? "Tênis de corrida",
    valor: formatBRL(id === "PARCELA" ? 45000 : (p?.priceCents ?? 19990)),
    pedido: "#1052",
    vencimento: brDate(addDays(today(s), 3)),
  });
}

// ------------------------------------------------------------------ resumo do dia

export type DigestItem = { text: string; href?: string; tone?: "danger" | "warning" };
export type DigestSection = { title: string; items: DigestItem[]; empty: string };

const paid = (p: { payments: { amountCents: number }[] }) => p.payments.reduce((t, x) => t + x.amountCents, 0);

function openReceivables(s: MockState) {
  const out: { orderId: string; number: number; customerId: string | null; dueDate: string; amountCents: number }[] = [];
  for (const o of s.orders) {
    if (o.status !== "CONFIRMED" || !o.receivables.length) continue;
    let received = o.receipts.reduce((t, r) => t + r.amountCents, 0);
    for (const r of [...o.receivables].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
      const covered = Math.min(received, r.amountCents);
      received -= covered;
      if (covered < r.amountCents) out.push({ orderId: o.id, number: o.number, customerId: o.customerId, dueDate: r.dueDate, amountCents: r.amountCents - covered });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function dailyDigest(s: MockState): { subject: string; to: string[]; sections: DigestSection[] } {
  const ref = today(s);
  const tz = s.org.timezone;
  const yesterday = addDays(ref, -1);
  const sold = s.orders.filter((o) => o.status === "CONFIRMED" && o.confirmedAt && dateKey(new Date(o.confirmedAt), tz) === yesterday);
  const soldTotal = sold.reduce((t, o) => t + o.totalCents, 0);

  const recv = openReceivables(s).filter((r) => r.dueDate <= addDays(ref, 3));
  const supplierName = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? "Fornecedor";
  const bills = s.purchases
    .flatMap((p) => p.installments.map((i) => ({ p, i, open: i.amountCents - paid(i) })))
    .filter((x) => x.open > 0 && x.i.dueDate <= addDays(ref, 3))
    .sort((a, b) => a.i.dueDate.localeCompare(b.i.dueDate));
  const when = (k: string) => {
    const d = daysBetween(ref, k);
    return d < 0 ? `venceu há ${-d} dia${d === -1 ? "" : "s"}` : d === 0 ? "vence hoje" : d === 1 ? "vence amanhã" : `vence em ${d} dias`;
  };

  const smart = smartAlerts(s);
  const waiting = s.conversations.filter((c) => c.status === "WAITING_HUMAN");
  const approvals = s.approvals.filter((a) => a.state === "PENDENTE");
  const issues = openSyncIssues(s);

  const sections: DigestSection[] = [
    {
      title: "Vendas de ontem",
      items: sold.length ? [{ text: `${sold.length} venda${sold.length === 1 ? "" : "s"}, ${formatBRL(soldTotal)} no total.`, href: `${B}/vendas` }] : [],
      empty: "Nenhuma venda confirmada ontem.",
    },
    {
      title: "A receber de clientes",
      items: recv.map((r) => ({ text: `${customerName(s, r.customerId)}: ${formatBRL(r.amountCents)} do pedido #${r.number}, ${when(r.dueDate)}.`, href: `${B}/vendas/${r.orderId}`, tone: r.dueDate < ref ? ("danger" as const) : undefined })),
      empty: "Nada vence nos próximos 3 dias.",
    },
    {
      title: "Contas de fornecedor",
      items: bills.map((b) => ({ text: `${supplierName(b.p.supplierId)}: ${formatBRL(b.open)} da compra ${b.p.reference}, ${when(b.i.dueDate)}.`, href: `${B}/inventario?tab=prazos`, tone: b.i.dueDate <= ref ? ("danger" as const) : ("warning" as const) })),
      empty: "Nenhuma conta vence nos próximos 3 dias.",
    },
    {
      title: "Estoque",
      items: [
        ...smart.fresh.map((r) => ({ text: `Novo: ${r.status === "ACABOU" ? `${r.product.name} acabou` : `${r.product.name} ${r.rangeText ?? "está acabando"}`}. Sugestão de compra: ${r.suggestQty} un.`, href: `${B}/inventario?tab=avisos&p=${r.product.id}`, tone: "danger" as const })),
        ...[...smart.out, ...smart.now].filter((r) => !smart.fresh.includes(r)).map((r) => ({ text: `${r.status === "ACABOU" ? `${r.product.name} continua em falta` : `${r.product.name}: restam ${r.product.quantity} un., ${r.rangeText ?? "no mínimo"}`}. Sugestão de compra: ${r.suggestQty} un.`, href: `${B}/inventario?tab=avisos&p=${r.product.id}`, tone: "warning" as const })),
        ...smart.week.map((r) => ({ text: `${r.product.name}: ${r.rangeText}. Dá para comprar esta semana.`, href: `${B}/inventario?tab=avisos&p=${r.product.id}`, tone: "warning" as const })),
        ...(smart.check.length ? [{ text: `${smart.check.length} produto${smart.check.length === 1 ? "" : "s"} para conferir na prateleira antes de comprar ou promover.`, href: `${B}/inventario?tab=avisos&ver=conferir`, tone: "warning" as const }] : []),
        ...(smart.stuck.length ? [{ text: `${smart.stuck.length} produto${smart.stuck.length === 1 ? "" : "s"} empacado${smart.stuck.length === 1 ? "" : "s"}, ${formatBRL(smart.stuckCents)} parados no estoque.`, href: `${B}/inventario?tab=avisos&ver=empacados` }] : []),
        ...(smart.healthy ? [{ text: `${smart.healthy} produto${smart.healthy === 1 ? "" : "s"} em dia.` }] : []),
      ],
      empty: "Nada para repor e nada empacado.",
    },
    {
      title: "Esperando a equipe",
      items: [
        ...(waiting.length ? [{ text: `${waiting.length} cliente${waiting.length === 1 ? " espera" : "s esperam"} resposta no atendimento.`, href: `${B}/atendimento` }] : []),
        ...(approvals.length ? [{ text: `${approvals.length} aprovaç${approvals.length === 1 ? "ão" : "ões"} para decidir.`, href: `${B}/configuracoes?tab=aprovacoes` }] : []),
        ...issues.map((i) => ({ text: `Loja virtual: ${i.title}`, href: `${B}/agentes?tab=automacoes&a=SYNC_FALHA`, tone: "danger" as const })),
      ],
      empty: "Ninguém esperando.",
    },
  ];
  const to = s.users.filter((u) => u.role !== "OPERADOR").map((u) => u.email);
  const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${ref}T12:00:00-03:00`));
  return { subject: `Resumo de ${longDate}: ${s.settings.company.displayName || s.org.name}`, to, sections };
}

// ------------------------------------------------------------------ configuração

export function setAutoMode(s: MockState, id: AutoId, mode: AutoMode) {
  assertCan(s, "settings:write", "Somente gestor ou administrador liga ou desliga automações.");
  const meta = AUTO_META[id];
  if (!meta.modes.includes(mode)) fail("Modo indisponível para esta automação.");
  const a = ensure(s);
  const c = a.config[id];
  if (mode === "REGRA" && !c.approvedAt) fail("Aprove o texto das mensagens antes de ligar o envio automático.");
  c.mode = mode;
  audit(s, "automacao.modo", meta.name, MODE_INFO[mode].label);
  return mode;
}

export function setAutoParam(s: MockState, id: AutoId, value: number) {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera automações.");
  ensure(s).config[id].param = value;
  if (id === "ESTOQUE_ACABANDO") setSmartSettings(s, { safetyDays: value });
  if (id === "ESTOQUE_PARADO") s.settings.inventory.noSaleDays = value;
  audit(s, "automacao.ajuste", AUTO_META[id].name, `${AUTO_META[id].param?.label ?? "Ajuste"}: ${AUTO_META[id].param?.options.find((o) => o.value === value)?.label ?? value}`);
}

/** Salvar texto novo retira a aprovação; se estava automática, volta para rascunho até aprovarem de novo. */
export function saveAutoSteps(s: MockState, id: AutoId, steps: AutoStep[]): { changed: boolean; downgraded: boolean } {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera automações.");
  const c = ensure(s).config[id];
  if (steps.some((x) => x.subject.trim().length < 3 || x.body.trim().length < 10)) fail("Cada mensagem precisa de assunto e texto.");
  const changed = JSON.stringify(steps) !== JSON.stringify(c.steps);
  if (!changed) return { changed: false, downgraded: false };
  c.steps = steps.map((x) => ({ subject: x.subject.trim(), body: x.body.trim() }));
  const downgraded = c.mode === "REGRA";
  c.approvedAt = null;
  c.approvedBy = null;
  if (downgraded) c.mode = "RASCUNHO";
  audit(s, "automacao.texto", AUTO_META[id].name, downgraded ? "Texto alterado: voltou para rascunho até nova aprovação" : "Texto alterado");
  return { changed, downgraded };
}

export function approveAutoText(s: MockState, id: AutoId) {
  assertCan(s, "mail:approve", "Somente gestor ou administrador aprova o texto de uma automação.");
  const c = ensure(s).config[id];
  const meta = AUTO_META[id];
  const autoSteps = c.steps.filter((_, i) => !meta.alwaysDraft?.includes(i));
  if (autoSteps.some((x) => NO_AUTO.test(`${x.subject} ${x.body}`))) fail("Mensagens com desconto, cupom ou porcentagem não podem sair sozinhas. Tire a oferta do texto: desconto é sempre decidido por uma pessoa.");
  c.approvedAt = nowIso();
  c.approvedBy = s.users.find((u) => u.id === s.currentUserId)?.name ?? "Equipe";
  audit(s, "automacao.aprovar_texto", meta.name, `Texto aprovado por ${c.approvedBy}`);
}

export function resetAutoSteps(s: MockState, id: AutoId) {
  return saveAutoSteps(s, id, structuredClone(TEXTS[id] ?? []));
}

// ------------------------------------------------------------------ envio de uma mensagem

function deliver(s: MockState, id: AutoId, step: number, cust: MCustomer, v: Record<string, string>, o: { marketing: boolean; orderId?: string | null; scheduleAt?: string | null }): { outcome: AutoOutcome; href: string } {
  const a = ensure(s);
  const c = a.config[id];
  const meta = AUTO_META[id];
  const t = c.steps[step] ?? fail("Mensagem não configurada.");
  const e = createEmail(s, { customerId: cust.id, orderId: o.orderId ?? null, type: "ACOMPANHAMENTO", subject: fill(t.subject, v), body: fill(t.body, v) });
  e.marketing = o.marketing;
  const href = `${B}/mailx/${e.id}`;
  const automatic = c.mode === "REGRA" && !!c.approvedAt && !meta.alwaysDraft?.includes(step);
  if (!automatic) {
    submitEmail(s, e.id);
    return { outcome: "RASCUNHO", href };
  }
  e.state = "APROVADO";
  e.approvedVersion = e.version;
  e.approvedBy = `Texto aprovado por ${c.approvedBy}`;
  if (o.scheduleAt) {
    e.state = "AGENDADO";
    e.scheduledAt = o.scheduleAt;
    return { outcome: "AGENDADO", href };
  }
  sendEmail(s, e.id, true);
  return { outcome: "ENVIADO", href };
}

const outcomeText = (o: AutoOutcome) => (o === "RASCUNHO" ? "Ficou em Aprovações para a equipe revisar." : o === "AGENDADO" ? "Agendada." : "Enviada (simulação: nenhum e-mail real saiu).");

function pickCustomer(s: MockState, filter: (c: MCustomer) => boolean = () => true) {
  const l = s.storeLink;
  const pool = s.customers.filter((c) => c.email && filter(c));
  const fromStore = l ? pool.filter((c) => l.customerIds.includes(c.id)) : [];
  const list = fromStore.length ? fromStore : pool;
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

function pickProduct(s: MockState) {
  const prods = s.products.filter((p) => p.active && p.tracksStock && p.quantity > 0);
  return prods.length ? prods[Math.floor(Math.random() * prods.length)] : null;
}

function storeLog(s: MockState, ok: boolean, detail: string) {
  const l: MStoreLink | undefined = s.storeLink;
  if (!l) return;
  l.log.unshift({ id: uid("slg"), at: nowIso(), kind: "AVISO", ok, detail, href: `${B}/agentes?tab=automacoes&a=SYNC_FALHA` });
  if (l.log.length > 120) l.log.length = 120;
}

// ------------------------------------------------------------------ simulações ("o que aconteceria agora")

const ISSUES: { kind: SyncIssueKind; title: (n: number, prod: string, h: number) => string; detail: string }[] = [
  { kind: "PEDIDO", title: (n) => `o pedido #${n} não entrou no Jett`, detail: "A loja respondeu com erro ao enviar os itens do pedido. O estoque desse pedido ainda não foi baixado." },
  { kind: "ESTOQUE", title: (_, p) => `o saldo de ${p} não foi atualizado na loja`, detail: "A loja recusou a alteração de saldo. Até corrigir, a loja pode vender uma peça que já acabou." },
  { kind: "CANCELAMENTO", title: (n) => `o cancelamento do pedido #${n} não chegou`, detail: "O pedido foi cancelado na loja, mas as peças ainda não voltaram para o estoque do Jett." },
  { kind: "SEM_RESPOSTA", title: (_, __, h) => `a loja virtual não responde há ${h} horas`, detail: "Pedidos, carrinhos e saldos ficam parados até a conexão voltar. Pode ser instabilidade da plataforma ou chave de acesso vencida." },
];

export function simulateAutomation(s: MockState, id: AutoId): string {
  const a = ensure(s);
  const c = a.config[id];
  const meta = AUTO_META[id];
  if (!isOn(c.mode)) fail(`Ligue “${meta.name}” para simular.`);
  const n = 1050 + Math.floor(Math.random() * 40);

  if (id === "SYNC_FALHA") {
    const kind = ISSUES[a.issues.length % ISSUES.length];
    const prod = pickProduct(s)?.name ?? "um produto";
    const title = kind.title(n, prod, c.param);
    const issue: MSyncIssue = { id: uid("syn"), at: nowIso(), kind: kind.kind, title, detail: kind.detail, resolvedAt: null, resolvedBy: null };
    a.issues.unshift(issue);
    const to = s.users.filter((u) => u.role !== "OPERADOR").map((u) => u.name.split(" ")[0]).join(" e ");
    addRun(a, { auto: id, outcome: "ALERTA", detail: `Loja virtual: ${title}. Aviso no painel e e-mail para ${to}.`, href: `${B}/agentes?tab=automacoes&a=SYNC_FALHA` });
    notify(s, "LOJA_SYNC", `Loja virtual: ${title}`, kind.detail, `${B}/agentes?tab=automacoes&a=SYNC_FALHA`);
    storeLog(s, false, `Falha: ${title}.`);
    return "Falha simulada: o aviso apareceu no painel “Hoje na loja” e nas notificações.";
  }

  if (id === "ESTOQUE_ACABANDO") {
    const r = dispatchUrgent(s);
    const brD = (k: string) => k.split("-").reverse().join("/");
    if (r.learning) {
      addRun(a, { auto: id, outcome: "IGNORADO", detail: `Modo aprendizado até ${brD(r.learning)}: ${r.lines.length ? `${r.lines.length} produto(s) urgentes foram para o resumo do dia, sem aviso imediato.` : "nada urgente."}` });
      return `Modo aprendizado até ${brD(r.learning)}: nada sai na hora, tudo vai para o resumo do dia.`;
    }
    if (!r.sent) {
      addRun(a, { auto: id, outcome: "IGNORADO", detail: "Nada novo e urgente: nenhum aviso imediato. O resto segue no resumo do dia." });
      return "Nada novo e urgente agora. Quem já foi avisado não recebe de novo.";
    }
    const to = s.users.filter((u) => u.role !== "OPERADOR").map((u) => u.name.split(" ")[0]).join(" e ");
    addRun(a, { auto: id, outcome: "ALERTA", detail: `${r.subject}. Aviso no painel e e-mail para ${to}: ${r.lines.map((l) => l.text.split(":")[0].split(" acabou")[0]).join(", ")}.`, href: `${B}/inventario?tab=avisos` });
    return `Aviso enviado: ${r.subject.toLowerCase()}. Esses produtos não serão avisados de novo até mudar a situação.`;
  }

  if (id === "ESTOQUE_PARADO") {
    const n = stuckNotice(s);
    if (!n.lines.length) {
      addRun(a, { auto: id, outcome: "IGNORADO", detail: "Nenhum produto empacado: nenhum aviso enviado." });
      return "Nenhum produto empacado agora.";
    }
    notifyStuck(s);
    addRun(a, { auto: id, outcome: "ALERTA", detail: `Lista da semana: ${n.subject}. Cada produto foi com uma sugestão do que fazer.`, href: `${B}/inventario?tab=avisos&ver=empacados` });
    return `Lista enviada: ${n.subject.toLowerCase()}.`;
  }

  if (id === "RESUMO_DIARIO") {
    const d = dailyDigest(s);
    const items = d.sections.reduce((t, x) => t + x.items.length, 0);
    addRun(a, { auto: id, outcome: "ENVIADO", detail: `Resumo do dia enviado para ${d.to.join(", ")} com ${items} ponto${items === 1 ? "" : "s"} de atenção (simulado).` });
    return "Resumo enviado em modo simulado.";
  }

  if (id === "PIX_PENDENTE") {
    const cust = pickCustomer(s) ?? fail("Nenhum cliente com e-mail para a simulação.");
    const p = pickProduct(s) ?? fail("Nenhum produto com estoque para a simulação.");
    const r = deliver(s, id, 0, cust, vars(s, { nome: firstName(cust.name), pedido: `#${n}`, valor: formatBRL(p.priceCents), produto: p.name }), { marketing: false });
    addRun(a, { auto: id, outcome: r.outcome, detail: `Pedido #${n} de ${cust.name} (${formatBRL(p.priceCents)}) aguardando Pix há ${c.param} h. Lembrete: ${outcomeText(r.outcome).toLowerCase()}`, href: r.href });
    return r.outcome === "RASCUNHO" ? "Lembrete criado e enviado para aprovação." : "Lembrete enviado (simulação).";
  }

  if (id === "CARRINHO") {
    const cust = pickCustomer(s) ?? fail("Nenhum cliente com e-mail para a simulação.");
    const p = pickProduct(s) ?? fail("Nenhum produto com estoque para a simulação.");
    createOpportunity(s, { customerId: cust.id, title: `Carrinho abandonado na loja: ${p.name}`, estimatedValueCents: p.priceCents });
    return cartReminder(s, cust, p.name, p.priceCents).trim();
  }

  if (id === "BOAS_VINDAS") {
    const cust = pickCustomer(s, (x) => x.marketingAllowed) ?? fail("Nenhum cliente que aceitou receber novidades.");
    const v = vars(s, { nome: firstName(cust.name) });
    const r0 = deliver(s, id, 0, cust, v, { marketing: true });
    let detail = `Primeira compra de ${cust.name}. 1ª mensagem: ${outcomeText(r0.outcome).toLowerCase()}`;
    if (r0.outcome === "ENVIADO") {
      deliver(s, id, 1, cust, v, { marketing: true, scheduleAt: new Date(Date.now() + 3 * 86_400_000).toISOString() });
      deliver(s, id, 2, cust, v, { marketing: true, scheduleAt: new Date(Date.now() + 7 * 86_400_000).toISOString() });
      detail += " As outras duas ficaram agendadas para daqui a 3 e 7 dias.";
    }
    addRun(a, { auto: id, outcome: r0.outcome, detail, href: r0.href });
    return r0.outcome === "RASCUNHO" ? "1ª mensagem criada e enviada para aprovação." : "Série iniciada: 1ª enviada, 2ª e 3ª agendadas.";
  }

  // PARCELA: aviso antes do vencimento de uma parcela em aberto (ou de um exemplo, se não houver venda a prazo)
  const open = openReceivables(s).find((r) => r.customerId && s.customers.find((x) => x.id === r.customerId)?.email);
  const cust = (open && s.customers.find((x) => x.id === open.customerId)) || pickCustomer(s) || fail("Nenhum cliente com e-mail para a simulação.");
  const amount = open?.amountCents ?? 45000;
  const due = addDays(today(s), c.param);
  const r = deliver(s, id, 0, cust, vars(s, { nome: firstName(cust.name), valor: formatBRL(amount), vencimento: brDate(due), pedido: open ? `#${open.number}` : `#${n}` }), { marketing: false, orderId: open?.orderId ?? null });
  addRun(a, { auto: id, outcome: r.outcome, detail: `Parcela de ${formatBRL(amount)} de ${cust.name} vence em ${brDate(due)}. Aviso: ${outcomeText(r.outcome).toLowerCase()}`, href: r.href });
  return r.outcome === "RASCUNHO" ? "Aviso criado e enviado para aprovação." : "Aviso enviado (simulação).";
}

/** Parcela vencida: sempre vira rascunho para aprovar, em qualquer modo. A IA nunca negocia juros, prazo ou desconto. */
export function simulateOverdue(s: MockState): string {
  const a = ensure(s);
  if (!isOn(a.config.PARCELA.mode)) fail("Ligue o lembrete de parcela para simular.");
  const cust = pickCustomer(s) ?? fail("Nenhum cliente com e-mail para a simulação.");
  const due = addDays(today(s), -1);
  const n = 1050 + Math.floor(Math.random() * 40);
  const r = deliver(s, "PARCELA", 1, cust, vars(s, { nome: firstName(cust.name), valor: formatBRL(32000), vencimento: brDate(due), pedido: `#${n}` }), { marketing: false });
  addRun(a, { auto: "PARCELA", outcome: r.outcome, detail: `Parcela de ${formatBRL(32000)} de ${cust.name} venceu ontem. Lembrete de atraso em Aprovações: renegociação é sempre com uma pessoa.`, href: r.href });
  return "Lembrete de atraso criado e enviado para aprovação.";
}

/**
 * Carrinho abandonado (também chamado pela integração com a loja virtual): segue o modo escolhido na central.
 * Sem permissão de novidades, fica só a oportunidade.
 */
export function cartReminder(s: MockState, cust: MCustomer, productName: string, priceCents: number): string {
  const a = ensure(s);
  const c = a.config.CARRINHO;
  if (c.mode === "DESLIGADA") {
    addRun(a, { auto: "CARRINHO", outcome: "IGNORADO", detail: `${cust.name} deixou ${productName} no carrinho. Automação desligada: ficou só a oportunidade.` });
    return " A automação de carrinho está desligada: ficou só a oportunidade.";
  }
  if (!cust.marketingAllowed) {
    addRun(a, { auto: "CARRINHO", outcome: "IGNORADO", detail: `${cust.name} deixou ${productName} no carrinho, mas não aceitou receber novidades. Ficou só a oportunidade.` });
    return " Sem e-mail: o cliente não aceitou receber novidades. Ficou só a oportunidade.";
  }
  const v = vars(s, { nome: firstName(cust.name), produto: productName, valor: formatBRL(priceCents) });
  const r0 = deliver(s, "CARRINHO", 0, cust, v, { marketing: true });
  let detail = `${cust.name} deixou ${productName} (${formatBRL(priceCents)}) no carrinho. 1ª mensagem em ${c.param} h: ${outcomeText(r0.outcome).toLowerCase()}`;
  if (r0.outcome === "ENVIADO") {
    deliver(s, "CARRINHO", 1, cust, v, { marketing: true, scheduleAt: new Date(Date.now() + 24 * 3_600_000).toISOString() });
    detail += " A 2ª ficou agendada para 24 horas depois.";
  }
  addRun(a, { auto: "CARRINHO", outcome: r0.outcome, detail, href: r0.href });
  return r0.outcome === "RASCUNHO" ? " O lembrete ficou em Aprovações e só sai depois de aprovado." : " O lembrete saiu pela regra aprovada na Central de automações e a 2ª mensagem ficou agendada.";
}

export function retrySync(s: MockState, issueId: string) {
  const a = ensure(s);
  const i = a.issues.find((x) => x.id === issueId) ?? fail("Aviso não encontrado.");
  if (i.resolvedAt) return;
  i.resolvedAt = nowIso();
  i.resolvedBy = s.users.find((u) => u.id === s.currentUserId)?.name ?? "Equipe";
  addRun(a, { auto: "SYNC_FALHA", outcome: "RESOLVIDO", detail: `Resolvido por ${i.resolvedBy} com “Tentar de novo”: ${i.title}.` });
  storeLog(s, true, `Resolvido depois de “Tentar de novo”: ${i.title}.`);
  audit(s, "loja.tentar_de_novo", "Loja virtual", i.title);
}
