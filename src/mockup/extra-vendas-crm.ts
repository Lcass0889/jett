/** Mutações adicionais do mockup para Vendas e CRM (pipeline de oportunidades). */
import { OPPORTUNITY_STAGES, OPPORTUNITY_STAGE_LABEL } from "@/lib/constants";
import { formatBRL } from "@/lib/money";
import type { MockState } from "./types";
import { MockError, audit, customerName, nowIso, uid } from "./logic";

export function moveOpportunity(s: MockState, id: string, stage: string) {
  const op = s.opportunities.find((o) => o.id === id);
  if (!op) throw new MockError("Oportunidade não encontrada.");
  if (!(OPPORTUNITY_STAGES as readonly string[]).includes(stage)) throw new MockError("Estágio inválido.");
  if (op.stage === stage) return;
  const from = op.stage;
  op.stage = stage;
  audit(s, "oportunidade.estagio", `Oportunidade ${op.title}`, `${OPPORTUNITY_STAGE_LABEL[from]} → ${OPPORTUNITY_STAGE_LABEL[stage]}`);
}

export function createOpportunity(s: MockState, i: { customerId: string; title: string; estimatedValueCents: number }) {
  if (!s.customers.some((c) => c.id === i.customerId)) throw new MockError("Selecione o cliente.");
  if (i.title.trim().length < 3) throw new MockError("Informe o título da oportunidade.");
  if (!Number.isInteger(i.estimatedValueCents) || i.estimatedValueCents < 0) throw new MockError("Valor estimado inválido.");
  const op = { id: uid("opo"), customerId: i.customerId, title: i.title.trim(), stage: "NOVO", estimatedValueCents: i.estimatedValueCents, relatedOrderId: null, createdAt: nowIso() };
  s.opportunities.unshift(op);
  audit(s, "oportunidade.criar", `Oportunidade ${op.title}`, `${customerName(s, i.customerId)} — ${formatBRL(i.estimatedValueCents)}`);
  return op;
}

export function setOrderReceiptTracking(s: MockState, orderId: string, tracking: "TRACKED" | "UNKNOWN") {
  const o = s.orders.find((x) => x.id === orderId);
  if (!o) throw new MockError("Pedido não encontrado.");
  if (o.receiptTracking === tracking) return;
  if (tracking === "UNKNOWN" && o.receipts.length) throw new MockError("Pedido já tem recebimentos registrados.");
  o.receiptTracking = tracking;
  audit(s, "pedido.recebimento_rastreio", `Pedido #${o.number}`, tracking === "UNKNOWN" ? "Recebimento marcado como desconhecido" : "Recebimento passa a ser registrado");
}
