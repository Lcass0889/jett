/**
 * Mutações adicionais do mockup para Atendimento e Configurações.
 * Operam sobre o rascunho do estado; erros de usuário via MockError (o store descarta o rascunho).
 */
import { DEFAULT_RULES } from "@/lib/rules";
import { isDateKey } from "@/lib/dates";
import type { MConversation, MRole, MockState } from "./types";
import { MockError, assertCan, audit, customerName, me, nowIso, uid } from "./logic";
import { aiRespondToCustomer } from "./ai";

const fail = (msg: string): never => {
  throw new MockError(msg);
};

const conv = (s: MockState, id: string) => s.conversations.find((c) => c.id === id) ?? fail("Conversa não encontrada.");

// ------------------------------------------------------------------ atendimento

export function createConversation(s: MockState, i: { customerId: string | null; channel: string; subject: string; firstMessage: string }) {
  const text = i.firstMessage.trim();
  if (text.length < 2) fail("Escreva a pergunta inicial do cliente.");
  if (i.customerId && !s.customers.some((c) => c.id === i.customerId)) fail("Cliente não encontrado.");
  const at = nowIso();
  const c: MConversation = {
    id: uid("cnv"),
    customerId: i.customerId,
    channel: i.channel,
    status: "AI",
    subject: i.subject.trim() || text.slice(0, 48),
    assignedTo: null,
    handoffReason: null,
    resolutionMode: null,
    verified: false,
    messages: [],
    createdAt: at,
    updatedAt: at,
  };
  s.conversations.unshift(c);
  audit(s, "conversa.criar", `Conversa ${c.subject}`, `${customerName(s, i.customerId)} — canal ${i.channel} (registro local)`);
  customerMessage(s, c.id, text);
  return c;
}

/** Mensagem simulada do cliente. Em modo IA, a IA simulada responde; conversa resolvida é reaberta. */
export function customerMessage(s: MockState, id: string, text: string) {
  const c = conv(s, id);
  const t = text.trim();
  if (!t) fail("Escreva a mensagem do cliente.");
  if (t.length > 2000) fail("Mensagem muito longa.");
  if (c.status === "RESOLVED") {
    c.status = "AI";
    c.resolutionMode = null;
    c.handoffReason = null;
    c.messages.push({ id: uid("msg"), author: "SYSTEM", content: "Conversa reaberta por nova mensagem do cliente.", at: nowIso() });
  }
  c.messages.push({ id: uid("msg"), author: "CUSTOMER", content: t, at: nowIso() });
  c.updatedAt = nowIso();
  if (c.status === "AI") aiRespondToCustomer(s, c, t);
}

export function assumeConversation(s: MockState, id: string) {
  const c = conv(s, id);
  if (c.status === "RESOLVED") fail("Conversa encerrada. Uma nova mensagem do cliente a reabre.");
  const name = me(s).name;
  if (c.status === "HUMAN" && c.assignedTo === name) return;
  c.status = "HUMAN";
  c.assignedTo = name;
  c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Atendimento assumido por ${name}.`, at: nowIso() });
  c.updatedAt = nowIso();
  audit(s, "conversa.assumir", `Conversa ${c.subject}`, name);
}

export function agentReply(s: MockState, id: string, text: string) {
  const c = conv(s, id);
  const t = text.trim();
  if (!t) fail("Escreva a resposta.");
  if (c.status === "RESOLVED") fail("Conversa encerrada.");
  const name = me(s).name;
  if (c.status !== "HUMAN") {
    c.status = "HUMAN";
    c.assignedTo = name;
    c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Atendimento assumido por ${name}.`, at: nowIso() });
  }
  c.messages.push({ id: uid("msg"), author: "AGENT", authorName: name, content: t, at: nowIso() });
  c.updatedAt = nowIso();
  audit(s, "conversa.responder", `Conversa ${c.subject}`, "Resposta manual registrada (canal simulado/local)");
}

export function returnToAi(s: MockState, id: string) {
  const c = conv(s, id);
  if (c.status === "RESOLVED") fail("Conversa encerrada.");
  if (c.status === "AI") return;
  c.status = "AI";
  c.assignedTo = null;
  c.handoffReason = null;
  c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Conversa devolvida à IA por ${me(s).name}.`, at: nowIso() });
  c.updatedAt = nowIso();
  audit(s, "conversa.devolver_ia", `Conversa ${c.subject}`, "");
}

export function resolveConversation(s: MockState, id: string) {
  const c = conv(s, id);
  if (c.status === "RESOLVED") return;
  const human = c.messages.some((m) => m.author === "AGENT");
  c.status = "RESOLVED";
  c.resolutionMode = human ? "HUMAN" : "AI_ONLY";
  c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Conversa encerrada por ${me(s).name} (${human ? "com atendimento humano" : "resolvida pela IA"}).`, at: nowIso() });
  c.updatedAt = nowIso();
  audit(s, "conversa.encerrar", `Conversa ${c.subject}`, c.resolutionMode === "AI_ONLY" ? "Resolvida exclusivamente pela IA" : "Resolvida com humano");
}

/** Vincula a conversa a um cliente e registra a verificação de identidade feita pelo atendente. */
/** Equipe avalia uma resposta da IA: adequada (sem texto) ou corrigida (guarda como deveria ter sido). */
export function reviewAiMessage(s: MockState, convId: string, msgId: string, suggested: string | null) {
  const c = conv(s, convId);
  const m = c.messages.find((x) => x.id === msgId && x.author === "AI") ?? fail("Resposta da IA não encontrada.");
  if (m.review) fail("Esta resposta já foi avaliada.");
  const t = suggested?.trim() ?? "";
  if (t.length > 2000) fail("Texto muito longo.");
  const by = me(s).name;
  if (!t || t === m.content.trim()) {
    m.review = { status: "OK", by, at: nowIso() };
    audit(s, "ia.avaliar", "Resposta da IA", `Avaliada como adequada — ${c.subject}`);
  } else {
    m.review = { status: "EDITED", by, at: nowIso(), suggested: t };
    audit(s, "ia.corrigir", "Resposta da IA", `Corrigida pela equipe — ${c.subject}`);
  }
}

/** Pergunta sem resposta: resolvida (virou entrada na base) ou ignorada. */
export function closeGap(s: MockState, id: string, status: "RESOLVIDA" | "IGNORADA") {
  const g = s.gaps?.find((x) => x.id === id) ?? fail("Pergunta não encontrada.");
  g.status = status;
  audit(s, status === "RESOLVIDA" ? "ia.lacuna_resolvida" : "ia.lacuna_ignorada", "Base de conhecimento", `“${g.question.slice(0, 60)}”`);
}

export function linkCustomer(s: MockState, id: string, customerId: string) {
  const c = conv(s, id);
  const cust = s.customers.find((x) => x.id === customerId) ?? fail("Cliente não encontrado.");
  c.customerId = cust.id;
  c.verified = true;
  c.messages.push({ id: uid("msg"), author: "SYSTEM", content: `Identidade verificada por ${me(s).name}: conversa vinculada a ${cust.name}.`, at: nowIso() });
  c.updatedAt = nowIso();
  audit(s, "conversa.verificar_cliente", `Conversa ${c.subject}`, cust.name);
}

// ------------------------------------------------------------------ configurações

export function updateCompany(s: MockState, patch: MockState["settings"]["company"]) {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera dados da empresa.");
  if (patch.displayName.trim().length < 2) fail("Informe o nome de exibição.");
  if (patch.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(patch.email)) fail("E-mail inválido.");
  s.settings.company = { ...patch };
  audit(s, "configuracoes.empresa", "Organização", "Informações da empresa atualizadas");
}

export function saveRules(s: MockState, values: Record<string, string>) {
  assertCan(s, "rules:write", "Somente administradores podem alterar regras da IA e políticas comerciais.");
  const changed: string[] = [];
  for (const [k, v] of Object.entries(values)) {
    const def = DEFAULT_RULES[k];
    if (!def) fail("Regra desconhecida.");
    const val = v.trim();
    if (val.length > 500) fail(`Valor muito longo em “${def.label}”.`);
    if (def.kind === "percentual") {
      const n = Number(val.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 50) fail(`“${def.label}” deve estar entre 0 e 50.`);
    }
    if (def.kind === "numero") {
      const n = Number(val);
      if (!Number.isInteger(n) || n < 0 || n > 3650) fail(`“${def.label}” deve ser um número inteiro válido.`);
    }
    if (def.kind === "booleano" && val !== "true" && val !== "false") fail("Valor inválido.");
    if (def.kind === "texto" && !val && k !== "ai.handoffKeywords") fail(`Preencha “${def.label}”.`);
    if (s.rules[k] !== val) {
      changed.push(`${def.label}: “${s.rules[k]}” → “${val}”`);
      s.rules[k] = val;
    }
  }
  if (!changed.length) fail("Nenhuma alteração para salvar.");
  audit(s, "regra.alterar", "Regras da IA", changed.join("; "));
  return changed.length;
}

export function saveKnowledge(s: MockState, k: { id?: string; title: string; content: string; keywords: string; active: boolean }) {
  assertCan(s, "knowledge:write", "Somente gestor ou administrador edita a base de conhecimento.");
  if (k.title.trim().length < 3) fail("Informe um título (mín. 3 caracteres).");
  if (k.content.trim().length < 10) fail("Escreva o conteúdo (mín. 10 caracteres).");
  const at = nowIso();
  if (k.id) {
    const cur = s.knowledge.find((x) => x.id === k.id) ?? fail("Entrada não encontrada.");
    Object.assign(cur, { title: k.title.trim(), content: k.content.trim(), keywords: k.keywords.trim(), active: k.active, updatedAt: at });
    audit(s, "conhecimento.editar", `Conhecimento ${cur.title}`, k.active ? "ativo" : "inativo");
    return cur;
  }
  const n = { id: uid("kb"), title: k.title.trim(), content: k.content.trim(), keywords: k.keywords.trim(), active: k.active, updatedAt: at };
  s.knowledge.unshift(n);
  audit(s, "conhecimento.criar", `Conhecimento ${n.title}`, "");
  return n;
}

export function toggleKnowledge(s: MockState, id: string) {
  assertCan(s, "knowledge:write", "Somente gestor ou administrador edita a base de conhecimento.");
  const cur = s.knowledge.find((x) => x.id === id) ?? fail("Entrada não encontrada.");
  cur.active = !cur.active;
  cur.updatedAt = nowIso();
  audit(s, "conhecimento.status", `Conhecimento ${cur.title}`, cur.active ? "ativado" : "desativado");
}

export function setUserRole(s: MockState, userId: string, role: MRole) {
  assertCan(s, "users:manage", "Somente administradores alteram funções de usuários.");
  const u = s.users.find((x) => x.id === userId) ?? fail("Usuário não encontrado.");
  if (u.id === s.currentUserId) fail("Você não pode alterar a própria função.");
  if (u.role === "ADMIN" && role !== "ADMIN" && s.users.filter((x) => x.role === "ADMIN").length <= 1) fail("A organização precisa de ao menos um administrador.");
  if (u.role === role) return;
  const before = u.role;
  u.role = role;
  audit(s, "usuario.funcao", `Usuário ${u.name}`, `${before} → ${role}`);
}

export function updateInventorySettings(s: MockState, inv: MockState["settings"]["inventory"], crm: MockState["settings"]["crm"], referenceDate: string | null) {
  assertCan(s, "settings:write", "Somente gestor ou administrador altera parâmetros.");
  if (![30, 60, 90].includes(inv.salesWindowDays)) fail("Janela de vendas deve ser 30, 60 ou 90 dias.");
  const ints: [string, number, number][] = [
    ["Idade para estoque parado", inv.stagnantAgeDays, 1],
    ["Dias sem venda", inv.noSaleDays, 1],
    ["Excesso de cobertura", inv.excessCoverageDays, 1],
    ["Prazo para parcela próxima", inv.dueSoonDays, 0],
    ["Dias para cliente novo", crm.newCustomerDays, 1],
    ["Compras para recorrente", crm.recurringMinOrders, 2],
    ["Dias para inativo", crm.inactiveDays, 1],
  ];
  for (const [label, v, min] of ints) if (!Number.isInteger(v) || v < min || v > 3650) fail(`“${label}” inválido.`);
  if (!Number.isInteger(inv.highValueLotCents) || inv.highValueLotCents < 0) fail("Valor de lote de alto valor inválido.");
  if (!Number.isInteger(crm.vipMinTotalCents) || crm.vipMinTotalCents < 0) fail("Valor mínimo para VIP inválido.");
  if (referenceDate && !isDateKey(referenceDate)) fail("Data de referência inválida.");
  s.settings.inventory = { ...inv };
  s.settings.crm = { ...crm };
  s.settings.referenceDate = referenceDate || null;
  audit(s, "configuracoes.parametros", "Organização", `Janela ${inv.salesWindowDays}d, parado > ${inv.stagnantAgeDays}d, sem venda ≥ ${inv.noSaleDays}d, referência ${referenceDate || "hoje"}`);
}
