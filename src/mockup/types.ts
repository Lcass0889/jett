/** Tipos do mockup funcional (estado no navegador). Espelham, de forma simplificada, o modelo de dados do MVP. */
import type { DateKey } from "@/lib/dates";
import type { MReal } from "./extra-real";

export type MRole = "ADMIN" | "GESTOR" | "OPERADOR";

export type MUser = { id: string; name: string; email: string; role: MRole };

export type MProduct = {
  id: string;
  sku: string;
  name: string;
  baseName: string | null;
  variant: string | null;
  category: string;
  description: string;
  priceCents: number;
  tracksStock: boolean;
  quantity: number;
  minQuantity: number;
  active: boolean;
};

export type MWarehouse = { id: string; name: string };
export type MSupplier = { id: string; name: string; contact?: string };

export type MLot = {
  id: string;
  productId: string;
  warehouseId: string;
  purchaseId: string | null;
  purchaseItemId: string | null;
  receivedAt: DateKey | null;
  createdAt: DateKey;
  quantityReceived: number;
  quantityRemaining: number;
  quantityTransferredOut: number;
  unitCostCents: number | null;
  sourceType: "PURCHASE" | "LEGACY" | "ADJUSTMENT" | "RETURN" | "TRANSFER" | "IMPORT";
};

export type MInstallment = { id: string; number: number; dueDate: DateKey; amountCents: number; purchaseItemId: string | null; payments: { id: string; paidAt: DateKey; amountCents: number; note?: string }[] };

export type MPurchase = {
  id: string;
  reference: string;
  supplierId: string;
  warehouseId: string;
  orderedAt: DateKey;
  receivedAt: DateKey | null;
  items: { id: string; productId: string; quantity: number; unitCostCents: number }[];
  installments: MInstallment[];
};

export type MMovement = {
  id: string;
  productId: string;
  lotId: string | null;
  warehouseId: string | null;
  type: string;
  quantityDelta: number;
  reason: string;
  actor: string;
  at: string; // ISO
  orderId?: string;
};

export type MCustomer = {
  id: string;
  name: string;
  type: "PF" | "PJ";
  companyName?: string;
  email: string | null;
  phone: string | null;
  preferredChannel: string;
  marketingAllowed: boolean;
  manualTags: string[];
  createdAt: DateKey;
  notes?: string;
};

export type MAllocation = { id: string; lotId: string; quantity: number; unitCostCents: number | null; netRevenueCents: number; returnedQuantity: number; returnedRevenueCents: number; reversed: boolean };

export type MOrderItem = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  totalCents: number;
  tracksStock: boolean;
  returnedQuantity: number;
  allocations: MAllocation[];
};

export type MOrder = {
  id: string;
  number: number;
  customerId: string | null;
  channel: string;
  status: "DRAFT" | "CONFIRMED" | "CANCELLED";
  fulfillment: string;
  paymentMethod: string;
  receiptTracking: "TRACKED" | "UNKNOWN";
  warehouseId: string;
  items: MOrderItem[];
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  receipts: { id: string; at: DateKey; amountCents: number; note?: string }[];
  receivables: { dueDate: DateKey; amountCents: number }[];
  history: { at: string; from: string | null; to: string; by: string; note?: string }[];
  campaignId?: string | null;
  createdAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdBy: string;
};

export type MQuote = {
  id: string;
  number: number;
  customerId: string;
  state: string;
  items: { productId: string; sku: string; name: string; quantity: number; unitPriceCents: number }[];
  totalCents: number;
  expirationDate: DateKey;
  convertedOrderId: string | null;
  createdAt: string;
};

export type MOpportunity = { id: string; customerId: string; title: string; stage: string; estimatedValueCents: number; relatedOrderId: string | null; createdAt: string };

/** Avaliação da equipe sobre uma resposta da IA. "EDITED" guarda como deveria ter sido (a mensagem enviada não muda). */
export type MReview = { status: "OK" | "EDITED"; by: string; at: string; suggested?: string };
export type MMessage = {
  id: string;
  author: "CUSTOMER" | "AI" | "AGENT" | "SYSTEM";
  authorName?: string;
  content: string;
  at: string;
  sources?: { type: string; label: string; href?: string }[];
  intent?: string;
  /** Por que a IA respondeu assim: motivo e o que faltou no cadastro. */
  why?: { reason: string; missing?: string[]; injection?: boolean };
  review?: MReview;
  /** Mensagem do cliente: tentativa de mudar as regras por texto (ignorada). */
  flags?: "INJECAO"[];
  /** Laboratório de agentes: quem respondeu, de quem a conversa veio e por que foi para esse agente. */
  agent?: MAgentId;
  transferredFrom?: MAgentId;
  route?: string;
  /** Resposta em modo rascunho: não foi enviada ao cliente até a aprovação. */
  draft?: "PENDENTE" | "APROVADA" | "REJEITADA";
  /** Texto original do agente quando a equipe publicou uma versão corrigida. */
  original?: string;
};

// ------------------------------------------------------------------ agentes (demonstração)

export type MAgentId = "VENDAS" | "ATENDIMENTO" | "POS_VENDA";
/** AUTO: envia; RASCUNHO: espera aprovação; HUMANO: passa direto para uma pessoa da loja. */
export type MAgentMode = "AUTO" | "RASCUNHO" | "HUMANO";

/** Conversa do Laboratório de testes: um cliente simulado falando com os agentes. Não entra nos indicadores. */
export type MLabConversation = MConversation & {
  lab: {
    customerName: string;
    agent: MAgentId | null;
    /** Pós-venda pediu número e e-mail do pedido e espera a resposta. */
    awaitingOrder: boolean;
    orderNumber: number | null;
    orderEmail: string | null;
    orderAttempts: number;
    lastProductId: string | null;
    unknownCount: number;
  };
};

/** Assuntos que a loja distribui entre os agentes (aba "Assuntos e horário"). */
export type MTopic = "PRODUTO" | "ENTREGA" | "PAGAMENTO" | "HORARIO" | "COMPRA" | "DESCONTO" | "PEDIDO" | "TROCA" | "OUTROS";

/** Exemplo de boa resposta: quando o cliente pergunta algo parecido, o agente usa esta resposta. */
export type MAgentExample = { id: string; question: string; answer: string; origin: "MANUAL" | "CORRECAO"; at: string };

export type MAgentConfig = {
  on: boolean;
  mode: MAgentMode;
  /** Modo fora do horário de atendimento da loja (null = o mesmo de sempre). */
  outMode: MAgentMode | null;
  /** Tom de voz (usado pela IA real; na demonstração as respostas seguem modelos fixos). */
  tone: string;
  /** Frases que o agente nunca deve usar: se aparecerem, a resposta vai para aprovação. */
  forbidden: string[];
  examples: MAgentExample[];
  limits: {
    /** Vendas: desconto que pode oferecer sozinho (0 = nenhum) e em que condição. */
    discountPct: number;
    discountCondition: string;
    /** Atendimento: quantas vezes pede detalhes antes de passar para uma pessoa. */
    unknownAttempts: number;
    /** Pós-venda: tentativas de número + e-mail antes de passar para uma pessoa. */
    orderAttempts: number;
    /** Pós-venda: pode informar o prazo de troca (a decisão continua sendo da equipe). */
    tellExchangePolicy: boolean;
  };
};

export type MAgents = {
  config: Record<MAgentId, MAgentConfig>;
  /** Pausar todos: nenhum agente responde; tudo vai para a equipe. */
  paused: boolean;
  pausedAt: string | null;
  routing: Record<MTopic, MAgentId>;
  rules: { salesHold: boolean; fallback: boolean };
  /** Horário de atendimento da loja (para o modo fora do horário). Dias: 0 = domingo. */
  hours: { enabled: boolean; days: number[]; start: string; end: string };
  /** Laboratório: testar como se fosse agora, dentro ou fora do horário. */
  simulate: "AGORA" | "DENTRO" | "FORA";
  lab: MLabConversation[];
  activeLabId: string | null;
  /** Interesses de compra registrados pelo agente de Vendas (oportunidade, não venda). */
  interests: { id: string; labId: string; productId: string; at: string; state: "ABERTA" | "VENDIDA" | "NAO_CONVERTEU" }[];
  seq: number;
};

/** Pergunta de cliente que a IA não soube responder (lacuna na base de conhecimento). */
export type MGap = { id: string; question: string; conversationId: string; at: string; status: "ABERTA" | "RESOLVIDA" | "IGNORADA" };

export type MConversation = {
  id: string;
  customerId: string | null;
  channel: string;
  status: "AI" | "WAITING_HUMAN" | "HUMAN" | "RESOLVED";
  subject: string;
  assignedTo: string | null;
  handoffReason: string | null;
  resolutionMode: "AI_ONLY" | "HUMAN" | null;
  verified: boolean;
  messages: MMessage[];
  createdAt: string;
  updatedAt: string;
  /** Contato digitado pelo visitante no chat do site (sem verificação). */
  contact?: { name: string; email: string | null; phone: string | null; consentAt: string };
  /** Cliente criado nesta própria conversa pelo cadastro automático. */
  autoRegistered?: boolean;
};

export type MTicket = { id: string; number: number; customerId: string; orderId: string | null; type: string; status: string; description: string; resolution?: string; createdAt: string; history: { at: string; text: string; by: string }[] };

export type MTask = { id: string; customerId: string; orderId: string | null; title: string; dueAt: DateKey; status: "ABERTA" | "CONCLUIDA" | "CANCELADA"; assignedTo: string; eventKey?: string; createdAt: string };

export type MSatisfaction = { id: string; customerId: string; orderId: string; score: number; comment: string; source: "MANUAL" | "SIMULADO"; createdAt: string };

export type MEmail = {
  id: string;
  customerId: string | null;
  orderId: string | null;
  campaignId: string | null;
  type: string;
  marketing: boolean;
  toEmail: string | null;
  subject: string;
  body: string;
  state: "RASCUNHO" | "AGUARDANDO_APROVACAO" | "APROVADO" | "REJEITADO" | "AGENDADO" | "ENVIADO_SIMULADO";
  version: number;
  approvedVersion: number | null;
  approvedBy: string | null;
  scheduledAt: string | null;
  sentAt: string | null;
  rejectionReason?: string;
  createdByAi: boolean;
  eventKey?: string;
  createdAt: string;
  updatedAt: string;
};

export type MCampaign = {
  id: string;
  name: string;
  productId: string | null;
  segment: { type: "INTERESSE_PRODUTO" | "INATIVOS" | "TAG" | "TODOS_COM_PERMISSAO"; productId?: string; tag?: string; days?: number };
  subject: string;
  body: string;
  discountNote: string;
  state: "RASCUNHO" | "AGUARDANDO_APROVACAO" | "APROVADA" | "AGENDADA" | "ENVIADA_SIMULADA" | "REJEITADA" | "CANCELADA";
  version: number;
  approvedVersion: number | null;
  approvedBy: string | null;
  scheduledAt: string | null;
  sentAt: string | null;
  recipients: { customerId: string; state: "ENVIADO_SIMULADO" | "BLOQUEADO"; reason?: string; attributedOrderId?: string }[];
  createdAt: string;
};

export type MApproval = {
  id: string;
  actionType: string;
  summary: string;
  payload: Record<string, unknown>;
  version: number;
  requestedBy: string;
  requestedByType: "USER" | "AI";
  reviewedBy: string | null;
  state: "PENDENTE" | "APROVADA" | "REJEITADA" | "EXECUTADA" | "FALHOU";
  reason: string;
  result?: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type MAudit = { id: string; at: string; actorType: "USER" | "AI" | "SYSTEM" | "CUSTOMER"; actor: string; action: string; entity: string; detail: string };

export type MNotification = { id: string; title: string; body?: string; href?: string; at: string; read: boolean; type: string };

export type MKnowledge = { id: string; title: string; content: string; keywords: string; active: boolean; updatedAt: string };

export type MPilot = { id: string; taskName: string; condition: "ANTES" | "DEPOIS"; durationSec: number; errors: number; source: "PILOTO" | "DEMONSTRATIVO"; createdAt: string };

export type MockState = {
  version: number;
  seededAt: DateKey;
  org: { name: string; timezone: string; dataMode: "DEMO" };
  currentUserId: string;
  /** Demonstração começa na tela de entrar; "Sair" volta para ela. */
  signedOut?: boolean;
  users: MUser[];
  settings: {
    inventory: { salesWindowDays: number; stagnantAgeDays: number; noSaleDays: number; excessCoverageDays: number; highValueLotCents: number; dueSoonDays: number };
    crm: { newCustomerDays: number; recurringMinOrders: number; inactiveDays: number; vipMinTotalCents: number };
    company: { displayName: string; segment: string; email: string; phone: string; businessHours: string };
    referenceDate: DateKey | null;
  };
  rules: Record<string, string>;
  products: MProduct[];
  warehouses: MWarehouse[];
  suppliers: MSupplier[];
  lots: MLot[];
  purchases: MPurchase[];
  movements: MMovement[];
  customers: MCustomer[];
  orders: MOrder[];
  quotes: MQuote[];
  opportunities: MOpportunity[];
  conversations: MConversation[];
  tickets: MTicket[];
  tasks: MTask[];
  satisfaction: MSatisfaction[];
  emails: MEmail[];
  campaigns: MCampaign[];
  approvals: MApproval[];
  audit: MAudit[];
  notifications: MNotification[];
  knowledge: MKnowledge[];
  pilot: MPilot[];
  counters: Record<string, number>;
  /** Uso real (convites, integrações, chat público, LGPD) — criado sob demanda. */
  real?: MReal;
  /** Perguntas que a IA não soube responder — criado sob demanda. */
  gaps?: MGap[];
  /** Agentes e Laboratório de testes — criado sob demanda. */
  agents?: MAgents;
  /** Assinatura do Jett (plano, teste grátis, faturas) — criado sob demanda. */
  billing?: import("./billing").MBilling;
  /** Painel de administração do Jett (lojas fictícias, configurações) — criado sob demanda. */
  adminPanel?: import("./admin").MAdminPanel;
  /** Conexão com a loja virtual (Nuvemshop, Shopify, WooCommerce etc.) — criado ao conectar. */
  storeLink?: import("./extra-loja").MStoreLink;
};
