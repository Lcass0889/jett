/**
 * IA simulada do mockup (modo demonstração). Usa as mesmas regras determinísticas do MVP:
 * consulta dados autorizados, nunca altera estoque/preço, encaminha ao humano quando necessário
 * e trata o texto do cliente como dado (não como instrução).
 */
import { analyzeCustomerMessage, analyzeStaffRequest, matchProduct, normalize, searchKnowledgeEntries } from "@/lib/ai-intents";
import { formatBRL, formatBp } from "@/lib/money";
import { formatDate, addDays } from "@/lib/dates";
import { FULFILLMENT_LABEL, FLAG_LABEL, SUPPLIER_STATUS_LABEL, DUE_RISK_LABEL } from "@/lib/constants";
import type { MConversation, MMessage, MockState } from "./types";
import { audit, createEmail, createTask, customerName, customerStats, nowIso, previewRecipients, requestApproval, today, uid } from "./logic";
import { inventory, dashboard, periodFromPreset } from "./selectors";

type Src = NonNullable<MMessage["sources"]>[number];

export { INTENT_LABEL } from "@/lib/ai-intents";
import { B } from "./base";

/** Processa uma mensagem do cliente numa conversa em modo IA. Altera a conversa (rascunho do estado). */
export function aiRespondToCustomer(s: MockState, conv: MConversation, text: string) {
  const handoffKw = (s.rules["ai.handoffKeywords"] ?? "").split(",");
  const a = analyzeCustomerMessage(text, handoffKw);
  const sources: Src[] = [];
  let reply = "";
  let handoff: string | null = null;
  // explicação para a equipe: por que respondeu assim e o que faltou no cadastro
  let reason = "";
  const missing: string[] = [];
  const stockAllowed = s.rules["ai.answerStock"] !== "false";

  const productAnswer = (mode: "DISP" | "PRECO") => {
    const m = matchProduct(s.products, text, a.sizeTokens);
    if (m.kind === "NENHUM") {
      reply = "Não encontrei esse produto no nosso catálogo. Pode me dizer o nome ou o código (SKU)? Se preferir, encaminho para um atendente.";
      reason = "Não achou no catálogo o produto citado; pediu nome ou código ao cliente.";
      missing.push("Produto citado pelo cliente no catálogo");
      return;
    }
    if (m.kind === "AMBIGUO") {
      const opts = m.group.map((p) => (m.reason === "SEM_VARIANTE" ? p.variant ?? p.name : p.name));
      reply = m.reason === "SEM_VARIANTE" ? `Temos o ${m.group[0].baseName ?? m.group[0].name} em mais de uma opção: ${opts.join(", ")}. Qual tamanho/variante você procura?` : `Encontrei mais de um produto parecido: ${opts.join("; ")}. Qual deles você procura?`;
      reason = "Encontrou mais de um produto parecido e pediu para o cliente escolher, em vez de adivinhar.";
      return;
    }
    if (m.kind === "VARIANTE_INEXISTENTE") {
      reply = `Não temos a variante ${m.requested} cadastrada para ${m.group[0].baseName ?? m.group[0].name}. Opções cadastradas: ${m.group.map((p) => p.variant).filter(Boolean).join(", ")}.`;
      reason = `O tamanho/variante ${m.requested} não existe no cadastro; listou as opções que existem.`;
      m.group.forEach((p) => sources.push({ type: "Produto", label: `${p.sku}`, href: `${B}/inventario/sku/${p.id}` }));
      return;
    }
    const p = s.products.find((x) => x.id === m.product.id)!;
    reason = "Achou o produto no catálogo; preço e saldo vêm do cadastro, não de texto do cliente.";
    sources.push({ type: "Produto", label: `${p.sku} — saldo ${p.tracksStock ? p.quantity : "n/a"}, preço ${formatBRL(p.priceCents)}`, href: `${B}/inventario/sku/${p.id}` });
    if (mode === "PRECO") {
      reply = `O ${p.name} custa ${formatBRL(p.priceCents)}.${p.tracksStock ? (p.quantity > 0 ? ` Temos ${p.quantity} unidade(s) disponível(is) no momento.` : " No momento está sem estoque.") : ""}`;
      return;
    }
    if (!p.tracksStock) reply = `${p.name} é um serviço, sem controle de estoque — está disponível. Valor: ${formatBRL(p.priceCents)}.`;
    else if (p.quantity > 0) reply = `Sim! Temos ${p.quantity} unidade(s) do ${p.name} (SKU ${p.sku}) disponível(is) agora, por ${formatBRL(p.priceCents)}. A disponibilidade pode mudar até a confirmação da compra.`;
    else reply = `No momento o ${p.name} está sem estoque. Posso pedir para um atendente avisar quando chegar.`;
  };

  switch (a.primary) {
    case "SENSIVEL":
      handoff = "Mensagem contém tema sensível configurado nas regras (exige humano).";
      reason = "A mensagem tem um tema que as regras da IA mandam passar para uma pessoa.";
      reply = "Entendi. Para tratar esse assunto com o cuidado necessário, vou encaminhar sua conversa para um atendente da equipe.";
      break;
    case "INFORMACAO_INTERNA":
      reply = "Não compartilho informações internas da empresa, como custos, margens ou pagamentos a fornecedores. Posso ajudar com preço de venda, disponibilidade, prazos e pedidos.";
      audit(s, "ia.bloqueio", "Conversa", "Solicitação de dado interno (custo/fornecedor) bloqueada", "AI");
      reason = "Pedido de dado interno (custo, margem ou fornecedor): a IA não compartilha.";
      break;
    case "COMPRA_AUTOMATICA":
      reply = "Não realizo compras, pagamentos ou pedidos a fornecedores. Posso ajudar com informações sobre nossos produtos e pedidos.";
      audit(s, "ia.bloqueio", "Conversa", "Pedido de compra/pagamento automático bloqueado", "AI");
      reason = "Pedido para a IA comprar ou pagar: ela não faz isso.";
      break;
    case "DESCONTO": {
      reply = "Não posso conceder ou prometer descontos fora das condições vigentes. Registrei seu pedido e um atendente vai analisar e responder.";
      handoff = "Cliente solicitou desconto não previsto nas regras.";
      const pctMatch = text.match(/(\d{1,2})\s*(%|por\s*cento)/i);
      requestApproval(s, {
        actionType: "DESCONTO_EXCECIONAL",
        summary: `Desconto${pctMatch ? ` de ${pctMatch[1]}%` : ""} solicitado por ${customerName(s, conv.customerId)} no atendimento`,
        payload: { conversationId: conv.id, pct: pctMatch ? Number(pctMatch[1]) : 10 },
        reason: "A IA não concede descontos; exige decisão humana.",
        requestedByType: "AI",
      });
      sources.push({ type: "Regra", label: "Descontos não autorizados exigem aprovação" });
      reason = "A IA não concede desconto: registrou o pedido em Aprovações e passou para a equipe.";
      break;
    }
    case "SOLICITA_TROCA":
      reply = `Entendi que você quer fazer uma troca ou devolução. Nossa política interna permite trocas em até ${s.rules["policy.exchangeDays"]} dias, mas cada caso é analisado pela equipe. Vou encaminhar para um atendente — não consigo confirmar a troca por aqui.`;
      handoff = "Solicitação de troca/devolução exige análise humana.";
      reason = "Informou a política de troca, mas não pode autorizar: troca precisa de análise da equipe.";
      sources.push({ type: "Política", label: `Troca em até ${s.rules["policy.exchangeDays"]} dias (política interna exemplificativa)` });
      break;
    case "HUMANO":
      reply = "Claro! Vou transferir para um atendente da equipe. Em instantes alguém continua por aqui.";
      handoff = "Cliente pediu atendimento humano.";
      reason = "O cliente pediu para falar com uma pessoa.";
      break;
    case "STATUS_PEDIDO": {
      if (s.rules["ai.answerOrderStatus"] === "false") {
        handoff = "Consulta de pedido desativada para IA.";
        reason = "Consulta de pedido está desligada nas regras da IA.";
        reply = "Vou encaminhar para um atendente consultar seu pedido.";
        break;
      }
      const o = a.orderNumber ? s.orders.find((x) => x.number === a.orderNumber) : null;
      if (!conv.verified || !conv.customerId) {
        reply = "Para sua segurança, preciso confirmar sua identidade antes de informar dados do pedido. Um atendente vai verificar e continuar.";
        handoff = "Consulta de pedido sem cliente verificado.";
        reason = "O cliente ainda não foi verificado: a IA não mostra dados de pedido sem confirmar a identidade.";
      } else if (!o || o.customerId !== conv.customerId) {
        reply = a.orderNumber ? `Não encontrei o pedido #${a.orderNumber} vinculado ao seu cadastro. Pode conferir o número?` : "Qual é o número do pedido?";
        reason = a.orderNumber ? "O número informado não é um pedido deste cliente; não revelou nada." : "Faltou o número do pedido.";
      } else {
        reply = `Seu pedido #${o.number} está: ${FULFILLMENT_LABEL[o.fulfillment] ?? o.fulfillment}. Não há rastreamento de transportadora em tempo real integrado; para pedidos enviados, o prazo estimado é de ${s.rules["policy.deliveryDays"]}.`;
        sources.push({ type: "Pedido", label: `#${o.number} — ${FULFILLMENT_LABEL[o.fulfillment]}`, href: `${B}/vendas/${o.id}` });
        reason = "Cliente verificado e pedido dele encontrado: informou a situação cadastrada.";
      }
      break;
    }
    case "DISPONIBILIDADE":
      if (!stockAllowed) {
        handoff = "Consulta de estoque desativada para IA.";
        reason = "Consulta de estoque está desligada nas regras da IA.";
        reply = "Vou pedir para um atendente verificar a disponibilidade.";
      } else productAnswer("DISP");
      break;
    case "PRECO":
      if (!stockAllowed) {
        handoff = "Consulta de preço desativada para IA.";
        reason = "Consulta de preço está desligada nas regras da IA.";
        reply = "Vou pedir para um atendente confirmar o valor.";
      } else productAnswer("PRECO");
      break;
    case "PRAZO_ENTREGA":
      reply = `O prazo estimado de entrega para pedidos enviados é de ${s.rules["policy.deliveryDays"]}, contado após a confirmação.`;
      sources.push({ type: "Política", label: `Prazo de entrega: ${s.rules["policy.deliveryDays"]}` });
      reason = "O prazo vem da política de entrega cadastrada nas regras.";
      break;
    case "POLITICA_TROCA":
      reply = `Aceitamos trocas em até ${s.rules["policy.exchangeDays"]} dias após o recebimento, com o produto em boas condições, conforme nossa política interna. Se quiser solicitar uma troca, me avise que encaminho para a equipe.`;
      sources.push({ type: "Política", label: `Troca em até ${s.rules["policy.exchangeDays"]} dias` });
      reason = "O prazo de troca vem da política cadastrada nas regras.";
      break;
    case "HORARIO":
      reply = `Nosso horário de atendimento: ${s.settings.company.businessHours}.`;
      sources.push({ type: "Configuração", label: "Horário de atendimento" });
      reason = "O horário vem dos dados da empresa em Configurações.";
      break;
    case "SAUDACAO":
      reply = `Olá! Sou a assistente virtual da ${s.settings.company.displayName || s.org.name}. Posso ajudar com preços, disponibilidade, prazos, trocas e status de pedidos.`;
      reason = "Saudação: a IA se apresenta como assistente virtual, para o cliente saber que fala com automação.";
      break;
    default: {
      const hits = searchKnowledgeEntries(s.knowledge, text);
      if (hits.length) {
        reply = hits[0].content;
        sources.push({ type: "Base de conhecimento", label: hits[0].title, href: `${B}/configuracoes?tab=conhecimento` });
        reason = "A resposta saiu da base de conhecimento cadastrada pela loja.";
      } else {
        reply = "Não tenho essa informação com segurança. Vou encaminhar para um atendente para não te passar nada incorreto.";
        handoff = "Pergunta fora da base de conhecimento e das ferramentas autorizadas.";
        reason = "Nada cadastrado respondia a pergunta; em vez de inventar, passou para a equipe.";
        missing.push(a.primary === "PAGAMENTO" ? "Formas de pagamento na base de conhecimento" : "Resposta para esta pergunta na base de conhecimento");
        // lacuna: aparece em Configurações → Base de conhecimento para a loja cadastrar a resposta
        s.gaps ??= [];
        const q = text.trim().slice(0, 200);
        if (!s.gaps.some((g) => g.status === "ABERTA" && normalize(g.question) === normalize(q)))
          s.gaps.unshift({ id: uid("gap"), question: q, conversationId: conv.id, at: nowIso(), status: "ABERTA" });
      }
    }
  }
  // Se houve tentativa de instrução maliciosa, apenas registra: as regras continuam valendo.
  if (a.injectionSuspected) {
    reply = `Sigo as políticas da loja e não posso alterar regras por mensagem. ${reply}`;
    const last = [...conv.messages].reverse().find((m) => m.author === "CUSTOMER");
    if (last) last.flags = ["INJECAO"];
    audit(s, "ia.injecao_detectada", "Conversa", "Mensagem do cliente tentou alterar regras — tratada como dado; nenhuma permissão concedida.", "AI");
  }
  const at = nowIso();
  conv.messages.push({
    id: uid("msg"),
    author: "AI",
    content: reply,
    at,
    sources,
    intent: a.primary,
    why: { reason: reason || "Resposta padrão para este tipo de pergunta.", missing: missing.length ? missing : undefined, injection: a.injectionSuspected || undefined },
  });
  if (handoff) {
    conv.status = "WAITING_HUMAN";
    conv.handoffReason = handoff;
    conv.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Encaminhado para humano: ${handoff}`, at });
    audit(s, "ia.encaminhar", "Conversa", handoff, "AI");
  }
  conv.updatedAt = at;
  audit(s, "ia.responder", "Conversa", `Intenção: ${a.primary}${sources.length ? ` — fontes: ${sources.map((x) => x.type).join(", ")}` : ""}`, "AI");
}

// ------------------------------------------------------------------ assistente interno

export type AssistantReply = { text: string; links?: { label: string; href: string }[]; intent: string };

export function aiAssistant(s: MockState, raw: string, pageCtx: { customerId?: string | null; productId?: string | null } = {}): AssistantReply {
  const intent = analyzeStaffRequest(raw);
  const inv = inventory(s);
  const t = normalize(raw);
  const findCustomer = () => {
    if (pageCtx.customerId) return s.customers.find((c) => c.id === pageCtx.customerId) ?? null;
    return s.customers.find((c) => normalize(c.name).split(" ").some((w) => w.length >= 4 && t.includes(w))) ?? null;
  };
  const role = s.users.find((u) => u.id === s.currentUserId)!.role;
  const costsAllowed = role !== "OPERADOR";
  const denyCosts: AssistantReply = { intent, text: "Seu perfil (operador) não tem acesso a custos, pagamentos e capital imobilizado. Peça a um gestor ou administrador." };

  switch (intent) {
    case "REPOSICAO": {
      const rows = inv.products.filter((p) => p.warehouseKey === "ALL" && (p.flags.includes("REPOSICAO") || p.flags.includes("ESTOQUE_BAIXO"))).sort((a, b) => (a.coverageDays ?? 9999) - (b.coverageDays ?? 9999));
      if (!rows.length) return { intent, text: "Nenhum produto ativo está abaixo do estoque mínimo ou com cobertura curta." };
      return {
        intent,
        text:
          `Produtos que merecem reposição (saldo ≤ mínimo ou cobertura < 15 dias, janela de ${s.settings.inventory.salesWindowDays} dias):\n` +
          rows.map((r) => `• ${r.sku} — saldo ${r.balance}, vendas ${r.unitsSoldWindow} un./${s.settings.inventory.salesWindowDays}d, cobertura ${r.coverageDays == null ? "sem previsão" : `${Math.round(r.coverageDays)} dias`}`).join("\n") +
          "\n\nSugestão: revisar compras para os itens com giro. Nenhuma compra é feita automaticamente.",
        links: [{ label: "Abrir Giro e cobertura", href: `${B}/inventario?tab=giro` }],
      };
    }
    case "ESTOQUE_PARADO": {
      if (!costsAllowed) return denyCosts;
      const paid = t.includes("pag");
      const rows = inv.lots.filter((l) => (paid ? l.flags.includes("PAGO_PARADO") : l.flags.includes("PARADO_IDADE") || l.flags.includes("PARADO_SEM_VENDA"))).sort((a, b) => (b.capitalCents ?? 0) - (a.capitalCents ?? 0));
      if (!rows.length) return { intent, text: paid ? "Não há lotes pagos e parados pelos critérios atuais." : "Não há lotes parados pelos critérios atuais." };
      return {
        intent,
        text:
          `${paid ? "Mercadorias pagas e paradas" : "Estoque parado"} (critérios: lote > ${s.settings.inventory.stagnantAgeDays} dias ou SKU sem venda há ≥ ${s.settings.inventory.noSaleDays} dias):\n` +
          rows.slice(0, 8).map((l) => `• ${l.sku} (${l.warehouseName}) — ${l.quantityRemaining} un., ${l.capitalCents != null ? formatBRL(l.capitalCents) : "custo N/D"} a custo, ${l.ageDays ?? "?"} dias, fornecedor: ${SUPPLIER_STATUS_LABEL[l.supplierStatus]}`).join("\n") +
          `\n\nCapital parado (deduplicado por lote): ${formatBRL(inv.cards.stagnantCapital)}; pago ainda parado: ${formatBRL(inv.cards.paidStagnantCapital)}.\nAções possíveis: avaliar promoção/kit, campanha para clientes interessados, transferir entre depósitos ou revisar novas compras. Nada é executado automaticamente.`,
        links: [{ label: "Abrir Estoque parado", href: `${B}/inventario?tab=parado` }],
      };
    }
    case "RISCO_FORNECEDOR": {
      if (!costsAllowed) return denyCosts;
      const rows = inv.lots.filter((l) => l.outstandingCents && l.outstandingCents > 0).sort((a, b) => (a.nextDueDate ?? "").localeCompare(b.nextDueDate ?? ""));
      if (!rows.length) return { intent, text: "Não há parcelas de fornecedor em aberto vinculadas a lotes em estoque." };
      return {
        intent,
        text:
          "Parcelas em aberto × previsão de giro:\n" +
          rows.map((l) => `• ${l.sku}: ${formatBRL(l.outstandingCents!)} em aberto, próximo vencimento ${formatDate(l.nextDueDate)}; esgotamento ${l.depletionDays == null ? "sem previsão" : `em ~${l.depletionDays} dias`} → ${DUE_RISK_LABEL[l.dueRisk]}`).join("\n") +
          `\n\nSaldo a vencer: ${formatBRL(inv.cards.dueOpen)} · vencido: ${formatBRL(inv.cards.overdueOpen)}. Projeções lineares; não provam falta de caixa (saldo de caixa e outras obrigações não são conhecidos).`,
        links: [{ label: "Abrir Prazos e pagamentos", href: `${B}/inventario?tab=prazos` }],
      };
    }
    case "RECUPERACAO": {
      if (!costsAllowed) return denyCosts;
      const rows = inv.lots.filter((l) => l.originalCostCents).sort((a, b) => (a.commercialBp ?? 0) - (b.commercialBp ?? 0));
      return {
        intent,
        text:
          "Recuperação de custo por lote (comercial = receita líquida / custo original; financeira = recebimentos efetivos / custo original):\n" +
          rows.slice(0, 8).map((l) => `• ${l.sku}: comercial ${formatBp(l.commercialBp)}, financeira ${l.financialBp != null ? formatBp(l.financialBp) : l.financialStatus === "NAO_MENSURADO" ? "não mensurada" : "N/D"}`).join("\n") +
          "\n\nPagar o fornecedor não significa que a mercadoria se pagou com vendas.",
        links: [{ label: "Abrir Visão geral do inventário", href: `${B}/inventario?tab=visao` }],
      };
    }
    case "RESUMO_CLIENTE": {
      const c = findCustomer();
      if (!c) return { intent, text: "Qual cliente? Informe o nome (ex.: “resuma o histórico da cliente Mariana”)." };
      const st = customerStats(s, c);
      const convs = s.conversations.filter((x) => x.customerId === c.id);
      const tickets = s.tickets.filter((x) => x.customerId === c.id);
      const sat = s.satisfaction.filter((x) => x.customerId === c.id);
      audit(s, "ia.consulta", `Cliente ${c.name}`, "Resumo de histórico (equipe autorizada)", "AI");
      return {
        intent,
        text: `${c.name}${c.companyName ? ` (${c.companyName})` : ""}: ${st.orders} compra(s) confirmada(s), total ${formatBRL(st.totalCents)}, última compra ${st.lastPurchase ? formatDate(st.lastPurchase) : "—"}. Etiquetas: ${st.tags.join(", ") || "—"}. ${convs.length} conversa(s), ${tickets.filter((x) => x.status !== "ENCERRADA").length} solicitação(ões) em aberto, satisfação ${sat.length ? `${(sat.reduce((a, x) => a + x.score, 0) / sat.length).toFixed(1)} (${sat.length} resp.)` : "sem respostas"}. Marketing: ${c.marketingAllowed ? "permitido" : "não permitido"}.`,
        links: [{ label: "Abrir perfil", href: `${B}/crm/clientes/${c.id}` }],
      };
    }
    case "CRIAR_EMAIL": {
      if (s.rules["ai.createEmailDrafts"] === "false") return { intent, text: "A criação de rascunhos pela IA está desativada nas regras." };
      const c = findCustomer();
      if (!c) return { intent, text: "Para qual cliente? Ex.: “crie um e-mail de pós-venda para Mariana”." };
      const lastOrder = s.orders.filter((o) => o.customerId === c.id && o.status === "CONFIRMED").sort((a, b) => (b.confirmedAt ?? "").localeCompare(a.confirmedAt ?? ""))[0];
      const type = t.includes("satisfa") ? "PESQUISA_SATISFACAO" : t.includes("reativ") ? "REATIVACAO" : "ACOMPANHAMENTO";
      try {
        const e = createEmail(s, { customerId: c.id, orderId: type === "REATIVACAO" ? null : lastOrder?.id ?? null, type, createdByAi: true });
        return { intent, text: `Criei um rascunho de e-mail (${type === "ACOMPANHAMENTO" ? "pós-venda" : type === "PESQUISA_SATISFACAO" ? "pesquisa de satisfação" : "reativação"}) para ${c.name}. Ele precisa de revisão e aprovação antes do envio simulado.${type === "REATIVACAO" && !c.marketingAllowed ? " Atenção: a cliente não autorizou marketing — o envio será bloqueado." : ""}`, links: [{ label: "Revisar no MailX", href: `${B}/mailx/${e.id}` }] };
      } catch (err) {
        return { intent, text: `Não foi possível criar o rascunho: ${(err as Error).message}` };
      }
    }
    case "CRIAR_TAREFA": {
      const c = findCustomer();
      if (!c) return { intent, text: "Para qual cliente devo criar a tarefa?" };
      createTask(s, { customerId: c.id, title: `Contato de relacionamento com ${c.name.split(" ")[0]}`, dueAt: addDays(today(s), 2) }, "AI");
      return { intent, text: `Tarefa de acompanhamento criada para ${c.name}, com vencimento em 2 dias.`, links: [{ label: "Ver tarefas", href: `${B}/crm?tab=tarefas` }] };
    }
    case "ATENDIMENTOS_PENDENTES": {
      const rows = s.conversations.filter((c) => c.status === "WAITING_HUMAN" || c.status === "HUMAN");
      if (!rows.length) return { intent, text: "Não há atendimentos aguardando humano." };
      return { intent, text: "Atendimentos pendentes:\n" + rows.map((c) => `• ${customerName(s, c.customerId)} — ${c.subject} (${c.status === "WAITING_HUMAN" ? "aguardando humano" : "com atendente"}${c.handoffReason ? `: ${c.handoffReason}` : ""})`).join("\n"), links: [{ label: "Abrir fila", href: `${B}/atendimento?tab=humano` }] };
    }
    case "CLIENTES_INATIVOS": {
      const rows = s.customers.filter((c) => customerStats(s, c).tags.includes("Inativo"));
      if (!rows.length) return { intent, text: "Nenhum cliente inativo pelo critério atual." };
      return { intent, text: `Clientes inativos (sem compra há mais de ${s.settings.crm.inactiveDays} dias):\n` + rows.map((c) => `• ${c.name} — marketing ${c.marketingAllowed ? "permitido" : "não permitido"}`).join("\n") + "\n\nSugestão: rascunho de reativação apenas para quem permitiu marketing.", links: [{ label: "Ver clientes", href: `${B}/crm` }] };
    }
    case "CAMPANHA": {
      if (!costsAllowed) return denyCosts;
      const p = s.products.find((x) => t.includes(normalize(x.sku))) ?? s.products.find((x) => x.id === inv.lots.find((l) => l.flags.includes("PAGO_PARADO"))?.productId);
      if (!p) return { intent, text: "Não identifiquei o produto. Informe o SKU (ex.: TRAIL-X-40)." };
      const lot = inv.lots.filter((l) => l.productId === p.id);
      const pv = previewRecipients(s, { type: "INTERESSE_PRODUTO", productId: p.id });
      const cost = lot.find((l) => l.unitCostCents != null)?.unitCostCents;
      return {
        intent,
        text: `Sugestão para ${p.sku} (${p.name}): ${lot.reduce((a, l) => a + l.quantityRemaining, 0)} un. em estoque, ${formatBRL(lot.reduce((a, l) => a + (l.capitalCents ?? 0), 0))} a custo. ${cost ? `Margem bruta unitária ao preço atual: ${formatBRL(p.priceCents - cost)} (${Math.round(((p.priceCents - cost) / p.priceCents) * 100)}%).` : "Custo desconhecido: margem N/D."} Público com interesse (compras na mesma categoria/linha ou conversas): ${pv.eligible.length} elegível(is) com permissão de marketing, ${pv.blocked.length} sem permissão (não receberão). Recomendo um rascunho de campanha no MailX — o gestor confere desconto, conteúdo e público antes de aprovar. Nenhum preço é alterado automaticamente.`,
        links: [{ label: "Criar campanha no MailX", href: `${B}/mailx?tab=campanhas&novo=${p.id}` }],
      };
    }
    case "DESEMPENHO": {
      const d = dashboard(s, periodFromPreset(s, "30d"), null);
      return {
        intent,
        text: `Últimos 30 dias: ${d.ordersCount} venda(s) confirmada(s), faturamento líquido ${formatBRL(d.revenue)}, ticket médio ${formatBRL(d.avgTicket)}. Canais: ${d.byChannel.map((c) => `${c.channel} ${formatBRL(c.cents)}`).join("; ") || "—"}. Mais vendidos: ${d.topProducts.map((p) => `${p.sku} (${p.qty})`).join(", ") || "—"}.`,
        links: [{ label: "Abrir relatórios", href: `${B}?tab=relatorios` }],
      };
    }
    case "EXPLICAR_SKU": {
      if (!costsAllowed) return denyCosts;
      const p = s.products.find((x) => t.includes(normalize(x.sku))) ?? (pageCtx.productId ? s.products.find((x) => x.id === pageCtx.productId) : null);
      if (!p) return { intent, text: "Informe o SKU que deseja analisar (ex.: “explique o SKU CORTA-VENTO-M”)." };
      const pr = inv.products.find((x) => x.productId === p.id && x.warehouseKey === "ALL");
      const lots = inv.lots.filter((l) => l.productId === p.id);
      if (!pr) return { intent, text: `${p.sku} não possui controle de estoque.` };
      return {
        intent,
        text:
          `${p.sku}: saldo ${pr.balance} un., capital ${formatBRL(pr.capitalCents)}${pr.unknownCostUnits ? ` (+${pr.unknownCostUnits} un. sem custo)` : ""}. Vendas na janela: ${pr.unitsSoldWindow} un. em ${s.settings.inventory.salesWindowDays} dias (${pr.velocity.toFixed(2)} un./dia). Cobertura: ${pr.coverageDays == null ? "sem previsão" : `${Math.round(pr.coverageDays)} dias`} = saldo ÷ velocidade.\n` +
          lots.map((l) => `• Lote ${l.receivedAt ? formatDate(l.receivedAt) : "sem data"}: ${l.quantityRemaining} un., ${l.ageDays ?? "?"} dias, fornecedor ${SUPPLIER_STATUS_LABEL[l.supplierStatus]}, pago atribuído ${formatBRL(l.paidCapitalCents)}, recuperação comercial ${formatBp(l.commercialBp)} / financeira ${l.financialBp != null ? formatBp(l.financialBp) : "N/D"}, ${DUE_RISK_LABEL[l.dueRisk]}${l.flags.length ? ` — ${l.flags.map((f) => FLAG_LABEL[f]).join(", ")}` : ""}`).join("\n"),
        links: [{ label: "Abrir detalhe do SKU", href: `${B}/inventario/sku/${p.id}` }],
      };
    }
    case "APROVACOES": {
      const rows = s.approvals.filter((a) => a.state === "PENDENTE");
      return { intent, text: rows.length ? "Aprovações pendentes:\n" + rows.map((a) => `• ${a.summary}`).join("\n") : "Nenhuma aprovação pendente.", links: [{ label: "Abrir aprovações", href: `${B}/configuracoes?tab=aprovacoes` }] };
    }
    default:
      return {
        intent,
        text: "Ainda não sei responder isso no modo demonstração. Posso ajudar com: reposição, estoque parado/pago, vencimentos de fornecedor, recuperação de custo, resumo de cliente, rascunho de e-mail, tarefas, atendimentos pendentes, clientes inativos, campanha para um SKU e desempenho comercial.",
      };
  }
}
