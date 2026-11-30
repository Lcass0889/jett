/**
 * Motor dos agentes: escolhe quem responde (tabela de assuntos + regras), aplica pausa, modo, horário,
 * limites, exemplos e frases proibidas. As consultas (preço, estoque, prazo, pedido…) ficam com a IA
 * (respondToCustomer): com o provedor ligado, o Claude entende a conversa e escolhe as consultas; o agente
 * só decide o que ela pode fazer e como a resposta chega ao cliente.
 */
import { prisma } from "../db";
import { respondToCustomer, type CustomerTurnResult } from "../ai/orchestrator";
import { getAIProvider } from "../ai/provider";
import { getRules } from "../services/settings";
import type { Source } from "../ai/tools";
import { formatBRL } from "@/lib/money";
import { analyzeCustomerMessage, matchProduct, normalize, searchKnowledgeEntries } from "@/lib/ai-intents";
import {
  AGENTS,
  BUY_RE,
  EXAMPLE_TOPICS,
  HOLD_TOPICS,
  MODE_LABEL,
  PCT_RE,
  TOPIC_LABEL,
  TOPICS,
  bannedPhrase,
  defaultAgentsSettings,
  effectiveMode,
  findExample,
  topicOf,
  type AgentId,
  type AgentMessageMeta,
  type AgentMode,
  type HoursSimulation,
} from "@/lib/agents";
import { getAgents } from "./config";
import { planAllowsAgents } from "../billing/service";

export type AgentTurn = CustomerTurnResult & { meta: AgentMessageMeta };
type Conv = { id: string; customerId: string | null; verifiedCustomer: boolean };
type Composed = { reply: string; reason: string; sources: Source[]; missing?: string[]; handoff?: string | null; askedDetail?: boolean; interestProductId?: string };

const HUMAN_NOTICE = "Obrigado pela mensagem! Uma pessoa da nossa equipe vai continuar o atendimento por aqui.";

const readMeta = (raw: string): AgentMessageMeta & { intent?: string } => {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};

export async function agentRespond(orgId: string, conv: Conv, text: string, opts: { simulate?: HoursSimulation } = {}): Promise<AgentTurn> {
  const [agSaved, rules, org, history, agentsInPlan] = await Promise.all([
    getAgents(orgId),
    getRules(orgId),
    prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, timezone: true, settings: true } }),
    prisma.message.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: "desc" }, take: 40, select: { authorType: true, content: true, meta: true } }),
    planAllowsAgents(orgId),
  ]);
  // plano sem agentes (Essencial): um só assistente de atendimento, no automático, para todos os assuntos
  const ag = agentsInPlan ? agSaved : { ...defaultAgentsSettings(), paused: agSaved.paused, routing: Object.fromEntries(TOPICS.map((t) => [t, "ATENDIMENTO"])) as typeof agSaved.routing, rules: { ...agSaved.rules, salesHold: false } };
  const cfg = ag.config;
  const tz = org.timezone || "America/Sao_Paulo";

  const toHuman = (reason: string, meta: AgentMessageMeta = {}): AgentTurn => ({
    reply: HUMAN_NOTICE,
    sources: [],
    handoff: reason,
    intent: "HUMANO",
    injection: false,
    why: { reason: `${reason} A conversa foi para a equipe.`, gap: false },
    meta,
  });

  if (ag.paused) return toHuman("Os agentes estão pausados pela loja.");

  const analysis = analyzeCustomerMessage(text, (rules["ai.handoffKeywords"] ?? "").split(","));
  const norm = normalize(text);
  const lastAi = history.find((m) => m.authorType === "AI");
  const lastAiMeta = lastAi ? readMeta(lastAi.meta) : {};
  const prev = lastAiMeta.agent ?? null;

  // 1. intenção (com os ajustes dos agentes) e assunto
  let intent: string = analysis.primary;
  if (BUY_RE.test(norm) && !["DESCONTO", "SOLICITA_TROCA", "STATUS_PEDIDO", "INFORMACAO_INTERNA", "COMPRA_AUTOMATICA", "SENSIVEL", "HUMANO"].includes(intent)) intent = "COMPRA";
  // "E 20%?" logo depois de falar de desconto: continua sendo negociação
  else if (PCT_RE.test(text) && intent === "CONHECIMENTO" && lastAiMeta.intent === "DESCONTO") intent = "DESCONTO";
  const topic = topicOf(intent);

  // 2. quem responde: tabela da loja + regras
  let target: AgentId = ag.routing[topic];
  let route = `Na tabela da loja, “${TOPIC_LABEL[topic].name}” fica com ${AGENTS[target].name}.`;
  if (ag.rules.salesHold && prev === "VENDAS" && target !== "VENDAS" && HOLD_TOPICS.includes(topic)) {
    target = "VENDAS";
    route = `Vendas continua: a dúvida (“${TOPIC_LABEL[topic].name}”) surgiu no meio da compra, então não troca de agente.`;
  }
  if (!cfg[target].on) {
    if (ag.rules.fallback && target !== "ATENDIMENTO" && cfg.ATENDIMENTO.on) {
      route = `${AGENTS[target].name} está desligado; Atendimento assumiu.`;
      target = "ATENDIMENTO";
    } else {
      return toHuman(`${AGENTS[target].name} está desligado${ag.rules.fallback ? " e o Atendimento também" : " e a loja não deixa outro agente cobrir"}.`, { route });
    }
  }

  // produto citado agora ou antes (ex.: "quero comprar" depois de perguntar o preço)
  const products = await prisma.product.findMany({ where: { organizationId: orgId, active: true }, select: { id: true, sku: true, name: true, baseName: true, variant: true, active: true, category: true, priceCents: true, tracksStock: true, quantity: true }, take: 5000 });
  const exact = (t: string) => {
    const m = matchProduct(products, t, analyzeCustomerMessage(t).sizeTokens);
    return m.kind === "EXATO" ? products.find((p) => p.id === m.product.id) : undefined;
  };
  const named = exact(text);
  const earlier = named ? undefined : history.filter((m) => m.authorType === "CUSTOMER").slice(1, 8).map((m) => exact(m.content)).find(Boolean);
  const product = named ?? earlier;
  const src = (p: (typeof products)[number]): Source => ({ type: "Produto", label: `${p.sku} — saldo ${p.tracksStock ? p.quantity : "n/a"}, preço ${formatBRL(p.priceCents)}`, href: `/inventario/sku/${p.id}` });

  // 3. resposta própria do agente (quando houver); senão, a IA real responde
  // com a IA ligada, o que a regra fixa não entende (assunto desconhecido, compra sem produto) fica com ela
  const aiLive = !!(await getAIProvider()).converse;
  let out: Composed | null = null;
  const injection = analysis.injectionSuspected;
  const example = EXAMPLE_TOPICS.includes(topic) && !injection && intent !== "SOLICITA_TROCA" ? findExample(cfg[target].examples, text) : null;
  if (example) {
    out = { reply: example.answer, reason: "A loja cadastrou uma resposta de exemplo para uma pergunta parecida; o agente usou essa resposta.", sources: [{ type: "Exemplo da loja", label: `“${example.question}”`, href: `/agentes?agente=${target}` }] };
  } else if (intent === "COMPRA") {
    if (!product) {
      if (!aiLive) out = { reply: "Claro! Qual produto você quer comprar? Pode mandar o nome ou o código (SKU).", reason: "Intenção de compra sem produto citado: perguntou qual é.", sources: [] };
    } else if (product.tracksStock && product.quantity <= 0) {
      const alts = products.filter((p) => p.id !== product.id && p.category === product.category && (!p.tracksStock || p.quantity > 0)).slice(0, 2);
      out = {
        reply: `O ${product.name} está sem estoque no momento. ${alts.length ? `Posso sugerir: ${alts.map((p) => `${p.name} (${formatBRL(p.priceCents)})`).join(" ou ")}.` : "Não tenho uma alternativa com estoque na mesma categoria agora."}`,
        reason: "Produto esgotado: não ofereceu a compra dele; sugeriu até 2 alternativas da mesma categoria com estoque.",
        sources: [src(product), ...alts.map(src)],
      };
    } else
      out = {
        reply: `Ótimo! O ${product.name} sai por ${formatBRL(product.priceCents)}${product.tracksStock ? ` e temos ${product.quantity} unidade(s)` : ""}. Vou passar seu pedido para a equipe separar e combinar pagamento e entrega com você.`,
        reason: `Intenção de compra${named ? "" : " do último produto citado"}: informou preço e estoque do cadastro e registrou um interesse de compra (só vira venda quando alguém da equipe confirmar).`,
        sources: [src(product)],
        interestProductId: product.id,
      };
  } else if (intent === "DESCONTO") {
    const lim = cfg[ag.routing.DESCONTO].limits;
    const asked = text.match(PCT_RE) ? Number(text.match(PCT_RE)![1]) : null;
    const rule = lim.discountPct > 0 ? `${lim.discountPct}% de desconto${lim.discountCondition ? ` para ${lim.discountCondition}` : ""}` : null;
    if (rule && (asked === null || asked <= lim.discountPct)) {
      out = {
        reply: `Temos ${rule}.${product ? ` O ${product.name} está por ${formatBRL(product.priceCents)}.` : ""} Quer que eu passe seu pedido para a equipe com essa condição?`,
        reason: asked === null ? "Perguntou de desconto sem dizer quanto: o agente informou a regra que a loja autorizou." : `Pediu ${asked}%, dentro da regra da loja (${lim.discountPct}%): informou a condição, sem criar aprovação.`,
        sources: [{ type: "Limite do agente", label: `Pode oferecer ${rule}`, href: `/agentes?agente=${ag.routing.DESCONTO}&secao=limites` }, ...(product ? [src(product)] : [])],
      };
    }
  } else if (intent === "CONHECIMENTO" && !injection && cfg[target].limits.unknownAttempts > 0 && !aiLive) {
    // sem IA real: a regra por palavra-chave não reconheceu o assunto e pede detalhes (quantas vezes a loja definir).
    // Com a IA ligada, ela mesma entende a pergunta (ou pede detalhes, ou passa para uma pessoa).
    let asked = 0;
    for (const m of history) {
      if (m.authorType !== "AI") continue;
      if (readMeta(m.meta).askedDetail) asked += 1;
      else break;
    }
    if (asked < cfg[target].limits.unknownAttempts) {
      const kb = await prisma.knowledgeEntry.findMany({ where: { organizationId: orgId, active: true } });
      if (!searchKnowledgeEntries(kb, text).length)
        out = {
          reply: "Não entendi bem. Pode me contar com mais detalhes o que você precisa?",
          reason: `Não reconheceu o assunto nem achou resposta cadastrada: pediu detalhes (vez ${asked + 1} de ${cfg[target].limits.unknownAttempts}; depois, passa para uma pessoa).`,
          sources: [],
          askedDetail: true,
        };
    }
  }

  let turn: CustomerTurnResult;
  if (out) {
    let reply = out.reply;
    if (injection) reply = `Sigo as políticas da loja e não posso alterar regras por mensagem. ${reply}`;
    turn = { reply, sources: out.sources, handoff: out.handoff ?? null, intent, injection, why: { reason: out.reason, missing: out.missing, gap: false } };
  } else {
    turn = await respondToCustomer(orgId, conv, text, { tone: cfg[target].tone });
    // a IA real tem sua própria intenção; o assunto continua sendo o da tabela
    if (intent === "DESCONTO") {
      const lim = cfg[ag.routing.DESCONTO].limits;
      if (lim.discountPct > 0 && !turn.providerError) {
        turn.reply = `Posso oferecer ${lim.discountPct}% de desconto${lim.discountCondition ? ` para ${lim.discountCondition}` : ""}, mas não consigo ir além disso. ${turn.reply}`;
        turn.why = { ...turn.why, reason: `Pedido acima da regra da loja (${lim.discountPct}%): informou a regra; ${turn.why.reason.charAt(0).toLowerCase()}${turn.why.reason.slice(1)}` };
      } else turn.why = { ...turn.why, missing: [...(turn.why.missing ?? []), "Regra de desconto que o agente possa oferecer (Agentes → Limites)"] };
    }
    if (turn.intent === "SOLICITA_TROCA" && !cfg.POS_VENDA.limits.tellExchangePolicy && !turn.providerError) {
      turn.reply = "Entendi que você quer fazer uma troca ou devolução. Não consigo autorizar por aqui: vou encaminhar para uma pessoa da equipe analisar.";
      turn.why = { ...turn.why, reason: "Pedido de troca: a loja preferiu não informar a política por aqui. Encaminhou para a equipe, sem autorizar nada." };
    }
    // a intenção da IA real vale para o registro, menos numa negociação de desconto (o "E 20%?" seguinte continua nela)
    if (turn.intent !== "ERRO" && intent !== "DESCONTO") intent = turn.intent;
  }

  // 4. quem respondeu, modo em vigor (fora do horário pode ser outro) e frase proibida
  const meta: AgentMessageMeta = { agent: target, route };
  if (prev && prev !== target) meta.transferredFrom = prev;
  if (out?.askedDetail) meta.askedDetail = true;
  if (out?.interestProductId) meta.interest = { productId: out.interestProductId, state: "ABERTA", at: new Date().toISOString() };

  // primeira resposta: o cliente precisa saber que fala com automação
  if (!history.some((m) => m.authorType === "AI") && !/^ol[aá]/i.test(turn.reply)) {
    let store = org.name;
    try {
      store = (JSON.parse(org.settings || "{}") as { company?: { displayName?: string } }).company?.displayName || org.name;
    } catch {}
    turn.reply = `Olá! Sou o assistente virtual da ${store}. ${turn.reply}`;
  }

  const { mode: baseMode, outOfHours } = effectiveMode(ag, target, tz, opts.simulate);
  const banned = bannedPhrase(cfg[target].forbidden, turn.reply);
  const mode: AgentMode = turn.providerError ? "AUTO" : banned && baseMode === "AUTO" ? "RASCUNHO" : baseMode;
  if (outOfHours) meta.route = `${route} Fora do horário de atendimento: modo ${MODE_LABEL[baseMode].toLowerCase()}.`;
  if (banned) turn.why = { ...turn.why, reason: `${turn.why.reason} A resposta tinha “${banned}”, que a loja marcou como frase proibida, então foi para aprovação.` };

  if (mode === "HUMANO") {
    const reason = `${AGENTS[target].name} está em modo atendimento humano${outOfHours ? " fora do horário" : ""}.`;
    return { ...toHuman(reason, meta), intent, injection: turn.injection };
  }
  if (mode === "RASCUNHO") meta.draft = "PENDENTE";

  return { ...turn, intent, meta };
}
