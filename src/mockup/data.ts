/**
 * Dados fictícios do mockup, gerados por meio das próprias regras (FIFO, rateios, eventos),
 * para que estoque, lotes, vendas e indicadores sejam coerentes entre si.
 * Datas relativas à data de geração; nenhum dado real de pessoas.
 */
import { addDays, todayKey, keyToDate, type DateKey } from "@/lib/dates";
import { defaultRuleValues } from "@/lib/rules";
import type { MockState } from "./types";
import * as L from "./logic";

const iso = (k: DateKey, h = 14, m = 0) => {
  const d = keyToDate(k);
  d.setUTCHours(h + 3, m);
  return d.toISOString();
};

export function buildInitialState(): MockState {
  const T = todayKey("America/Sao_Paulo");
  const s: MockState = {
    version: 3,
    seededAt: T,
    org: { name: "Loja Movimento (fictícia)", timezone: "America/Sao_Paulo", dataMode: "DEMO" },
    currentUserId: "u_admin",
    users: [
      { id: "u_admin", name: "Ana Souza", email: "admin@jett.local", role: "ADMIN" },
      { id: "u_gestor", name: "Gustavo Lima", email: "gestor@jett.local", role: "GESTOR" },
      { id: "u_oper", name: "Olívia Ramos", email: "operador@jett.local", role: "OPERADOR" },
    ],
    settings: {
      inventory: { salesWindowDays: 30, stagnantAgeDays: 90, noSaleDays: 30, excessCoverageDays: 180, highValueLotCents: 200000, dueSoonDays: 15 },
      crm: { newCustomerDays: 30, recurringMinOrders: 2, inactiveDays: 90, vipMinTotalCents: 200000 },
      company: { displayName: "Loja Movimento", segment: "Artigos esportivos — loja física, online e B2B", email: "contato@lojamovimento.example", phone: "(11) 4000-0000", businessHours: "Seg. a sex., 9h às 18h; sáb., 9h às 13h" },
      referenceDate: null,
    },
    rules: defaultRuleValues(),
    products: [],
    warehouses: [
      { id: "w_central", name: "Depósito Central" },
      { id: "w_loja", name: "Loja Centro" },
    ],
    suppliers: [
      { id: "s_passo", name: "Passo Firme Calçados", contact: "comercial@passofirme.example" },
      { id: "s_aurora", name: "Malharia Aurora", contact: "vendas@aurora.example" },
      { id: "s_util", name: "Utilidades Brasil", contact: "pedidos@utilidades.example" },
    ],
    lots: [],
    purchases: [],
    movements: [],
    customers: [],
    orders: [],
    quotes: [],
    opportunities: [],
    conversations: [],
    tickets: [],
    tasks: [],
    satisfaction: [],
    emails: [],
    campaigns: [],
    approvals: [],
    audit: [],
    notifications: [],
    knowledge: [],
    pilot: [],
    counters: { order: 1000, ticket: 200, quote: 50, purchase: 0 },
  };

  // ---------------- produtos
  const prod = (sku: string, name: string, baseName: string | null, variant: string | null, category: string, price: number, min: number, tracks = true) =>
    L.createProduct(s, { sku, name, baseName, variant, category, description: "", priceCents: price, tracksStock: tracks, minQuantity: min, active: true, initialQuantity: 0, initialUnitCostCents: null, warehouseId: "w_central" });
  const run42 = prod("RUN-PRO-42", "Tênis Run Pro – 42", "Tênis Run Pro", "42", "Calçados", 29990, 5);
  const run41 = prod("RUN-PRO-41", "Tênis Run Pro – 41", "Tênis Run Pro", "41", "Calçados", 29990, 5);
  const dry = prod("DRY-M", "Camiseta Dry Fit – M", "Camiseta Dry Fit", "M", "Vestuário", 8990, 5);
  const term = prod("TERM-750", "Garrafa Térmica 750 ml", null, null, "Acessórios", 6990, 3);
  const short = prod("SHORT-P", "Short Esportivo – P", "Short Esportivo", "P", "Vestuário", 11990, 3);
  const serv = prod("SERV-01", "Serviço de personalização", null, null, "Serviços", 4990, 0, false);
  const corta = prod("CORTA-VENTO-M", "Jaqueta Corta-Vento – M", "Jaqueta Corta-Vento", "M", "Vestuário", 12000, 10);
  const trail = prod("TRAIL-X-40", "Tênis Trail X – 40", "Tênis Trail X", "40", "Calçados", 34990, 2);
  const mochila = prod("MOCH-URB-20", "Mochila Urban 20 L", null, null, "Acessórios", 25990, 3);
  const bone = prod("BONE-ABA", "Boné Aba Curva", null, null, "Acessórios", 5990, 2);
  s.products.forEach((p) => (p.description = `${p.name} — produto fictício para demonstração.`));

  // ---------------- compras, lotes e parcelas (5.5.2.4 + casos adicionais)
  const buy = (ref: string, supplierId: string, daysAgo: number, items: { productId: string; quantity: number; unitCostCents: number }[], installments: { dueIn: number; amountCents: number; paidDaysAgo?: number | null }[], warehouseId = "w_central") =>
    L.createPurchase(s, {
      supplierId,
      warehouseId,
      reference: ref,
      orderedAt: addDays(T, -daysAgo - 5),
      receivedAt: addDays(T, -daysAgo),
      items,
      installments: installments.map((x) => ({ dueDate: addDays(T, x.dueIn), amountCents: x.amountCents })),
      payments: installments.flatMap((x, idx) => (x.paidDaysAgo != null ? [{ installmentIndex: idx, paidAt: addDays(T, -x.paidDaysAgo), amountCents: x.amountCents }] : [])),
    });
  // Exemplo 5.5.2.4: 100 un. a R$ 80,00, recebidas há 90 dias; R$ 4.000 pagos, R$ 4.000 vencem em 7 dias
  buy("NF-1001", "s_aurora", 90, [{ productId: corta.id, quantity: 100, unitCostCents: 8000 }], [
    { dueIn: -60, amountCents: 400000, paidDaysAgo: 60 },
    { dueIn: 7, amountCents: 400000 },
  ]);
  // SKU pago e sem venda há 120 dias
  buy("NF-0950", "s_passo", 120, [{ productId: trail.id, quantity: 20, unitCostCents: 15000 }], [{ dueIn: -90, amountCents: 300000, paidDaysAgo: 92 }]);
  // múltiplos lotes do mesmo SKU (Run Pro 42) e Run Pro 41
  buy("NF-0980", "s_passo", 75, [
    { productId: run42.id, quantity: 8, unitCostCents: 16000 },
    { productId: run41.id, quantity: 9, unitCostCents: 16000 },
  ], [{ dueIn: -45, amountCents: 272000, paidDaysAgo: 45 }]);
  buy("NF-1040", "s_passo", 20, [{ productId: run42.id, quantity: 10, unitCostCents: 16500 }], [
    { dueIn: 10, amountCents: 82500 },
    { dueIn: 40, amountCents: 82500 },
  ]);
  buy("NF-1010", "s_aurora", 50, [{ productId: dry.id, quantity: 30, unitCostCents: 3500 }], [{ dueIn: -20, amountCents: 105000, paidDaysAgo: 20 }]);
  buy("NF-0990", "s_util", 100, [{ productId: term.id, quantity: 24, unitCostCents: 2800 }], [{ dueIn: -70, amountCents: 67200, paidDaysAgo: 70 }]);
  buy("NF-1020", "s_aurora", 60, [{ productId: short.id, quantity: 10, unitCostCents: 4500 }], [{ dueIn: -30, amountCents: 45000, paidDaysAgo: 30 }]);
  // lote antigo de alto valor com parcela vencida em aberto
  buy("NF-0930", "s_util", 150, [{ productId: mochila.id, quantity: 30, unitCostCents: 11000 }], [
    { dueIn: -120, amountCents: 165000, paidDaysAgo: 120 },
    { dueIn: -5, amountCents: 165000 },
  ]);
  // saldo legado sem custo nem data (dados faltantes)
  L.addLot(s, { productId: bone.id, warehouseId: "w_loja", quantity: 15, unitCostCents: null, receivedAt: null, sourceType: "LEGACY", reason: "Saldo legado importado sem custo/data", movementType: "LEGACY", atIso: iso(addDays(T, -200)) });

  // ---------------- clientes
  const cust = (name: string, email: string | null, marketing: boolean, extra: Partial<Parameters<typeof L.upsertCustomer>[1]> = {}) =>
    L.upsertCustomer(s, { name, email, phone: "(11) 90000-0000", preferredChannel: "WHATSAPP", marketingAllowed: marketing, manualTags: [], ...extra });
  const mariana = cust("Mariana F.", "mariana@example.com", true, { createdAt: addDays(T, -60) });
  const rafael = cust("Rafael S.", "rafael@example.com", false, { createdAt: addDays(T, -45), preferredChannel: "EMAIL" });
  const carlos = cust("Carlos L.", "carlos@example.com", true, { createdAt: addDays(T, -200), preferredChannel: "TELEFONE" });
  const atacado = cust("Atacado Movimento Ltda", "compras@atacadomovimento.example", true, { type: "PJ", companyName: "Atacado Movimento Ltda", createdAt: addDays(T, -180), preferredChannel: "EMAIL", manualTags: ["VIP"] });
  const juliana = cust("Juliana P.", "juliana@example.com", false, { createdAt: addDays(T, -5) });
  s.customers.forEach((c) => (c.createdAt = c.createdAt ?? T));

  // ---------------- histórico de vendas (via confirmação real: FIFO + movimentações)
  const sale = (daysAgo: number, customerId: string | null, channel: string, items: { productId: string; quantity: number }[], opts: { pay?: string; received?: boolean; tracking?: "TRACKED" | "UNKNOWN"; fulfill?: string; hour?: number } = {}) => {
    const at = iso(addDays(T, -daysAgo), opts.hour ?? 10 + (daysAgo % 8));
    const { order } = L.createOrder(s, { customerId, channel, warehouseId: "w_central", paymentMethod: opts.pay ?? "PIX", receiptTracking: opts.tracking ?? "TRACKED", items, discountPct: 0, createdAtIso: at });
    L.confirmOrder(s, order.id, at);
    if (opts.received !== false && opts.tracking !== "UNKNOWN") order.receipts.push({ id: L.uid("rec"), at: addDays(T, -daysAgo), amountCents: order.totalCents });
    if (opts.fulfill) {
      order.history.push({ at, from: "AGUARDANDO_PREPARACAO", to: opts.fulfill, by: "Olívia Ramos" });
      order.fulfillment = opts.fulfill;
    }
    return order;
  };
  // Corta-vento: 40 unidades em 30 dias, todas recebidas (exemplo aritmético)
  const channels = ["LOJA_FISICA", "LOJA_VIRTUAL", "WHATSAPP", "TELEFONE"];
  for (let i = 0; i < 40; i++) sale(i % 30, null, channels[i % 4], [{ productId: corta.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  // demais vendas
  sale(70, carlos.id, "LOJA_FISICA", [{ productId: run42.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  // a mochila vendia com ritmo e parou de repente: o estoque inteligente pede para conferir antes de chamar de empacada
  sale(146, null, "LOJA_FISICA", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(140, carlos.id, "LOJA_FISICA", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(135, null, "LOJA_FISICA", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(129, null, "LOJA_VIRTUAL", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(124, null, "LOJA_FISICA", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(120, null, "LOJA_VIRTUAL", [{ productId: mochila.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  sale(45, mariana.id, "LOJA_VIRTUAL", [{ productId: run42.id, quantity: 1 }, { productId: dry.id, quantity: 1 }], { fulfill: "CONCLUIDO", pay: "CARTAO_CREDITO" });
  sale(40, null, "LOJA_FISICA", [{ productId: run42.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  sale(28, mariana.id, "WHATSAPP", [{ productId: term.id, quantity: 1 }, { productId: serv.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  sale(25, rafael.id, "LOJA_VIRTUAL", [{ productId: run41.id, quantity: 2 }], { fulfill: "ENVIADO", pay: "CARTAO_CREDITO" });
  for (let i = 0; i < 11; i++) sale(2 + i * 2, null, channels[i % 4], [{ productId: dry.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  for (let i = 0; i < 10; i++) sale(3 + i * 3, null, channels[(i + 1) % 4], [{ productId: term.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  sale(33, null, "LOJA_FISICA", [{ productId: term.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  for (let i = 0; i < 5; i++) sale(5 + i * 5, null, "LOJA_VIRTUAL", [{ productId: short.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  // venda B2B a prazo, ainda não recebida (recuperação financeira não aumenta)
  const b2b = sale(12, atacado.id, "B2B", [{ productId: run42.id, quantity: 1 }, { productId: dry.id, quantity: 2 }], { pay: "PRAZO", received: false, fulfill: "ENVIADO" });
  b2b.receivables = [{ dueDate: addDays(T, 18), amountCents: b2b.totalCents }];
  // venda com recebimento desconhecido (histórico importado)
  sale(9, juliana.id, "TELEFONE", [{ productId: serv.id, quantity: 2 }], { tracking: "UNKNOWN", fulfill: "EM_PREPARACAO" });
  // pedido recente aguardando preparação
  sale(1, mariana.id, "LOJA_VIRTUAL", [{ productId: dry.id, quantity: 1 }], { pay: "PIX" });
  // pedido rascunho
  L.createOrder(s, { customerId: rafael.id, channel: "WHATSAPP", warehouseId: "w_central", paymentMethod: "PIX", receiptTracking: "TRACKED", items: [{ productId: run41.id, quantity: 1 }], discountPct: 0 });

  // emails de confirmação dos pedidos antigos ficam como "envio simulado" para histórico realista
  for (const e of s.emails) {
    const o = s.orders.find((x) => x.id === e.orderId);
    if (o && o.confirmedAt && o.confirmedAt < iso(addDays(T, -2))) {
      e.state = "ENVIADO_SIMULADO";
      e.approvedVersion = 1;
      e.approvedBy = "Gustavo Lima";
      e.sentAt = o.confirmedAt;
    }
  }

  // ---------------- orçamento e pipeline
  const q = L.createQuote(s, { customerId: atacado.id, items: [{ productId: trail.id, quantity: 6 }, { productId: mochila.id, quantity: 4 }], validDays: 10 });
  s.opportunities.unshift({ id: L.uid("opo"), customerId: carlos.id, title: "Reativação — linha corrida", stage: "NOVO", estimatedValueCents: 59980, relatedOrderId: null, createdAt: iso(addDays(T, -3)) });
  s.opportunities.unshift({ id: L.uid("opo"), customerId: juliana.id, title: "Kit academia (dúvida no chat)", stage: "PERDIDO", estimatedValueCents: 25000, relatedOrderId: null, createdAt: iso(addDays(T, -8)) });
  void q;

  // ---------------- conversas
  const conv = (customerId: string | null, channel: string, subject: string, daysAgo: number, status: MockState["conversations"][number]["status"], msgs: [MockState["conversations"][number]["messages"][number]["author"], string][], extra: Partial<MockState["conversations"][number]> = {}) => {
    const at = iso(addDays(T, -daysAgo), 11);
    s.conversations.push({
      id: L.uid("cnv"),
      customerId,
      channel,
      status,
      subject,
      assignedTo: status === "HUMAN" ? "Olívia Ramos" : null,
      handoffReason: null,
      resolutionMode: status === "RESOLVED" ? "AI_ONLY" : null,
      verified: !!customerId,
      messages: msgs.map(([author, content], i) => ({ id: L.uid("msg"), author, content, at: iso(addDays(T, -daysAgo), 11, i * 2), authorName: author === "AGENT" ? "Olívia Ramos" : undefined })),
      createdAt: at,
      updatedAt: at,
      ...extra,
    });
  };
  conv(mariana.id, "WHATSAPP", "Prazo de entrega", 6, "RESOLVED", [
    ["CUSTOMER", "Qual o prazo de entrega para São Paulo?"],
    ["AI", "O prazo estimado de entrega para pedidos enviados é de 3 a 5 dias úteis, contado após a confirmação."],
    ["CUSTOMER", "Obrigada!"],
  ]);
  conv(null, "CHAT_SITE", "Preço da garrafa", 4, "RESOLVED", [
    ["CUSTOMER", "Quanto custa a garrafa térmica?"],
    ["AI", "A Garrafa Térmica 750 ml custa R$ 69,90."],
  ]);
  conv(carlos.id, "TELEFONE", "Troca de tamanho", 3, "RESOLVED", [
    ["CUSTOMER", "Quero trocar o tênis por um número maior."],
    ["AI", "Entendi que você quer fazer uma troca. Vou encaminhar para um atendente."],
    ["SYSTEM", "Encaminhado para humano: Solicitação de troca/devolução exige análise humana."],
    ["AGENT", "Oi Carlos! Abrimos a solicitação de troca e retornamos em até 1 dia útil."],
  ], { resolutionMode: "HUMAN" });
  conv(juliana.id, "CHAT_SITE", "Horário da loja", 2, "RESOLVED", [
    ["CUSTOMER", "Que horas a loja abre no sábado?"],
    ["AI", "Nosso horário de atendimento: Seg. a sex., 9h às 18h; sáb., 9h às 13h."],
  ]);
  conv(rafael.id, "WHATSAPP", "Pedido de desconto", 1, "WAITING_HUMAN", [
    ["CUSTOMER", "Consigo 20% de desconto no Run Pro 41 se eu levar hoje?"],
    ["AI", "Não posso conceder ou prometer descontos fora das condições vigentes. Registrei seu pedido e um atendente vai analisar e responder."],
    ["SYSTEM", "Encaminhado para humano: Cliente solicitou desconto não previsto nas regras."],
  ], { handoffReason: "Cliente solicitou desconto não previsto nas regras." });
  conv(atacado.id, "EMAIL", "Cotação para reposição", 0, "HUMAN", [
    ["CUSTOMER", "Bom dia, precisamos de 6 pares do Trail X 40 e 4 mochilas. Podem mandar cotação?"],
    ["SYSTEM", "Atendimento assumido por Olívia Ramos."],
    ["AGENT", "Bom dia! Enviamos o orçamento com validade de 10 dias."],
  ]);
  const rafaelConv = s.conversations.find((c) => c.subject === "Pedido de desconto")!;
  L.requestApproval(s, { actionType: "DESCONTO_EXCECIONAL", summary: "Desconto de 20% solicitado por Rafael S. no atendimento", payload: { conversationId: rafaelConv.id, pct: 20 }, reason: "A IA não concede descontos; exige decisão humana.", requestedByType: "AI" });

  // ---------------- pós-venda
  const carlosOrder = s.orders.find((o) => o.customerId === carlos.id && o.items.some((i) => i.sku === "RUN-PRO-42"))!;
  const tk = L.createTicket(s, { customerId: carlos.id, orderId: carlosOrder.id, type: "TROCA", description: "Cliente quer trocar 1 par do Run Pro 42 por numeração maior (sem uso)." });
  L.setTicketStatus(s, tk.id, "EM_ANALISE");
  const tk2 = L.createTicket(s, { customerId: mariana.id, orderId: s.orders.find((o) => o.customerId === mariana.id && o.status === "CONFIRMED")!.id, type: "SUPORTE", description: "Dúvida sobre lavagem da camiseta Dry Fit." });
  L.setTicketStatus(s, tk2.id, "ENCERRADA", "Orientação enviada por e-mail.");
  L.createTask(s, { customerId: atacado.id, title: "Ligar para confirmar recebimento da cotação", dueAt: addDays(T, 1), assignedTo: "Olívia Ramos" });
  L.createTask(s, { customerId: carlos.id, title: "Oferecer nova linha de corrida (cliente inativo)", dueAt: addDays(T, -1), assignedTo: "Gustavo Lima" });
  const satOrders = s.orders.filter((o) => o.status === "CONFIRMED" && o.customerId && o.fulfillment === "CONCLUIDO");
  satOrders.slice(0, 2).forEach((o, i) => L.addSatisfaction(s, { orderId: o.id, score: [5, 4][i], comment: ["Chegou antes do prazo!", "Bom atendimento."][i], source: "MANUAL" }));

  // ---------------- MailX
  const re = L.createEmail(s, { customerId: carlos.id, orderId: null, type: "REATIVACAO" });
  void re;
  const fu = L.createEmail(s, { customerId: mariana.id, orderId: s.orders.find((o) => o.customerId === mariana.id && o.status === "CONFIRMED")!.id, type: "ACOMPANHAMENTO", createdByAi: true });
  L.submitEmail(s, fu.id);
  L.saveCampaign(s, {
    name: "Trail X — clientes de corrida",
    productId: trail.id,
    segment: { type: "INTERESSE_PRODUTO", productId: trail.id },
    subject: "{{cliente}}, conheça o Tênis Trail X",
    body: "Olá, {{cliente}}!\n\nPara quem gosta de correr, o Tênis Trail X chegou com amortecimento para trilhas. Condição especial por tempo limitado na loja.\n\nEquipe Loja Movimento\n\nPara não receber mais ofertas, responda SAIR.",
    discountNote: "10% de desconto (dentro da política do gestor)",
  });

  // ---------------- base de conhecimento
  const kb = (title: string, content: string, keywords: string) => s.knowledge.push({ id: L.uid("kb"), title, content, keywords, active: true, updatedAt: iso(addDays(T, -10)) });
  kb("Política de trocas", "Aceitamos trocas em até 30 dias após o recebimento, com o produto sem uso e com etiqueta, conforme política interna exemplificativa. A troca é analisada pela equipe.", "troca, devolução, prazo de troca");
  kb("Prazo de entrega", "Pedidos enviados têm prazo estimado de 3 a 5 dias úteis após a confirmação. Não há rastreamento em tempo real integrado nesta versão.", "entrega, frete, prazo");
  kb("Formas de pagamento", "Aceitamos Pix, cartão de crédito (até 3x sem juros, exemplo fictício), cartão de débito, dinheiro na loja física e boleto para clientes B2B aprovados.", "pagamento, pix, cartão, boleto, parcelamento");
  kb("Personalização", "O serviço de personalização (SERV-01) aplica nome ou número em camisetas e é concluído em até 2 dias úteis.", "personalização, estampa, nome, número");
  kb("Retirada na loja", "Pedidos online podem ser retirados na Loja Centro após confirmação de separação.", "retirada, retirar, loja, buscar");

  // ---------------- piloto: sem medições reais (somente exemplo demonstrativo identificado)
  s.pilot.push({ id: L.uid("plt"), taskName: "Responder disponibilidade de SKU", condition: "ANTES", durationSec: 180, errors: 0, source: "DEMONSTRATIVO", createdAt: iso(addDays(T, -3)) });
  s.pilot.push({ id: L.uid("plt"), taskName: "Responder disponibilidade de SKU", condition: "DEPOIS", durationSec: 40, errors: 0, source: "DEMONSTRATIVO", createdAt: iso(addDays(T, -2)) });

  s.notifications = s.notifications.slice(0, 6).map((n) => ({ ...n, read: false }));
  s.audit = s.audit.slice(0, 60);
  s.currentUserId = "u_gestor";
  s.signedOut = true;
  return s;
}
