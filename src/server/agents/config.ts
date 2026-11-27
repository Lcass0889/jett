/**
 * Configuração dos agentes por organização (guardada em Organization.settings.agents) e os comandos da Central.
 * Toda alteração passa por assertCan e fica na auditoria.
 */
import { randomUUID } from "node:crypto";
import { assertAgentsPlan } from "../billing/service";
import { z } from "zod";
import { prisma, type Db } from "../db";
import { assertCan, type Ctx } from "../context";
import { audit } from "../audit/audit";
import { badRequest, notFound } from "../errors";
import { getRules, setRule } from "../services/settings";
import { normalize } from "@/lib/ai-intents";
import {
  AGENTS,
  AGENT_IDS,
  AGENT_MODES,
  CUSTOMER_AGENTS,
  MODE_LABEL,
  TOPICS,
  TOPIC_LABEL,
  parseAgentsSettings,
  agentsSettingsSchema,
  type AgentId,
  type AgentMessageMeta,
  type AgentsSettings,
} from "@/lib/agents";

export async function getAgents(orgId: string, db: Db = prisma): Promise<AgentsSettings> {
  const org = await db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { settings: true } });
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(org.settings || "{}");
  } catch {}
  return parseAgentsSettings(raw.agents);
}

async function save(orgId: string, next: AgentsSettings) {
  const valid = agentsSettingsSchema.parse(next);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { settings: true } });
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(org.settings || "{}");
  } catch {}
  await prisma.organization.update({ where: { id: orgId }, data: { settings: JSON.stringify({ ...raw, agents: valid }) } });
  return valid;
}

const agentId = z.enum(AGENT_IDS);
const customerAgent = z.enum(CUSTOMER_AGENTS as [AgentId, ...AgentId[]]);
const mode = z.enum(AGENT_MODES);

/** Comandos aceitos pela rota /api/agents (um por clique na tela). */
export const agentCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("on"), agent: agentId, on: z.boolean() }),
  z.object({ type: z.literal("mode"), agent: customerAgent, mode }),
  z.object({ type: z.literal("outMode"), agent: customerAgent, mode: mode.nullable() }),
  z.object({ type: z.literal("pause"), paused: z.boolean() }),
  z.object({ type: z.literal("routing"), topic: z.enum(TOPICS), agent: customerAgent }),
  z.object({ type: z.literal("rule"), key: z.enum(["salesHold", "fallback"]), value: z.boolean() }),
  z.object({
    type: z.literal("hours"),
    enabled: z.boolean(),
    days: z.array(z.number().int().min(0).max(6)).max(7),
    start: z.string().regex(/^\d{2}:\d{2}$/, "Informe os horários no formato 09:00."),
    end: z.string().regex(/^\d{2}:\d{2}$/, "Informe os horários no formato 09:00."),
  }),
  z.object({ type: z.literal("tone"), agent: agentId, tone: z.string().trim().max(300) }),
  z.object({ type: z.literal("forbidden"), agent: customerAgent, list: z.array(z.string().max(60)).max(30) }),
  z.object({
    type: z.literal("limits"),
    agent: customerAgent,
    discountPct: z.number().min(0, "O desconto precisa ficar entre 0% e 50%.").max(50, "O desconto precisa ficar entre 0% e 50%.").optional(),
    discountCondition: z.string().trim().max(80).optional(),
    unknownAttempts: z.number().int().min(0).max(3).optional(),
    tellExchangePolicy: z.boolean().optional(),
  }),
  z.object({ type: z.literal("addExample"), agent: customerAgent, question: z.string().trim().max(300), answer: z.string().trim().max(1000) }),
  z.object({ type: z.literal("removeExample"), agent: customerAgent, id: z.string() }),
  z.object({ type: z.literal("exampleFromCorrection"), messageId: z.string() }),
  z.object({ type: z.literal("handoffKeywords"), list: z.array(z.string().max(40)).max(40) }),
]);
export type AgentCommand = z.infer<typeof agentCommand>;

export async function runAgentCommand(ctx: Ctx, cmd: AgentCommand) {
  // palavras que chamam uma pessoa são regra da IA (só administrador), igual à tela de Regras
  if (cmd.type === "handoffKeywords") {
    const list = [...new Set(cmd.list.map((x) => normalize(x)).filter(Boolean))];
    await setRule(ctx, "ai.handoffKeywords", list.join(","));
    return { ok: true };
  }
  assertCan(ctx, "settings:write", "Somente gestores e administradores configuram os agentes.");
  // pausar vale para o assistente do plano Essencial também; o resto é configuração dos agentes
  if (cmd.type !== "pause") await assertAgentsPlan(ctx.orgId);
  const a = await getAgents(ctx.orgId);
  let what = "";
  switch (cmd.type) {
    case "on":
      a.config[cmd.agent].on = cmd.on;
      what = `${AGENTS[cmd.agent].name} ${cmd.on ? "ligado" : "desligado"}`;
      break;
    case "mode":
      a.config[cmd.agent].mode = cmd.mode;
      what = `${AGENTS[cmd.agent].name}: ${MODE_LABEL[cmd.mode]}`;
      break;
    case "outMode":
      a.config[cmd.agent].outMode = cmd.mode;
      what = `${AGENTS[cmd.agent].name}: fora do horário ${cmd.mode ? MODE_LABEL[cmd.mode] : "igual ao normal"}`;
      break;
    case "pause":
      a.paused = cmd.paused;
      a.pausedAt = cmd.paused ? new Date().toISOString() : null;
      what = cmd.paused ? "Todos os agentes pausados" : "Agentes retomados";
      break;
    case "routing":
      a.routing[cmd.topic] = cmd.agent;
      what = `${TOPIC_LABEL[cmd.topic].name} → ${AGENTS[cmd.agent].name}`;
      break;
    case "rule":
      a.rules[cmd.key] = cmd.value;
      what = `${cmd.key === "salesHold" ? "Vendas segura a conversa" : "Atendimento cobre agente desligado"}: ${cmd.value ? "ligado" : "desligado"}`;
      break;
    case "hours":
      if (cmd.start >= cmd.end) throw badRequest("O fim do expediente precisa ser depois do início.");
      if (!cmd.days.length) throw badRequest("Escolha pelo menos um dia de atendimento.");
      a.hours = { enabled: cmd.enabled, days: [...new Set(cmd.days)].sort(), start: cmd.start, end: cmd.end };
      what = `${cmd.enabled ? "Modo por horário ligado" : "Modo por horário desligado"} — ${cmd.start}–${cmd.end}`;
      break;
    case "tone":
      a.config[cmd.agent].tone = cmd.tone;
      what = `Tom de voz de ${AGENTS[cmd.agent].name}`;
      break;
    case "forbidden":
      a.config[cmd.agent].forbidden = [...new Set(cmd.list.map((x) => x.trim()).filter((x) => x.length >= 3))].slice(0, 20);
      what = `Frases proibidas de ${AGENTS[cmd.agent].name}`;
      break;
    case "limits": {
      const { type: _t, agent, ...patch } = cmd;
      void _t;
      a.config[agent].limits = { ...a.config[agent].limits, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
      what = `Limites de ${AGENTS[agent].name}`;
      break;
    }
    case "addExample":
      addExampleTo(a, cmd.agent, cmd.question, cmd.answer, "MANUAL");
      what = `Exemplo para ${AGENTS[cmd.agent].name}: ${cmd.question.slice(0, 60)}`;
      break;
    case "removeExample":
      a.config[cmd.agent].examples = a.config[cmd.agent].examples.filter((x) => x.id !== cmd.id);
      what = `Exemplo removido de ${AGENTS[cmd.agent].name}`;
      break;
    case "exampleFromCorrection": {
      const r = await correctionAsExample(ctx, a, cmd.messageId);
      what = `Correção virou exemplo de ${AGENTS[r].name}`;
      break;
    }
  }
  await save(ctx.orgId, a);
  await audit(prisma, ctx, `agente.${cmd.type}`, "Agentes", null, { alteracao: what });
  return { ok: true };
}

function addExampleTo(a: AgentsSettings, agent: AgentId, question: string, answer: string, origin: "MANUAL" | "CORRECAO") {
  const q = question.trim();
  const ans = answer.trim();
  if (q.length < 3) throw badRequest("Escreva a pergunta do cliente.");
  if (ans.length < 3) throw badRequest("Escreva a resposta.");
  const c = a.config[agent];
  if (c.examples.some((x) => normalize(x.question) === normalize(q))) throw badRequest("Já existe um exemplo para essa pergunta.");
  if (c.examples.length >= 50) throw badRequest("Limite de 50 exemplos por agente.");
  c.examples.unshift({ id: randomUUID(), question: q, answer: ans, origin, at: new Date().toISOString() });
}

/** Correção feita pela equipe (no Laboratório ou no Atendimento) vira exemplo: pergunta do cliente + texto corrigido. */
async function correctionAsExample(ctx: Ctx, a: AgentsSettings, messageId: string): Promise<AgentId> {
  const m = await prisma.message.findFirst({ where: { id: messageId, authorType: "AI", conversation: { organizationId: ctx.orgId } } });
  if (!m) throw notFound("Resposta");
  let meta: AgentMessageMeta & { review?: { status: string; suggested?: string } } = {};
  try {
    meta = JSON.parse(m.meta || "{}");
  } catch {}
  const fixed = meta.original ? m.content : meta.review?.status === "EDITED" ? meta.review.suggested : null;
  if (!fixed) throw badRequest("Esta resposta não tem correção.");
  const q = await prisma.message.findFirst({ where: { conversationId: m.conversationId, authorType: "CUSTOMER", createdAt: { lte: m.createdAt } }, orderBy: { createdAt: "desc" } });
  if (!q) throw badRequest("Não achei a pergunta do cliente.");
  const agent = meta.agent && CUSTOMER_AGENTS.includes(meta.agent) ? meta.agent : "ATENDIMENTO";
  addExampleTo(a, agent, q.content.slice(0, 300), fixed.slice(0, 1000), "CORRECAO");
  return agent;
}

/** Regras da IA usadas na tela dos agentes (palavras que chamam uma pessoa). */
export async function handoffKeywords(orgId: string) {
  const r = await getRules(orgId);
  return (r["ai.handoffKeywords"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}
