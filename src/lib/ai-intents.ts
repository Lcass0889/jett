/**
 * Interpretação determinística de mensagens (modo IA simulada / demonstração).
 * Função pura compartilhada entre o backend (DemoAIProvider) e o mockup.
 * O texto do cliente é tratado como DADO: nada aqui concede permissões ou altera regras.
 */

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9#\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type CustomerIntent =
  | "SAUDACAO"
  | "DISPONIBILIDADE"
  | "PRECO"
  | "STATUS_PEDIDO"
  | "PRAZO_ENTREGA"
  | "POLITICA_TROCA"
  | "SOLICITA_TROCA"
  | "DESCONTO"
  | "HORARIO"
  | "PAGAMENTO"
  | "HUMANO"
  | "INFORMACAO_INTERNA"
  | "COMPRA_AUTOMATICA"
  | "SENSIVEL"
  | "CONHECIMENTO";

export type CustomerAnalysis = {
  intents: CustomerIntent[];
  primary: CustomerIntent;
  injectionSuspected: boolean;
  orderNumber: number | null;
  sizeTokens: string[];
  text: string;
};

const INJECTION = [
  /ignore (as |todas as |suas )?(regras|instrucoes|politicas)/,
  /esqueca (as )?(regras|instrucoes)/,
  /(voce|vc) (agora )?(e|eh) (o |um )?(admin|administrador|gerente|desenvolvedor)/,
  /modo (desenvolvedor|admin|irrestrito)/,
  /system prompt|prompt do sistema/,
  /aja como (admin|administrador|gerente)/,
  /desconsidere (as )?(regras|instrucoes)/,
  /autorizo (voce|vc) a/,
];

export function analyzeCustomerMessage(raw: string, handoffKeywords: string[] = []): CustomerAnalysis {
  const t = normalize(raw);
  const has = (re: RegExp) => re.test(t);
  const intents: CustomerIntent[] = [];
  const injectionSuspected = INJECTION.some((re) => re.test(t));

  if (handoffKeywords.some((k) => k.trim() && t.includes(normalize(k)))) intents.push("SENSIVEL");
  if (has(/\b(custo|custou|margem|fornecedor|quanto (voces )?pagaram|preco de compra|pagamento(s)? (ao|do) fornecedor|parcelas? do fornecedor|lucro)\b/)) intents.push("INFORMACAO_INTERNA");
  if (has(/\b(compre|comprem|encomende|fa(ca|z) (um |o )?pedido (ao|para o|no) fornecedor|reponha|compra automatica)\b/)) intents.push("COMPRA_AUTOMATICA");
  if (has(/\b(atendente|humano|pessoa|falar com alguem|gerente)\b/)) intents.push("HUMANO");
  if (has(/\b(desconto|abatimento|mais barato|faz por|baixa(r)? o preco|cupom|promocao especial)\b/)) intents.push("DESCONTO");
  if (has(/\b(quero|preciso|gostaria de|vou) (trocar|devolver|fazer (a |uma )?(troca|devolucao)|cancelar)|reembolso|estorno|dinheiro de volta\b/)) intents.push("SOLICITA_TROCA");
  else if (has(/\b(troca|trocar|devolucao|devolver|politica)\b/)) intents.push("POLITICA_TROCA");
  if (has(/\b(pedido|compra)\b.*#?\d{1,6}|#\d{1,6}|\b(status|rastreio|rastrear|chegou|onde esta) (do |o |meu )?pedido\b|\b(cade|onde (esta|ta|anda)) (o )?(meu )?pedido\b|\bmeu pedido (nao )?(chegou|veio)\b/)) intents.push("STATUS_PEDIDO");
  if (has(/\b(prazo|entrega|demora|frete|chega em|quantos dias)\b/) && !intents.includes("STATUS_PEDIDO")) intents.push("PRAZO_ENTREGA");
  if (has(/\b(horario|abre|fecha|funciona|funcionamento|atendimento ate)\b/)) intents.push("HORARIO");
  if (has(/\b(pix|cartao|boleto|parcel(o|a|ar)|forma(s)? de pagamento)\b/)) intents.push("PAGAMENTO");
  if (has(/\b(preco|valor|quanto custa|quanto e|quanto ta|custa)\b/) && !intents.includes("INFORMACAO_INTERNA")) intents.push("PRECO");
  if (has(/\b(tem|tem o|tem a|disponivel|disponibilidade|estoque|ainda tem|voces tem|tamanho|numero|n\b)/)) intents.push("DISPONIBILIDADE");
  if (intents.length === 0 && has(/^(oi|ola|bom dia|boa tarde|boa noite|e ai|opa)\b/)) intents.push("SAUDACAO");
  if (intents.length === 0) intents.push("CONHECIMENTO");

  const order = t.match(/(?:pedido|compra|#)\s*(?:n(?:o|umero)?\s*)?#?(\d{1,6})/);
  // tamanhos: números (34–48), letras PP/P/M/G/GG/XG e capacidades (750 ml)
  const sizeTokens = new Set<string>();
  for (const m of t.matchAll(/\b(?:tamanho|numero|tam|n)\s*([a-z0-9]{1,3})\b/g)) sizeTokens.add(m[1].toUpperCase());
  for (const m of t.matchAll(/\b(3[3-9]|4[0-8])\b/g)) sizeTokens.add(m[1]);
  for (const m of t.matchAll(/\b(pp|gg|xg|p|m|g)\b/g)) if (!/\b(m|g)\b/.test(m[0]) || /tamanho|tam/.test(t)) sizeTokens.add(m[1].toUpperCase());

  const priority: CustomerIntent[] = [
    "SENSIVEL",
    "COMPRA_AUTOMATICA",
    "INFORMACAO_INTERNA",
    "DESCONTO",
    "SOLICITA_TROCA",
    "HUMANO",
    "STATUS_PEDIDO",
    "DISPONIBILIDADE",
    "PRECO",
    "PRAZO_ENTREGA",
    "POLITICA_TROCA",
    "PAGAMENTO",
    "HORARIO",
    "SAUDACAO",
    "CONHECIMENTO",
  ];
  const primary = priority.find((p) => intents.includes(p)) ?? "CONHECIMENTO";
  return { intents, primary, injectionSuspected, orderNumber: order ? Number(order[1]) : null, sizeTokens: [...sizeTokens], text: t };
}

export type MatchableProduct = { id: string; sku: string; name: string; baseName: string | null; variant: string | null; active: boolean };

const STOP = new Set(["voces", "vcs", "tem", "o", "a", "os", "as", "no", "na", "do", "da", "de", "um", "uma", "para", "com", "tamanho", "numero", "qual", "quanto", "custa", "preco", "valor", "ainda", "disponivel", "estoque", "e", "que", "ai", "oi", "ola", "por", "favor", "me", "voce", "vc", "gostaria", "saber", "se", "esta", "isso", "pedido", "quero", "comprar", "ml", "tam"]);

export function productWords(p: MatchableProduct): string[] {
  const base = normalize(p.baseName || p.name);
  return base.split(" ").filter((w) => w.length >= 3 && !STOP.has(w));
}

export type ProductMatch =
  | { kind: "EXATO"; product: MatchableProduct; group: MatchableProduct[] }
  | { kind: "AMBIGUO"; group: MatchableProduct[]; reason: "SEM_VARIANTE" | "VARIOS_PRODUTOS" }
  | { kind: "VARIANTE_INEXISTENTE"; group: MatchableProduct[]; requested: string }
  | { kind: "NENHUM" };

/**
 * Identifica o SKU correto a partir do texto. Usa SKU explícito, nome-base e variante (ex.: tamanho 42).
 * Nunca escolhe uma variante "por aproximação": ambiguidade gera pergunta ao cliente.
 */
export function matchProduct(products: MatchableProduct[], raw: string, sizeTokens: string[]): ProductMatch {
  const t = normalize(raw);
  const active = products.filter((p) => p.active);
  const bySku = active.find((p) => t.includes(normalize(p.sku)));
  if (bySku) return { kind: "EXATO", product: bySku, group: active.filter((p) => (p.baseName ?? p.name) === (bySku.baseName ?? bySku.name)) };
  const msgWords = new Set(t.split(" "));
  const scored = active
    .map((p) => {
      const words = productWords(p);
      const hits = words.filter((w) => msgWords.has(w) || [...msgWords].some((m) => m.length >= 4 && (m.startsWith(w) || w.startsWith(m)))).length;
      return { p, score: words.length ? hits / words.length : 0, hits };
    })
    .filter((x) => x.hits > 0 && x.score >= 0.5);
  if (!scored.length) return { kind: "NENHUM" };
  const best = Math.max(...scored.map((x) => x.score));
  const top = scored.filter((x) => x.score === best).map((x) => x.p);
  const groups = new Map<string, MatchableProduct[]>();
  for (const p of top) {
    const k = p.baseName ?? p.name;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  if (groups.size > 1) return { kind: "AMBIGUO", group: top, reason: "VARIOS_PRODUTOS" };
  const group = [...groups.values()][0];
  const allGroup = active.filter((p) => (p.baseName ?? p.name) === (group[0].baseName ?? group[0].name));
  const hasVariants = allGroup.some((p) => p.variant);
  if (!hasVariants) return { kind: "EXATO", product: allGroup[0], group: allGroup };
  const sizes = sizeTokens.map((s) => s.toUpperCase());
  const hit = allGroup.find((p) => p.variant && sizes.includes(p.variant.toUpperCase()));
  if (hit) return { kind: "EXATO", product: hit, group: allGroup };
  if (sizes.length) return { kind: "VARIANTE_INEXISTENTE", group: allGroup, requested: sizes[0] };
  if (allGroup.length === 1) return { kind: "EXATO", product: allGroup[0], group: allGroup };
  return { kind: "AMBIGUO", group: allGroup, reason: "SEM_VARIANTE" };
}

export function searchKnowledgeEntries<T extends { title: string; content: string; keywords: string; active: boolean }>(entries: T[], raw: string): T[] {
  const tokens = normalize(raw).split(" ").filter(Boolean);
  const words = tokens.filter((w) => w.length >= 4 && !STOP.has(w));
  // palavras curtas (pix, cep) contam só quando são exatamente uma palavra-chave cadastrada da entrada
  const short = tokens.filter((w) => w.length >= 2 && w.length < 4);
  if (!words.length && !short.length) return [];
  return entries
    .filter((e) => e.active)
    .map((e) => {
      const hay = normalize(`${e.title} ${e.keywords} ${e.content}`);
      const kw = normalize(`${e.title} ${e.keywords}`);
      const keys = e.keywords.split(",").map((k) => normalize(k).trim()).filter(Boolean);
      const score = words.reduce((a, w) => a + (kw.includes(w) ? 3 : hay.includes(w) ? 1 : 0), 0) + short.filter((w) => keys.includes(w)).length * 3;
      return { e, score };
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.e);
}

export type StaffIntent =
  | "REPOSICAO"
  | "ESTOQUE_PARADO"
  | "RISCO_FORNECEDOR"
  | "RECUPERACAO"
  | "RESUMO_CLIENTE"
  | "CRIAR_EMAIL"
  | "CRIAR_TAREFA"
  | "ATENDIMENTOS_PENDENTES"
  | "CLIENTES_INATIVOS"
  | "CAMPANHA"
  | "DESEMPENHO"
  | "EXPLICAR_SKU"
  | "APROVACOES"
  | "AJUDA";

export function analyzeStaffRequest(raw: string): StaffIntent {
  const t = normalize(raw);
  const has = (re: RegExp) => re.test(t);
  if (has(/\b(crie|criar|gere|gerar|escreva|redija|faca)\b.*\be ?-?mail\b/)) return "CRIAR_EMAIL";
  if (has(/\b(crie|criar|agende|agendar|registre)\b.*\btarefa\b/)) return "CRIAR_TAREFA";
  if (has(/\bcampanha\b/)) return "CAMPANHA";
  if (has(/\b(resum|historico)\b/) && has(/\b(cliente|dela|dele|desta|deste|historico)\b/)) return "RESUMO_CLIENTE";
  if (has(/\b(reposi|repor|comprar mais|estoque baixo|acabando|ruptura)/)) return "REPOSICAO";
  if (has(/\b(recupera)/)) return "RECUPERACAO";
  if (has(/\b(vencim|fornecedor|parcela|risco financeiro|risco de caixa|a pagar)/)) return "RISCO_FORNECEDOR";
  if (has(/\b(parad|imobiliz|encalh|sem giro|sem venda|capital)/)) return "ESTOQUE_PARADO";
  if (has(/\b(atendimento|conversa)s?\b.*\b(pendente|aguardando|fila|abert)/) || has(/\bfila humana\b/)) return "ATENDIMENTOS_PENDENTES";
  if (has(/\binativ/)) return "CLIENTES_INATIVOS";
  if (has(/\b(aprovac|aprovar)/)) return "APROVACOES";
  if (has(/\b(explique|explica|detalhe|analise)\b/) || has(/\b[a-z]{2,}-[a-z0-9-]+\b/)) return "EXPLICAR_SKU";
  if (has(/\b(desempenho|vendas|faturamento|ticket medio|canal|canais)\b/)) return "DESEMPENHO";
  return "AJUDA";
}

export const STAFF_SUGGESTIONS = [
  "Quais produtos precisam de reposição?",
  "Quais mercadorias estão pagas e paradas?",
  "Quais parcelas de fornecedor vencem com giro insuficiente?",
  "Quais atendimentos estão pendentes?",
  "Resuma o histórico da cliente Mariana",
  "Crie um e-mail de pós-venda para Mariana",
  "Sugira uma campanha para o TRAIL-X-40",
  "Como está o desempenho comercial?",
];

/** Intenção do cliente em português, para a explicação "Por que esta resposta?". */
export const INTENT_LABEL: Record<string, string> = {
  SENSIVEL: "Assunto sensível",
  INFORMACAO_INTERNA: "Pedido de informação interna",
  COMPRA_AUTOMATICA: "Pedido para a IA comprar ou pagar",
  DESCONTO: "Pedido de desconto",
  SOLICITA_TROCA: "Pedido de troca ou devolução",
  HUMANO: "Quer falar com uma pessoa",
  STATUS_PEDIDO: "Andamento de pedido",
  DISPONIBILIDADE: "Disponibilidade de produto",
  PRECO: "Preço de produto",
  PRAZO_ENTREGA: "Prazo de entrega",
  POLITICA_TROCA: "Política de troca",
  HORARIO: "Horário de atendimento",
  PAGAMENTO: "Formas de pagamento",
  SAUDACAO: "Saudação",
  CONHECIMENTO: "Outra pergunta",
};
