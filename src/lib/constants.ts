/** Rótulos e enumerações compartilhadas (valores persistidos são as chaves). */

export const ROLES = ["ADMIN", "GESTOR", "OPERADOR"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Administrador", GESTOR: "Gestor", OPERADOR: "Operador/vendedor" };

export const CHANNELS = ["LOJA_FISICA", "LOJA_VIRTUAL", "WHATSAPP", "TELEFONE", "B2B", "OUTROS"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  LOJA_FISICA: "Loja física",
  LOJA_VIRTUAL: "Loja virtual",
  WHATSAPP: "WhatsApp",
  TELEFONE: "Telefone",
  B2B: "B2B",
  OUTROS: "Outros",
};

export const CONVERSATION_CHANNELS = ["CHAT_SITE", "WHATSAPP", "EMAIL", "TELEFONE", "LOJA_FISICA", "INTERNO"] as const;
export const CONVERSATION_CHANNEL_LABEL: Record<string, string> = {
  CHAT_SITE: "Chat do site",
  WHATSAPP: "WhatsApp (registro local)",
  EMAIL: "E-mail (registro local)",
  TELEFONE: "Telefone (registro)",
  LOJA_FISICA: "Loja física (registro)",
  INTERNO: "Interno",
};

export const ORDER_STATUS_LABEL: Record<string, string> = { DRAFT: "Rascunho", CONFIRMED: "Confirmada", CANCELLED: "Cancelada" };

export const FULFILLMENT = ["AGUARDANDO_PREPARACAO", "EM_PREPARACAO", "ENVIADO", "CONCLUIDO", "NAO_APLICAVEL"] as const;
export type Fulfillment = (typeof FULFILLMENT)[number];
export const FULFILLMENT_LABEL: Record<string, string> = {
  AGUARDANDO_PREPARACAO: "Aguardando preparação",
  EM_PREPARACAO: "Em preparação",
  ENVIADO: "Enviado / em execução",
  CONCLUIDO: "Entregue / concluído",
  NAO_APLICAVEL: "Não aplicável",
};

export const PAYMENT_METHODS = ["PIX", "CARTAO_CREDITO", "CARTAO_DEBITO", "DINHEIRO", "BOLETO", "PRAZO", "OUTRO"] as const;
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  PIX: "Pix",
  CARTAO_CREDITO: "Cartão de crédito",
  CARTAO_DEBITO: "Cartão de débito",
  DINHEIRO: "Dinheiro",
  BOLETO: "Boleto",
  PRAZO: "A prazo",
  OUTRO: "Outro",
};

export const CONVERSATION_STATUS_LABEL: Record<string, string> = {
  AI: "Com IA",
  WAITING_HUMAN: "Aguardando humano",
  HUMAN: "Com atendente",
  RESOLVED: "Resolvida",
};

export const TICKET_TYPES = ["TROCA", "DEVOLUCAO", "RECLAMACAO", "SUPORTE"] as const;
export const TICKET_TYPE_LABEL: Record<string, string> = { TROCA: "Troca", DEVOLUCAO: "Devolução", RECLAMACAO: "Reclamação", SUPORTE: "Suporte" };
export const TICKET_STATUS = ["ABERTA", "EM_ANALISE", "ENCERRADA"] as const;
export const TICKET_STATUS_LABEL: Record<string, string> = { ABERTA: "Aberta", EM_ANALISE: "Em análise", ENCERRADA: "Encerrada" };

export const TASK_STATUS_LABEL: Record<string, string> = { ABERTA: "Aberta", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };

export const OPPORTUNITY_STAGES = ["NOVO", "NEGOCIACAO", "GANHO", "PERDIDO"] as const;
export const OPPORTUNITY_STAGE_LABEL: Record<string, string> = { NOVO: "Novo", NEGOCIACAO: "Em negociação", GANHO: "Ganho", PERDIDO: "Perdido" };

export const QUOTE_STATE_LABEL: Record<string, string> = {
  RASCUNHO: "Rascunho",
  ENVIADO: "Enviado",
  ACEITO: "Aceito",
  RECUSADO: "Recusado",
  EXPIRADO: "Expirado",
  CONVERTIDO: "Convertido em pedido",
};

export const EMAIL_TYPES = [
  "CONFIRMACAO_COMPRA",
  "ATUALIZACAO_PEDIDO",
  "PESQUISA_SATISFACAO",
  "REATIVACAO",
  "OFERTA_PERSONALIZADA",
  "ACOMPANHAMENTO",
  "CAMPANHA",
  "OUTRO",
] as const;
export type EmailType = (typeof EMAIL_TYPES)[number];
export const EMAIL_TYPE_LABEL: Record<string, string> = {
  CONFIRMACAO_COMPRA: "Confirmação de compra",
  ATUALIZACAO_PEDIDO: "Atualização de pedido",
  PESQUISA_SATISFACAO: "Pesquisa de satisfação",
  REATIVACAO: "Reativação",
  OFERTA_PERSONALIZADA: "Oferta personalizada",
  ACOMPANHAMENTO: "Acompanhamento",
  CAMPANHA: "Campanha",
  OUTRO: "Outro",
};
/** Tipos promocionais exigem permissão de marketing do destinatário. */
export const MARKETING_EMAIL_TYPES: ReadonlySet<string> = new Set(["REATIVACAO", "OFERTA_PERSONALIZADA", "CAMPANHA"]);

export const EMAIL_STATE_LABEL: Record<string, string> = {
  RASCUNHO: "Rascunho",
  AGUARDANDO_APROVACAO: "Aguardando aprovação",
  APROVADO: "Aprovado",
  REJEITADO: "Rejeitado",
  AGENDADO: "Agendado",
  ENVIADO: "Enviado",
  ENVIANDO: "Enviando",
  ENVIADO_SIMULADO: "Envio simulado", // usado só pelo mockup
};

export const CAMPAIGN_STATE_LABEL: Record<string, string> = {
  RASCUNHO: "Rascunho",
  AGUARDANDO_APROVACAO: "Aguardando aprovação",
  APROVADA: "Aprovada",
  AGENDADA: "Agendada",
  ENVIADA: "Enviada",
  ENVIANDO: "Enviando",
  ENVIADA_SIMULADA: "Envio simulado", // usado só pelo mockup
  REJEITADA: "Rejeitada",
  CANCELADA: "Cancelada",
};

export const APPROVAL_TYPE_LABEL: Record<string, string> = {
  DESCONTO_EXCECIONAL: "Desconto excepcional",
  ENVIO_EMAIL: "Envio de e-mail",
  ENVIO_CAMPANHA: "Envio de campanha",
  AJUSTE_ESTOQUE: "Ajuste de estoque",
  DEVOLUCAO: "Devolução",
  RESPOSTA_RASCUNHO: "Resposta em rascunho",
  RASCUNHO_FORNECEDOR: "Item antigo (agente de fornecedores removido)",
  ENCAMINHADO_HUMANO: "Encaminhado para pessoa",
  TROCA_DEVOLUCAO: "Troca / devolução / reembolso",
  PROMOCAO_ESTOQUE: "Promoção de produto parado",
  OFERTA_PARADO: "Oferta de produto parado",
};
export const APPROVAL_STATE_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  APROVADA: "Aprovada",
  REJEITADA: "Rejeitada",
  EXECUTADA: "Executada",
  FALHOU: "Não executada (condições mudaram)",
};

export const MOVEMENT_TYPE_LABEL: Record<string, string> = {
  PURCHASE_RECEIPT: "Entrada (compra)",
  SALE: "Saída (venda)",
  SALE_REVERSAL: "Reversão de venda",
  ADJUSTMENT_IN: "Ajuste (entrada)",
  ADJUSTMENT_OUT: "Ajuste (saída)",
  RETURN: "Devolução ao estoque",
  TRANSFER_OUT: "Transferência (saída)",
  TRANSFER_IN: "Transferência (entrada)",
  LEGACY: "Saldo legado",
  IMPORT: "Importação",
};

export const SUPPLIER_STATUS_LABEL: Record<string, string> = {
  PAGO: "Pago",
  PARCIAL: "Parcial",
  A_VENCER: "A vencer",
  VENCIDO: "Vencido",
  DESCONHECIDO: "Sem dados",
  DIVERGENTE: "Divergente (conciliar)",
  NAO_APLICAVEL: "Não se aplica",
};

export const FINANCIAL_STATUS_LABEL: Record<string, string> = {
  RECUPERADO: "Recuperado",
  PARCIAL: "Parcial",
  NAO_RECUPERADO: "Não recuperado",
  NAO_MENSURADO: "Não mensurado",
  ND: "N/D",
};

export const DUE_RISK_LABEL: Record<string, string> = {
  SEM_PARCELA: "Sem parcela em aberto",
  OK: "Giro antes do vencimento",
  GIRO_APOS_VENCIMENTO: "Giro posterior ao vencimento",
  SEM_PREVISAO: "Sem previsão de giro",
  VENCIDO: "Parcela vencida",
};

export const CASH_RISK_LABEL: Record<string, string> = {
  INDETERMINADO: "Indeterminado",
  COBERTO_PROJETADO: "Coberto (projeção)",
  DEFICIT_PROJETADO: "Déficit projetado",
  NAO_APLICAVEL: "Não se aplica",
};

export const LOT_SOURCE_LABEL: Record<string, string> = {
  PURCHASE: "Compra",
  LEGACY: "Legado (não identificado)",
  ADJUSTMENT: "Ajuste",
  RETURN: "Devolução",
  TRANSFER: "Transferência",
  IMPORT: "Importação",
};

export const FLAG_LABEL: Record<string, string> = {
  PARADO_IDADE: "Parado por idade",
  PARADO_SEM_VENDA: "Sem venda no limite",
  PAGO_PARADO: "Pago e parado",
  ANTIGO_ALTO_VALOR: "Lote antigo de alto valor",
  GIRO_APOS_VENCIMENTO: "Giro após vencimento",
  PARCELA_VENCIDA: "Parcela vencida",
  EXCESSO_COBERTURA: "Excesso de cobertura",
  DADOS_FALTANTES: "Dados faltantes",
  REPOSICAO: "Reposição de mais vendido",
  ESTOQUE_BAIXO: "Estoque baixo",
  HISTORICO_INCOMPLETO: "Histórico incompleto",
  RUPTURA: "Ruptura (sem saldo com demanda)",
};

export const PRIORITY_GROUP_LABEL: Record<number, string> = {
  1: "Mercadoria paga e parada",
  2: "Lote antigo com alto valor",
  3: "Sem giro e parcela próxima/vencida",
  4: "Excesso de cobertura",
  5: "Dados faltantes",
  6: "Reposição dos mais vendidos",
};

export const PRIVACY_TYPE_LABEL: Record<string, string> = {
  ACESSO: "Acesso aos dados",
  CORRECAO: "Correção",
  EXCLUSAO: "Exclusão",
  REVOGAR_MARKETING: "Parar marketing",
  OUTRO: "Outro",
};

export const PRIVACY_STATUS_LABEL: Record<string, string> = { ABERTO: "Aberto", EM_ANDAMENTO: "Em andamento", CONCLUIDO: "Concluído", RECUSADO: "Recusado" };
