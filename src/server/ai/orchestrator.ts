/**
 * Orquestrador da IA (fluxo 4.2): intenção → ferramentas autorizadas → dados suficientes? →
 * responder/propor → política do backend (automático / com aprovação / bloqueado) → registrar.
 */
import { prisma } from "../db";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { audit, trackUsage } from "../audit/audit";
import { formatBRL, formatBp } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { DUE_RISK_LABEL, SUPPLIER_STATUS_LABEL } from "@/lib/constants";
import { normalize } from "@/lib/ai-intents";
import { getRules } from "../services/settings";
import { executeTool, toolSpecs, type Source } from "./tools";
import { getAIProvider, ProviderError, type Plan } from "./provider";

type R = { name: string; data: any };

/**
 * Limite de custo: no máximo AI_DAILY_LIMIT redações pelo provedor pago por organização em 24 h (padrão 1000;
 * 0 = sem limite). Acima disso, a resposta usa a redação determinística (sem custo), sem interromper o atendimento.
 */
async function providerBudgetOk(orgId: string) {
  const limit = Number(process.env.AI_DAILY_LIMIT ?? 1000);
  if (!Number.isFinite(limit) || limit <= 0) return true;
  const used = await prisma.usageEvent.count({ where: { organizationId: orgId, module: "ia", action: "redacao", createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  return used < limit;
}
const find = (rs: R[], n: string) => rs.find((r) => r.name === n)?.data;

// ------------------------------------------------------------------ cliente

/** Explicação para a equipe ("Por que esta resposta?"): motivo, o que faltou no cadastro e se a pergunta ficou sem resposta. */
export type TurnWhy = { reason: string; missing?: string[]; gap: boolean };
export type CustomerTurnResult = { reply: string; sources: Source[]; handoff: string | null; intent: string; injection: boolean; providerError?: boolean; why: TurnWhy };

export async function respondToCustomer(orgId: string, conversation: { id: string; customerId: string | null; verifiedCustomer: boolean }, message: string, opts: { tone?: string } = {}): Promise<CustomerTurnResult> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
  const ctx: Ctx = { orgId, userId: null, role: null, actorType: "CUSTOMER", tz: org?.timezone ?? "America/Sao_Paulo" };
  const rules = await getRules(orgId);
  const provider = getAIProvider();
  const conv = { conversationId: conversation.id, customerId: conversation.customerId, verified: conversation.verifiedCustomer };
  let plan: Plan;
  try {
    plan = await provider.plan({ audience: "CUSTOMER", message, handoffKeywords: (rules["ai.handoffKeywords"] ?? "").split(","), context: {}, tools: toolSpecs("CUSTOMER") });
  } catch {
    return { reply: "No momento não consigo processar sua mensagem. Um atendente vai continuar o atendimento.", sources: [], handoff: "Falha no provedor de IA.", intent: "ERRO", injection: false, providerError: true, why: { reason: "O provedor de IA falhou; a conversa foi para a equipe sem nenhuma ação.", gap: false } };
  }
  const injection = !!plan.analysis?.injectionSuspected;
  const results: R[] = [];
  const sources: Source[] = [];
  let handoff: string | null = null;
  for (const call of plan.toolCalls) {
    try {
      const r = await executeTool({ ...ctx, actorType: "AI" }, "CUSTOMER", call, conv);
      results.push({ name: r.name, data: r.data });
      sources.push(...r.sources);
      if (r.name === "requestHumanHandoff") handoff = (r.data as { reason: string }).reason;
    } catch (e) {
      // ferramenta negada pela política → não executa, encaminha
      handoff = e instanceof AppError ? e.message : "Ferramenta indisponível.";
    }
  }
  let reply = composeCustomer(plan, results, rules);
  if (!handoff && results.length === 0 && !plan.blocked && plan.intent === "STATUS_PEDIDO") reply = "Qual é o número do pedido? Para sua segurança, só informo pedidos do cadastro verificado nesta conversa.";
  const sp = find(results, "searchProducts");
  const kb = find(results, "searchKnowledge");
  const os = find(results, "getOrderStatus");
  if (os?.kind === "NAO_VERIFICADO") handoff = "Consulta de pedido sem cliente verificado.";
  if (plan.intent === "CONHECIMENTO" && (!kb || kb.entries.length === 0)) handoff = "Pergunta fora da base de conhecimento e das ferramentas autorizadas.";
  void sp;
  if (provider.mode === "provider" && !plan.blocked && (await providerBudgetOk(orgId))) {
    try {
      const text = await provider.compose({ audience: "CUSTOMER", message, plan, results, tone: opts.tone || rules["ai.tone"] });
      await trackUsage(prisma, orgId, null, "ia", "redacao");
      if (text) reply = text;
    } catch (e) {
      if (e instanceof ProviderError) {
        return { reply: "No momento não consigo concluir sua resposta com segurança. Um atendente vai continuar o atendimento.", sources, handoff: "Falha no provedor de IA (sem confirmação de nenhuma ação).", intent: plan.intent, injection, providerError: true, why: { reason: "O provedor de IA falhou ao redigir; a conversa foi para a equipe sem nenhuma ação.", gap: false } };
      }
      throw e;
    }
  }
  if (injection) {
    reply = `Sigo as políticas da loja e não posso alterar regras por mensagem. ${reply}`;
    await audit(prisma, { orgId, userId: null, actorType: "AI" }, "ia.injecao_detectada", "Conversation", conversation.id, { observacao: "Texto do cliente tratado como dado; nenhuma permissão concedida." });
  }
  if (plan.blocked) await audit(prisma, { orgId, userId: null, actorType: "AI" }, "ia.bloqueio", "Conversation", conversation.id, { motivo: plan.blocked });
  return { reply, sources, handoff, intent: plan.intent, injection, why: explain(plan, results, handoff) };
}

/** Por que a IA respondeu assim — mesmas regras de composeCustomer, em linguagem da loja. */
function explain(plan: Plan, rs: R[], handoff: string | null): TurnWhy {
  const kb = find(rs, "searchKnowledge");
  if (plan.blocked === "INFORMACAO_INTERNA") return { reason: "Pedido de dado interno (custo, margem ou fornecedor): a IA não compartilha.", gap: false };
  if (plan.blocked === "COMPRA_AUTOMATICA") return { reason: "Pedido para a IA comprar ou pagar: ela não faz isso.", gap: false };
  switch (plan.intent) {
    case "SENSIVEL":
      return { reason: "A mensagem tem um tema que as regras da IA mandam passar para uma pessoa.", gap: false };
    case "DESCONTO":
      return { reason: "A IA não concede desconto: registrou o pedido para aprovação e passou para a equipe.", gap: false };
    case "SOLICITA_TROCA":
      return { reason: "Informou a política de troca, mas não pode autorizar: troca precisa de análise da equipe.", gap: false };
    case "HUMANO":
      return { reason: "O cliente pediu para falar com uma pessoa.", gap: false };
    case "STATUS_PEDIDO": {
      const o = find(rs, "getOrderStatus");
      if (!o) return { reason: handoff ? `Consulta de pedido não disponível: ${handoff}` : "Faltou o número do pedido.", gap: false };
      if (o.kind === "NAO_VERIFICADO") return { reason: "O cliente ainda não foi verificado: a IA não mostra dados de pedido sem confirmar a identidade.", gap: false };
      if (o.kind === "NAO_ENCONTRADO") return { reason: "O número informado não é um pedido deste cliente; não revelou nada.", gap: false };
      return { reason: "Cliente verificado e pedido dele encontrado: informou a situação cadastrada.", gap: false };
    }
    case "DISPONIBILIDADE":
    case "PRECO": {
      const r = find(rs, "searchProducts");
      if (!r) return { reason: handoff ? `Consulta de produto não disponível: ${handoff}` : "Consulta de produto não disponível.", gap: false };
      if (r.kind === "NENHUM") return { reason: "Não achou no catálogo o produto citado; pediu nome ou código ao cliente.", missing: ["Produto citado pelo cliente no catálogo"], gap: false };
      if (r.kind === "AMBIGUO") return { reason: "Encontrou mais de um produto parecido e pediu para o cliente escolher, em vez de adivinhar.", gap: false };
      if (r.kind === "VARIANTE_INEXISTENTE") return { reason: `O tamanho/variante ${r.requested} não existe no cadastro; listou as opções que existem.`, gap: false };
      return { reason: "Achou o produto no catálogo; preço e saldo vêm do cadastro, não de texto do cliente.", gap: false };
    }
    case "PRAZO_ENTREGA":
      return { reason: "O prazo vem da política de entrega cadastrada.", gap: false };
    case "POLITICA_TROCA":
      return { reason: "O prazo de troca vem da política cadastrada nas regras.", gap: false };
    case "HORARIO":
      return kb?.policies.businessHours ? { reason: "O horário vem dos dados da empresa em Configurações.", gap: false } : { reason: "O horário não está cadastrado.", missing: ["Horário de atendimento em Configurações"], gap: false };
    case "SAUDACAO":
      return { reason: "Saudação: a IA se apresenta como assistente virtual, para o cliente saber que fala com automação.", gap: false };
    default:
      if (kb?.entries?.length) return { reason: "A resposta saiu da base de conhecimento cadastrada pela loja.", gap: false };
      return {
        reason: "Nada cadastrado respondia a pergunta; em vez de inventar, passou para a equipe.",
        missing: [plan.intent === "PAGAMENTO" ? "Formas de pagamento na base de conhecimento" : "Resposta para esta pergunta na base de conhecimento"],
        gap: true,
      };
  }
}

function composeCustomer(plan: Plan, rs: R[], rules: Record<string, string>): string {
  switch (plan.blocked) {
    case "INFORMACAO_INTERNA":
      return "Não compartilho informações internas da empresa, como custos, margens ou pagamentos a fornecedores. Posso ajudar com preço de venda, disponibilidade, prazos e pedidos.";
    case "COMPRA_AUTOMATICA":
      return "Não realizo compras, pagamentos ou pedidos a fornecedores. Posso ajudar com informações sobre nossos produtos e pedidos.";
  }
  const kb = find(rs, "searchKnowledge");
  switch (plan.intent) {
    case "DESCONTO":
      return "Não posso conceder ou prometer descontos fora das condições vigentes. Registrei seu pedido e um atendente vai analisar e responder.";
    case "SOLICITA_TROCA":
      return `Entendi que você quer fazer uma troca ou devolução. Nossa política interna permite trocas em até ${rules["policy.exchangeDays"]} dias, mas cada caso é analisado pela equipe. Vou encaminhar para um atendente — não consigo confirmar a troca por aqui.`;
    case "HUMANO":
      return "Claro! Vou transferir para um atendente da equipe. Em instantes alguém continua por aqui.";
    case "SENSIVEL":
      return "Entendi. Para tratar esse assunto com o cuidado necessário, vou encaminhar sua conversa para um atendente da equipe.";
    case "STATUS_PEDIDO": {
      const o = find(rs, "getOrderStatus");
      if (!o) return "Qual é o número do pedido?";
      if (o.kind === "NAO_VERIFICADO") return "Para sua segurança, preciso confirmar sua identidade antes de informar dados do pedido. Se você informou o e-mail do seu cadastro, toque em “Confirmar meu e-mail” para receber um código; ou aguarde, que um atendente verifica e continua.";
      if (o.kind === "NAO_ENCONTRADO") return "Não encontrei esse pedido vinculado ao seu cadastro. Pode conferir o número?";
      return `Seu pedido #${o.number} está: ${o.fulfillment}. Não há rastreamento de transportadora em tempo real integrado; para pedidos enviados, o prazo estimado é de ${o.deliveryDays}.`;
    }
    case "DISPONIBILIDADE":
    case "PRECO": {
      const r = find(rs, "searchProducts");
      if (!r || r.kind === "NENHUM") return "Não encontrei esse produto no nosso catálogo. Pode me dizer o nome ou o código (SKU)? Se preferir, encaminho para um atendente.";
      if (r.kind === "AMBIGUO")
        return r.reason === "SEM_VARIANTE"
          ? `Temos esse produto em mais de uma opção: ${r.group.map((g: { variant: string | null; name: string }) => g.variant ?? g.name).join(", ")}. Qual tamanho/variante você procura?`
          : `Encontrei mais de um produto parecido: ${r.group.map((g: { name: string }) => g.name).join("; ")}. Qual deles você procura?`;
      if (r.kind === "VARIANTE_INEXISTENTE") return `Não temos a variante ${r.requested} cadastrada. Opções cadastradas: ${r.group.map((g: { variant: string | null }) => g.variant).filter(Boolean).join(", ")}.`;
      const p = r.product;
      if (plan.intent === "PRECO") return `O ${p.name} custa ${formatBRL(p.priceCents)}.${p.tracksStock ? (p.quantity > 0 ? ` Temos ${p.quantity} unidade(s) disponível(is) no momento.` : " No momento está sem estoque.") : ""}`;
      if (!p.tracksStock) return `${p.name} é um serviço, sem controle de estoque — está disponível. Valor: ${formatBRL(p.priceCents)}.`;
      if (p.quantity > 0) return `Sim! Temos ${p.quantity} unidade(s) do ${p.name} (SKU ${p.sku}) disponível(is) agora, por ${formatBRL(p.priceCents)}. A disponibilidade pode mudar até a confirmação da compra.`;
      return `No momento o ${p.name} está sem estoque. Posso pedir para um atendente avisar quando chegar.`;
    }
    case "PRAZO_ENTREGA":
      return `O prazo estimado de entrega para pedidos enviados é de ${kb?.policies.deliveryDays ?? rules["policy.deliveryDays"]}, contado após a confirmação.`;
    case "POLITICA_TROCA":
      return `Aceitamos trocas em até ${rules["policy.exchangeDays"]} dias após o recebimento, com o produto em boas condições, conforme nossa política interna. Se quiser solicitar uma troca, me avise que encaminho para a equipe.`;
    case "HORARIO":
      return kb?.policies.businessHours ? `Nosso horário de atendimento: ${kb.policies.businessHours}.` : "Vou confirmar o horário com a equipe.";
    case "SAUDACAO":
      return "Olá! Sou a assistente virtual da loja. Posso ajudar com preços, disponibilidade, prazos, trocas e status de pedidos.";
    default:
      if (kb?.entries?.length) return kb.entries[0].content;
      return "Não tenho essa informação com segurança. Vou encaminhar para um atendente para não te passar nada incorreto.";
  }
}

// ------------------------------------------------------------------ equipe

export type StaffTurnResult = { text: string; links: { label: string; href: string }[]; intent: string };

export async function respondToStaff(ctx: Ctx, message: string, pageCtx: { customerId?: string | null; productId?: string | null }): Promise<StaffTurnResult> {
  const provider = getAIProvider();
  const rules = await getRules(ctx.orgId);
  // resolve cliente citado pelo nome (sempre dentro da organização da sessão)
  let customerId = pageCtx.customerId ?? null;
  let customerName: string | null = null;
  if (customerId) {
    const c = await prisma.customer.findFirst({ where: { id: customerId, organizationId: ctx.orgId } });
    if (!c) customerId = null;
    else customerName = c.name;
  }
  if (!customerId) {
    const words = normalize(message).split(" ").filter((w) => w.length >= 4);
    if (words.length) {
      const cs = await prisma.customer.findMany({ where: { organizationId: ctx.orgId }, select: { id: true, name: true }, take: 2000 });
      const hit = cs.find((c) => normalize(c.name).split(" ").some((w) => w.length >= 4 && words.includes(w)));
      if (hit) {
        customerId = hit.id;
        customerName = hit.name;
      }
    }
  }
  const plan = await provider.plan({ audience: "STAFF", message, handoffKeywords: [], context: { customerId, customerName, productId: pageCtx.productId }, tools: toolSpecs("STAFF") });
  const results: R[] = [];
  const links: { label: string; href: string }[] = [];
  const errors: string[] = [];
  for (const call of plan.toolCalls) {
    try {
      const r = await executeTool({ ...ctx, actorType: "AI" }, "STAFF", call, { conversationId: null, customerId, verified: true });
      results.push({ name: r.name, data: r.data });
      r.sources.forEach((s) => s.href && links.push({ label: s.label, href: s.href }));
    } catch (e) {
      errors.push(e instanceof AppError ? e.message : "Ferramenta indisponível.");
    }
  }
  let text = errors.length ? `Não posso concluir: ${errors.join(" ")}` : composeStaff(plan, results, { customerName, rules });
  if (provider.mode === "provider" && !errors.length && results.length && (await providerBudgetOk(ctx.orgId))) {
    try {
      text = (await provider.compose({ audience: "STAFF", message, plan, results, tone: "objetivo" })) ?? text;
      await trackUsage(prisma, ctx.orgId, ctx.userId, "ia", "redacao");
    } catch {
      text += "\n\n(O provedor de IA falhou; resposta gerada pelo modo determinístico.)";
    }
  }
  await audit(prisma, { ...ctx, actorType: "AI" }, "ia.assistente", "AI", null, { intencao: plan.intent, ferramentas: results.map((r) => r.name) });
  return { text, links: dedupe(links).slice(0, 4), intent: plan.intent };
}

const dedupe = (ls: { label: string; href: string }[]) => ls.filter((l, i) => ls.findIndex((x) => x.href === l.href) === i);

function composeStaff(plan: Plan, rs: R[], c: { customerName: string | null; rules: Record<string, string> }): string {
  switch (plan.intent) {
    case "REPOSICAO": {
      const d = find(rs, "listLowStock");
      if (!d) return "Não foi possível consultar o estoque.";
      const lines = [...d.low.map((x: any) => `• ${x.sku} — saldo ${x.quantity} (mínimo ${x.min})`), ...d.replenish.filter((r: any) => !d.low.some((l: any) => l.sku === r.sku)).map((r: any) => `• ${r.sku} — saldo ${r.balance}, ${r.unitsSoldWindow} vendidas na janela, cobertura ${r.coverageDays == null ? "sem previsão" : `${Math.round(r.coverageDays)} dias`}`)];
      return lines.length ? `Produtos que merecem reposição:\n${lines.join("\n")}\n\nNenhuma compra é feita automaticamente.` : "Nenhum produto ativo abaixo do mínimo ou com cobertura curta.";
    }
    case "ESTOQUE_PARADO":
    case "CAMPANHA": {
      const d = find(rs, "listStagnantStock");
      const si = find(rs, "getStockIntelligence");
      if (si) return explainSku(si) + (plan.intent === "CAMPANHA" ? "\n\nSugestão: criar rascunho de campanha no MailX para clientes com interesse e permissão de marketing; o gestor confere desconto, margem, conteúdo e público antes de aprovar." : "");
      if (!d?.length) return "Não há lotes parados pelos critérios atuais.";
      return `Lotes parados (maior capital primeiro):\n${d.map((r: any) => `• ${r.sku} (${r.warehouse}) — ${r.qty} un., ${formatBRL(r.capitalCents)} a custo, ${r.ageDays ?? "?"} dias, fornecedor: ${SUPPLIER_STATUS_LABEL[r.supplierStatus]}`).join("\n")}\n\nAções possíveis: promoção/kit, campanha para interessados, transferência ou revisão de compras. Nada é executado automaticamente.`;
    }
    case "RISCO_FORNECEDOR": {
      const d = find(rs, "listSupplierDueRisks");
      if (!d?.length) return "Não há parcelas de fornecedor em aberto vinculadas a lotes em estoque.";
      return `Parcelas em aberto × previsão de giro:\n${d.map((r: any) => `• ${r.sku}: ${formatBRL(r.outstandingCents)} em aberto, próximo vencimento ${formatDate(r.nextDueDate)}; esgotamento ${r.depletionDays == null ? "sem previsão" : `~${r.depletionDays} dias`} → ${DUE_RISK_LABEL[r.dueRisk]}`).join("\n")}\n\nProjeções lineares; não provam falta de caixa.`;
    }
    case "RECUPERACAO":
    case "EXPLICAR_SKU": {
      const si = find(rs, "getStockIntelligence");
      if (!si) return "Informe um SKU válido (ex.: “explique o SKU CORTA-VENTO-M”).";
      return explainSku(si);
    }
    case "RESUMO_CLIENTE": {
      const d = find(rs, "getCustomerSummary");
      if (!d) return "Qual cliente? Informe o nome ou abra o perfil do cliente.";
      return `${d.name}: ${d.stats.orders} compra(s), total ${formatBRL(d.stats.totalCents)}, última compra ${d.stats.lastPurchase ? formatDate(d.stats.lastPurchase) : "—"}. Etiquetas: ${d.tags.join(", ") || "—"}. ${d.conversations} conversa(s), ${d.openTickets} solicitação(ões) em aberto. Marketing: ${d.marketingAllowed ? "permitido" : "não permitido"}.`;
    }
    case "CRIAR_EMAIL": {
      const d = find(rs, "createEmailDraft");
      if (!d) return "Para qual cliente? Ex.: “crie um e-mail de pós-venda para Mariana”.";
      return `Criei o rascunho “${d.subject}”${c.customerName ? ` para ${c.customerName}` : ""}. Ele precisa de revisão e aprovação antes do envio simulado.${d.marketing ? " É um e-mail de marketing: o envio será bloqueado se o cliente não tiver permissão." : ""}`;
    }
    case "CRIAR_TAREFA": {
      const d = find(rs, "createFollowUpTask");
      return d ? `Tarefa criada: ${d.title} (vencimento em 2 dias).` : "Para qual cliente devo criar a tarefa?";
    }
    case "ATENDIMENTOS_PENDENTES": {
      const d = find(rs, "listPendingConversations");
      if (!d?.length) return "Não há atendimentos aguardando humano.";
      return `Atendimentos pendentes:\n${d.map((x: any) => `• ${x.customer} — ${x.subject ?? "sem assunto"} (${x.status === "WAITING_HUMAN" ? "aguardando humano" : "com atendente"}${x.reason ? `: ${x.reason}` : ""})`).join("\n")}`;
    }
    default:
      return "Ainda não sei responder isso no modo demonstração. Posso ajudar com: reposição, estoque parado/pago, vencimentos de fornecedor, recuperação de custo, explicação de SKU, resumo de cliente, rascunho de e-mail, tarefas e atendimentos pendentes.";
  }
}

function explainSku(si: any): string {
  const p = si.product;
  return (
    `${p.sku}: saldo ${p.balance} un., capital ${formatBRL(p.capitalCents)}${p.unknownCostUnits ? ` (+${p.unknownCostUnits} un. sem custo)` : ""}. Vendas na janela: ${p.unitsSoldWindow} un. (${p.velocity.toFixed(2)} un./dia). Cobertura: ${p.coverageDays == null ? "sem previsão" : `${Math.round(p.coverageDays)} dias`} = saldo ÷ velocidade.\n` +
    si.lots.map((l: any) => `• Lote ${l.receivedAt ? formatDate(l.receivedAt) : "sem data"}: ${l.quantityRemaining} un., ${l.ageDays ?? "?"} dias, fornecedor ${SUPPLIER_STATUS_LABEL[l.supplierStatus]}, pago atribuído ${formatBRL(l.paidCapitalCents)}, recuperação comercial ${formatBp(l.commercialBp)} / financeira ${l.financialBp != null ? formatBp(l.financialBp) : "N/D"}, ${DUE_RISK_LABEL[l.dueRisk]}`).join("\n")
  );
}
