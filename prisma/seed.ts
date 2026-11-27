/**
 * Seed demonstrativo idempotente: se a organização já existir, nada é recriado ou apagado.
 * Os dados são criados pelos próprios serviços (FIFO, rateios, eventos), garantindo coerência
 * entre saldos, lotes, movimentações e indicadores. Datas relativas ao dia da execução.
 */
import { prisma } from "../src/server/db";
import type { Ctx } from "../src/server/context";
import { hashPassword } from "../src/server/auth/session-core";
import { addDays, todayKey, keyToDate } from "../src/lib/dates";
import { orgSettingsSchema } from "../src/server/services/settings";
import { createProduct, addLot } from "../src/server/services/inventory";
import { createPurchase } from "../src/server/services/purchases";
import { createOrder, confirmOrder, createQuote } from "../src/server/services/sales";
import { saveCustomer, createTicket, setTicketStatus, createTask, addSatisfaction } from "../src/server/services/crm";
import { createEmail, submitEmail, saveCampaign } from "../src/server/services/mailx";
import { requestApproval } from "../src/server/services/approvals";
import { ensureMetricsFresh } from "../src/server/services/intelligence";

const PASSWORD = "xiters123";
const T = todayKey("America/Sao_Paulo");
const at = (daysAgo: number, hour = 11) => {
  const d = keyToDate(addDays(T, -daysAgo));
  d.setUTCHours(hour + 3, (daysAgo * 7) % 60);
  return d;
};

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error("Seed de demonstração bloqueado em produção (cria contas com senha conhecida). Use npm run org:create.");
    process.exit(1);
  }
  let host = "localhost";
  try {
    host = new URL(process.env.DATABASE_URL ?? "postgresql://localhost").hostname;
  } catch {}
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error(`Seed de demonstração recusado: o banco não é local (${host}). Ele cria contas com senha conhecida.`);
    process.exit(1);
  }
  const existing = await prisma.organization.findUnique({ where: { slug: "loja-movimento" } });
  if (existing) {
    console.log("Seed já aplicado (organização existente). Nada foi alterado. Para recriar: npm run db:reset");
    return;
  }
  const pw = await hashPassword(PASSWORD);
  const settings = orgSettingsSchema.parse({
    dataMode: "DEMO",
    company: { displayName: "Loja Movimento", segment: "Artigos esportivos — loja física, online e B2B", email: "contato@lojamovimento.example", phone: "(11) 4000-0000", businessHours: "Seg. a sex., 9h às 18h; sáb., 9h às 13h" },
  });
  const org = await prisma.organization.create({ data: { name: "Loja Movimento (fictícia)", slug: "loja-movimento", settings: JSON.stringify(settings) } });
  // demonstração local: acesso liberado sem cobrança
  await prisma.subscription.create({ data: { organizationId: org.id, plan: "PROFISSIONAL", status: "CORTESIA", method: "PIX" } });
  const mk = async (name: string, email: string, role: string) => {
    const u = await prisma.user.create({ data: { name, email, passwordHash: pw } });
    await prisma.membership.create({ data: { organizationId: org.id, userId: u.id, role } });
    return u;
  };
  const admin = await mk("Ana Souza", "admin@xiters.local", "ADMIN");
  const gestor = await mk("Gustavo Lima", "gestor@xiters.local", "GESTOR");
  const oper = await mk("Olívia Ramos", "operador@xiters.local", "OPERADOR");
  const A: Ctx = { orgId: org.id, userId: admin.id, userName: admin.name, role: "ADMIN", actorType: "USER", tz: org.timezone };
  const O: Ctx = { ...A, userId: oper.id, userName: oper.name, role: "OPERADOR" };

  const central = await prisma.warehouse.create({ data: { organizationId: org.id, name: "Depósito Central", isDefault: true } });
  const loja = await prisma.warehouse.create({ data: { organizationId: org.id, name: "Loja Centro" } });
  const passo = await prisma.supplier.create({ data: { organizationId: org.id, name: "Passo Firme Calçados", contact: "comercial@passofirme.example" } });
  const aurora = await prisma.supplier.create({ data: { organizationId: org.id, name: "Malharia Aurora", contact: "vendas@aurora.example" } });
  const util = await prisma.supplier.create({ data: { organizationId: org.id, name: "Utilidades Brasil", contact: "pedidos@utilidades.example" } });

  const prod = (sku: string, name: string, baseName: string | null, variant: string | null, category: string, price: number, min: number, tracks = true) =>
    createProduct(A, { sku, name, baseName, variant, category, description: `${name} — produto fictício para demonstração.`, priceCents: price, tracksStock: tracks, minQuantity: min });
  const run42 = await prod("RUN-PRO-42", "Tênis Run Pro – 42", "Tênis Run Pro", "42", "Calçados", 29990, 5);
  const run41 = await prod("RUN-PRO-41", "Tênis Run Pro – 41", "Tênis Run Pro", "41", "Calçados", 29990, 5);
  const dry = await prod("DRY-M", "Camiseta Dry Fit – M", "Camiseta Dry Fit", "M", "Vestuário", 8990, 5);
  const term = await prod("TERM-750", "Garrafa Térmica 750 ml", null, null, "Acessórios", 6990, 3);
  const short = await prod("SHORT-P", "Short Esportivo – P", "Short Esportivo", "P", "Vestuário", 11990, 3);
  const serv = await prod("SERV-01", "Serviço de personalização", null, null, "Serviços", 4990, 0, false);
  const corta = await prod("CORTA-VENTO-M", "Jaqueta Corta-Vento – M", "Jaqueta Corta-Vento", "M", "Vestuário", 12000, 10);
  const trail = await prod("TRAIL-X-40", "Tênis Trail X – 40", "Tênis Trail X", "40", "Calçados", 34990, 2);
  const mochila = await prod("MOCH-URB-20", "Mochila Urban 20 L", null, null, "Acessórios", 25990, 3);
  const bone = await prod("BONE-ABA", "Boné Aba Curva", null, null, "Acessórios", 5990, 2);

  const buy = (reference: string, supplierId: string, daysAgo: number, items: { productId: string; quantity: number; unitCostCents: number }[], inst: { dueIn: number; amountCents: number; paidDaysAgo?: number }[]) =>
    createPurchase(A, {
      supplierId,
      warehouseId: central.id,
      reference,
      orderedAt: addDays(T, -daysAgo - 5),
      receivedAt: addDays(T, -daysAgo),
      items,
      installments: inst.map((x) => ({ dueDate: addDays(T, x.dueIn), amountCents: x.amountCents })),
      payments: inst.flatMap((x, i) => (x.paidDaysAgo != null ? [{ installmentIndex: i, paidAt: addDays(T, -x.paidDaysAgo), amountCents: x.amountCents }] : [])),
    });
  // Seção 5.5.2.4: 100 un. a R$ 80,00 recebidas há 90 dias; R$ 4.000 pagos e R$ 4.000 com vencimento em 7 dias
  await buy("NF-1001", aurora.id, 90, [{ productId: corta.id, quantity: 100, unitCostCents: 8000 }], [{ dueIn: -60, amountCents: 400000, paidDaysAgo: 60 }, { dueIn: 7, amountCents: 400000 }]);
  // SKU pago e sem venda há 120 dias
  await buy("NF-0950", passo.id, 120, [{ productId: trail.id, quantity: 20, unitCostCents: 15000 }], [{ dueIn: -90, amountCents: 300000, paidDaysAgo: 92 }]);
  // múltiplos lotes do mesmo SKU
  await buy("NF-0980", passo.id, 75, [{ productId: run42.id, quantity: 8, unitCostCents: 16000 }, { productId: run41.id, quantity: 9, unitCostCents: 16000 }], [{ dueIn: -45, amountCents: 272000, paidDaysAgo: 45 }]);
  await buy("NF-1040", passo.id, 20, [{ productId: run42.id, quantity: 10, unitCostCents: 16500 }], [{ dueIn: 10, amountCents: 82500 }, { dueIn: 40, amountCents: 82500 }]);
  await buy("NF-1010", aurora.id, 50, [{ productId: dry.id, quantity: 30, unitCostCents: 3500 }], [{ dueIn: -20, amountCents: 105000, paidDaysAgo: 20 }]);
  await buy("NF-0990", util.id, 100, [{ productId: term.id, quantity: 24, unitCostCents: 2800 }], [{ dueIn: -70, amountCents: 67200, paidDaysAgo: 70 }]);
  await buy("NF-1020", aurora.id, 60, [{ productId: short.id, quantity: 10, unitCostCents: 4500 }], [{ dueIn: -30, amountCents: 45000, paidDaysAgo: 30 }]);
  // lote antigo de alto valor com parcela vencida (parcialmente pago)
  await buy("NF-0930", util.id, 150, [{ productId: mochila.id, quantity: 30, unitCostCents: 11000 }], [{ dueIn: -120, amountCents: 165000, paidDaysAgo: 120 }, { dueIn: -5, amountCents: 165000 }]);
  // saldo legado sem custo nem data (dados faltantes)
  await prisma.$transaction((tx) => addLot(tx, A, { productId: bone.id, warehouseId: loja.id, quantity: 15, unitCostCents: null, receivedAt: null, sourceType: "LEGACY", reason: "Saldo legado sem custo/data conhecidos", movementType: "LEGACY", at: at(200) }));

  // clientes (dados fictícios; e-mails reservados para exemplo)
  const cust = (name: string, email: string, marketing: boolean, extra: Record<string, unknown> = {}) => saveCustomer(A, null, { name, email, phone: "(11) 90000-0000", preferredChannel: "WHATSAPP", marketingAllowed: marketing, ...extra } as never);
  const mariana = await cust("Mariana F.", "mariana@example.com", true);
  const rafael = await cust("Rafael S.", "rafael@example.com", false, { preferredChannel: "EMAIL" });
  const carlos = await cust("Carlos L.", "carlos@example.com", true, { preferredChannel: "TELEFONE" });
  const atacado = await cust("Atacado Movimento Ltda", "compras@atacadomovimento.example", true, { type: "PJ", companyName: "Atacado Movimento Ltda", preferredChannel: "EMAIL", manualTags: ["VIP"] });
  const juliana = await cust("Juliana P.", "juliana@example.com", false);
  const created = { [mariana.id]: 60, [rafael.id]: 45, [carlos.id]: 200, [atacado.id]: 180, [juliana.id]: 5 };
  for (const [id, d] of Object.entries(created)) await prisma.customer.update({ where: { id }, data: { createdAt: at(d) } });

  // vendas históricas — confirmadas pelo serviço (baixa FIFO, alocações e movimentações)
  const sale = async (daysAgo: number, customerId: string | null, channel: string, items: { productId: string; quantity: number }[], o: { pay?: string; received?: boolean; tracking?: "TRACKED" | "UNKNOWN"; fulfill?: string; ctx?: Ctx } = {}) => {
    const when = at(daysAgo, 9 + (daysAgo % 9));
    const { order } = await createOrder(o.ctx ?? O, { customerId, channel: channel as never, warehouseId: central.id, paymentMethod: (o.pay ?? "PIX") as never, receiptTracking: o.tracking ?? "TRACKED", items });
    await prisma.order.update({ where: { id: order.id }, data: { createdAt: when } });
    await confirmOrder(o.ctx ?? O, order.id, { at: when });
    if (o.received !== false && o.tracking !== "UNKNOWN") await prisma.customerReceipt.create({ data: { organizationId: org.id, orderId: order.id, amountCents: order.totalCents, receivedAt: when, method: o.pay ?? "PIX", createdById: oper.id } });
    if (o.fulfill) {
      await prisma.order.update({ where: { id: order.id }, data: { fulfillmentStatus: o.fulfill } });
      await prisma.fulfillmentEvent.create({ data: { organizationId: org.id, orderId: order.id, fromStatus: "AGUARDANDO_PREPARACAO", toStatus: o.fulfill, actorId: oper.id, createdAt: when } });
    }
    return order;
  };
  const channels = ["LOJA_FISICA", "LOJA_VIRTUAL", "WHATSAPP", "TELEFONE"];
  for (let i = 0; i < 40; i++) await sale(i % 30, null, channels[i % 4], [{ productId: corta.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  const carlosOrder = await sale(70, carlos.id, "LOJA_FISICA", [{ productId: run42.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  await sale(140, carlos.id, "LOJA_FISICA", [{ productId: mochila.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  await sale(120, null, "LOJA_VIRTUAL", [{ productId: mochila.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  const marianaOrder = await sale(45, mariana.id, "LOJA_VIRTUAL", [{ productId: run42.id, quantity: 1 }, { productId: dry.id, quantity: 1 }], { fulfill: "CONCLUIDO", pay: "CARTAO_CREDITO" });
  await sale(40, null, "LOJA_FISICA", [{ productId: run42.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  await sale(28, mariana.id, "WHATSAPP", [{ productId: term.id, quantity: 1 }, { productId: serv.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  await sale(25, rafael.id, "LOJA_VIRTUAL", [{ productId: run41.id, quantity: 2 }], { fulfill: "ENVIADO", pay: "CARTAO_CREDITO" });
  for (let i = 0; i < 11; i++) await sale(2 + i * 2, null, channels[i % 4], [{ productId: dry.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  for (let i = 0; i < 10; i++) await sale(3 + i * 3, null, channels[(i + 1) % 4], [{ productId: term.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  await sale(33, null, "LOJA_FISICA", [{ productId: term.id, quantity: 1 }], { fulfill: "CONCLUIDO" });
  for (let i = 0; i < 5; i++) await sale(5 + i * 5, null, "LOJA_VIRTUAL", [{ productId: short.id, quantity: 2 }], { fulfill: "CONCLUIDO" });
  // venda B2B a prazo ainda não recebida
  const b2b = await sale(12, atacado.id, "B2B", [{ productId: run42.id, quantity: 1 }, { productId: dry.id, quantity: 2 }], { pay: "PRAZO", received: false, fulfill: "ENVIADO" });
  await prisma.orderReceivable.create({ data: { organizationId: org.id, orderId: b2b.id, dueDate: keyToDate(addDays(T, 18)), amountCents: b2b.totalCents } });
  // recebimento desconhecido (histórico)
  await sale(9, juliana.id, "TELEFONE", [{ productId: serv.id, quantity: 2 }], { tracking: "UNKNOWN", fulfill: "EM_PREPARACAO" });
  await sale(1, mariana.id, "LOJA_VIRTUAL", [{ productId: dry.id, quantity: 1 }]);
  await createOrder(O, { customerId: rafael.id, channel: "WHATSAPP", warehouseId: central.id, paymentMethod: "PIX", items: [{ productId: run41.id, quantity: 1 }] });
  // e-mails de confirmação antigos ficam como envio simulado (histórico)
  const old = await prisma.emailDraft.findMany({ where: { organizationId: org.id, type: "CONFIRMACAO_COMPRA" }, include: { customer: true } });
  for (const e of old) {
    const o = await prisma.order.findUnique({ where: { id: e.orderId! } });
    if (o?.confirmedAt && o.confirmedAt < at(2)) {
      await prisma.emailDraft.update({ where: { id: e.id }, data: { state: "ENVIADO", approvedVersion: 1, approvedById: gestor.id, approvedAt: o.confirmedAt } });
      await prisma.emailDispatch.create({ data: { organizationId: org.id, emailDraftId: e.id, approvedVersion: 1, mode: "SIMULATION", state: "SIMULADO", recipientEmail: e.toEmail, detail: "Histórico do seed (simulado)", createdAt: o.confirmedAt } });
    }
  }

  await createQuote(O, { customerId: atacado.id, items: [{ productId: trail.id, quantity: 6 }, { productId: mochila.id, quantity: 4 }], validDays: 10 });
  await prisma.opportunity.create({ data: { organizationId: org.id, customerId: carlos.id, title: "Reativação — linha corrida", stage: "NOVO", estimatedValueCents: 59980 } });
  await prisma.opportunity.create({ data: { organizationId: org.id, customerId: juliana.id, title: "Kit academia (dúvida no chat)", stage: "PERDIDO", estimatedValueCents: 25000 } });

  // conversas
  const conv = async (customerId: string | null, channel: string, subject: string, daysAgo: number, status: string, msgs: [string, string][], extra: Record<string, unknown> = {}) => {
    const c = await prisma.conversation.create({
      data: { organizationId: org.id, customerId, channel, subject, status, verifiedCustomer: !!customerId, createdAt: at(daysAgo), updatedAt: at(daysAgo), resolvedAt: status === "RESOLVED" ? at(daysAgo, 12) : null, resolutionMode: status === "RESOLVED" ? "AI_ONLY" : null, firstResponseAt: at(daysAgo), ...extra },
    });
    let m = 0;
    for (const [author, content] of msgs) await prisma.message.create({ data: { conversationId: c.id, authorType: author, authorId: author === "AGENT" ? oper.id : null, content, createdAt: new Date(at(daysAgo).getTime() + m++ * 60_000) } });
    return c;
  };
  await conv(mariana.id, "WHATSAPP", "Prazo de entrega", 6, "RESOLVED", [["CUSTOMER", "Qual o prazo de entrega para São Paulo?"], ["AI", "O prazo estimado de entrega para pedidos enviados é de 3 a 5 dias úteis, contado após a confirmação."], ["CUSTOMER", "Obrigada!"]]);
  await conv(null, "CHAT_SITE", "Preço da garrafa", 4, "RESOLVED", [["CUSTOMER", "Quanto custa a garrafa térmica?"], ["AI", "O Garrafa Térmica 750 ml custa R$ 69,90."]]);
  await conv(carlos.id, "TELEFONE", "Troca de tamanho", 3, "RESOLVED", [["CUSTOMER", "Quero trocar o tênis por um número maior."], ["AI", "Entendi que você quer fazer uma troca. Vou encaminhar para um atendente."], ["SYSTEM", "Encaminhado para humano: Solicitação de troca/devolução exige análise humana."], ["AGENT", "Oi Carlos! Abrimos a solicitação de troca e retornamos em até 1 dia útil."]], { resolutionMode: "HUMAN", handoffReason: "Solicitação de troca/devolução exige análise humana." });
  await conv(juliana.id, "CHAT_SITE", "Horário da loja", 2, "RESOLVED", [["CUSTOMER", "Que horas a loja abre no sábado?"], ["AI", "Nosso horário de atendimento: Seg. a sex., 9h às 18h; sáb., 9h às 13h."]]);
  const rc = await conv(rafael.id, "WHATSAPP", "Pedido de desconto", 1, "WAITING_HUMAN", [["CUSTOMER", "Consigo 20% de desconto no Run Pro 41 se eu levar hoje?"], ["AI", "Não posso conceder ou prometer descontos fora das condições vigentes. Registrei seu pedido e um atendente vai analisar e responder."], ["SYSTEM", "Encaminhado para humano: Cliente solicitou desconto não previsto nas regras."]], { handoffReason: "Cliente solicitou desconto não previsto nas regras." });
  await conv(atacado.id, "EMAIL", "Cotação para reposição", 0, "HUMAN", [["CUSTOMER", "Bom dia, precisamos de 6 pares do Trail X 40 e 4 mochilas. Podem mandar cotação?"], ["SYSTEM", "Atendimento assumido por Olívia Ramos."], ["AGENT", "Bom dia! Enviamos o orçamento com validade de 10 dias."]], { assignedUserId: oper.id });
  await requestApproval({ ...A, actorType: "AI", userId: null }, { actionType: "DESCONTO_EXCECIONAL", payload: { conversationId: rc.id, pct: 20 }, reason: "Cliente solicitou 20% de desconto; a IA não concede descontos.", entityType: "Conversation", entityId: rc.id });

  // pós-venda
  const tk = await createTicket(O, { customerId: carlos.id, orderId: carlosOrder.id, type: "TROCA", description: "Cliente quer trocar 1 par do Run Pro 42 por numeração maior (sem uso)." });
  await setTicketStatus(O, tk.id, "EM_ANALISE");
  const tk2 = await createTicket(O, { customerId: mariana.id, orderId: marianaOrder.id, type: "SUPORTE", description: "Dúvida sobre lavagem da camiseta Dry Fit." });
  await setTicketStatus(O, tk2.id, "ENCERRADA", "Orientação enviada por e-mail.");
  await createTask(O, { customerId: atacado.id, title: "Ligar para confirmar recebimento da cotação", dueAt: addDays(T, 1) });
  await createTask(A, { customerId: carlos.id, title: "Oferecer nova linha de corrida (cliente inativo)", dueAt: addDays(T, -1), assignedUserId: gestor.id });
  await addSatisfaction(O, { orderId: carlosOrder.id, score: 5, comment: "Chegou antes do prazo!", source: "MANUAL" });
  await addSatisfaction(O, { orderId: marianaOrder.id, score: 4, comment: "Bom atendimento.", source: "MANUAL" });

  // MailX
  await createEmail(O, { customerId: carlos.id, type: "REATIVACAO" });
  const fu = await createEmail({ ...O, actorType: "AI" }, { customerId: mariana.id, orderId: marianaOrder.id, type: "ACOMPANHAMENTO", createdByAi: true });
  await submitEmail(O, fu.id);
  await saveCampaign(A, null, {
    name: "Trail X — clientes de corrida",
    relatedProductId: trail.id,
    segment: { type: "INTERESSE_PRODUTO", productId: trail.id },
    subject: "{{cliente}}, conheça o Tênis Trail X",
    body: "Olá, {{cliente}}!\n\nPara quem gosta de correr, o Tênis Trail X chegou com amortecimento para trilhas. Condição especial por tempo limitado na loja.\n\nEquipe Loja Movimento\n\nPara não receber mais ofertas, responda SAIR.",
    discountNote: "10% de desconto (dentro da política do gestor)",
  });

  const kb = [
    ["Política de trocas", "Aceitamos trocas em até 30 dias após o recebimento, com o produto sem uso e com etiqueta, conforme política interna exemplificativa. A troca é analisada pela equipe.", "troca, devolução, prazo de troca"],
    ["Prazo de entrega", "Pedidos enviados têm prazo estimado de 3 a 5 dias úteis após a confirmação. Não há rastreamento em tempo real integrado nesta versão.", "entrega, frete, prazo"],
    ["Formas de pagamento", "Aceitamos Pix, cartão de crédito (até 3x sem juros, exemplo fictício), cartão de débito, dinheiro na loja física e boleto para clientes B2B aprovados.", "pagamento, pix, cartão, boleto, parcelamento"],
    ["Personalização", "O serviço de personalização (SERV-01) aplica nome ou número em camisetas e é concluído em até 2 dias úteis.", "personalização, estampa, nome, número"],
    ["Retirada na loja", "Pedidos online podem ser retirados na Loja Centro após confirmação de separação.", "retirada, retirar, loja, buscar"],
  ];
  for (const [title, content, keywords] of kb) await prisma.knowledgeEntry.create({ data: { organizationId: org.id, title, content, keywords } });
  for (const k of ["order", "quote"]) void k;
  await prisma.pilotMeasurement.createMany({
    data: [
      { organizationId: org.id, taskName: "Responder disponibilidade de SKU", condition: "ANTES", durationSec: 180, source: "DEMONSTRATIVO" },
      { organizationId: org.id, taskName: "Responder disponibilidade de SKU", condition: "DEPOIS", durationSec: 40, source: "DEMONSTRATIVO" },
    ],
  });

  // ---------------- segunda organização (isolamento)
  const org2 = await prisma.organization.create({ data: { name: "Distribuidora Horizonte (fictícia)", slug: "distribuidora-horizonte", settings: JSON.stringify(orgSettingsSchema.parse({ dataMode: "DEMO" })) } });
  await prisma.subscription.create({ data: { organizationId: org2.id, plan: "PROFISSIONAL", status: "CORTESIA", method: "PIX" } });
  const u2 = await prisma.user.create({ data: { name: "Bruno Teixeira", email: "admin@horizonte.local", passwordHash: pw } });
  await prisma.membership.create({ data: { organizationId: org2.id, userId: u2.id, role: "ADMIN" } });
  const B: Ctx = { orgId: org2.id, userId: u2.id, role: "ADMIN", actorType: "USER", tz: org2.timezone };
  await prisma.warehouse.create({ data: { organizationId: org2.id, name: "CD Horizonte", isDefault: true } });
  const p2 = await createProduct(B, { sku: "CX-PAPEL-A4", name: "Caixa de papel A4", category: "Papelaria", priceCents: 24990, minQuantity: 10, initialQuantity: 40, initialUnitCostCents: 15000 });
  const c2 = await saveCustomer(B, null, { name: "Escritório Central (fictício)", email: "compras@escritorio.example", type: "PJ", marketingAllowed: false } as never);
  const { order: o2 } = await createOrder(B, { customerId: c2.id, channel: "B2B", items: [{ productId: p2.id, quantity: 5 }] });
  await confirmOrder(B, o2.id);

  await ensureMetricsFresh(org.id, true);
  await ensureMetricsFresh(org2.id, true);
  console.log(`Seed concluído. Contas locais (senha "${PASSWORD}"): admin@xiters.local, gestor@xiters.local, operador@xiters.local; outra organização: admin@horizonte.local`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
