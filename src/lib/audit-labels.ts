/** Tradução dos eventos de auditoria para linguagem de quem usa o sistema. Os códigos continuam no banco. */

const ACTIONS: Record<string, string> = {
  "auth.login": "Entrou no sistema",
  "aprovacao.solicitar": "Pediu aprovação",
  "aprovacao.executar": "Aprovou e executou",
  "aprovacao.rejeitar": "Recusou a aprovação",
  "aprovacao.falhou": "Aprovou, mas a ação não foi executada (condições mudaram)",
  "campanha.criar": "Criou a campanha",
  "campanha.editar": "Editou a campanha",
  "campanha.solicitar_aprovacao": "Enviou a campanha para aprovação",
  "campanha.aprovar": "Aprovou a campanha",
  "campanha.rejeitar": "Recusou a campanha",
  "campanha.agendar": "Agendou a campanha",
  "campanha.envio_simulado": "Simulou o envio da campanha",
  "cliente.criar": "Cadastrou o cliente",
  "cliente.editar": "Atualizou o cadastro do cliente",
  "cliente.consentimento": "Alterou a permissão de marketing",
  "compra.criar": "Registrou a compra",
  "compra.receber": "Registrou o recebimento da compra",
  "configuracoes.atualizar": "Alterou as configurações",
  "conhecimento.criar": "Adicionou à base de conhecimento",
  "conhecimento.editar": "Editou a base de conhecimento",
  "conhecimento.desativar": "Desativou um artigo da base",
  "conversa.criar": "Abriu a conversa",
  "conversa.assumir": "Assumiu o atendimento",
  "conversa.devolver": "Devolveu a conversa à IA",
  "conversa.encerrar": "Encerrou a conversa",
  "conversa.responder": "Respondeu ao cliente",
  "conversa.vincular": "Identificou o cliente",
  "deposito.criar": "Cadastrou o depósito",
  "devolucao.registrar": "Registrou a devolução",
  "email.rascunho": "Criou o rascunho de e-mail",
  "email.editar": "Editou o e-mail",
  "email.solicitar_aprovacao": "Enviou o e-mail para aprovação",
  "email.aprovar": "Aprovou o e-mail",
  "email.rejeitar": "Recusou o e-mail",
  "email.agendar": "Agendou o e-mail",
  "email.envio_simulado": "Simulou o envio do e-mail",
  "email.enviar": "Enviou o e-mail",
  "email.falha_envio": "Tentou enviar o e-mail (falhou)",
  "campanha.enviar": "Enviou a campanha",
  "cliente.descadastro": "Cliente cancelou e-mails promocionais",
  "chat_publico.iniciar": "Visitante iniciou conversa no chat do site",
  "usuario.adicionar": "Adicionou pessoa à equipe",
  "usuario.redefinir_senha": "Gerou nova senha temporária",
  "usuario.desativar": "Desativou acesso",
  "usuario.reativar": "Reativou acesso",
  "usuario.trocar_senha": "Trocou a própria senha",
  "organizacao.criar": "Criou a organização",
  "privacidade.pedido": "Titular fez um pedido de privacidade",
  "privacidade.atualizar": "Atualizou um pedido de privacidade",
  "privacidade.exportar": "Exportou os dados de um cliente (LGPD)",
  "privacidade.anonimizar": "Anonimizou os dados de um cliente (LGPD)",
  "chat_publico.codigo_enviado": "Enviou código de confirmação ao visitante",
  "chat_publico.identidade_confirmada": "Visitante confirmou a identidade por código",
  "email.bloqueado": "Envio bloqueado (sem permissão de marketing)",
  "estoque.ajustar": "Ajustou o estoque",
  "estoque.transferir": "Transferiu estoque entre depósitos",
  "estoque.promocao_pedida": "Pediu promoção de produto parado",
  "estoque.promocao_ligada": "Ligou a promoção (preço mudou)",
  "estoque.promocao_encerrada": "Encerrou a promoção",
  "estoque.promocao_fim": "Promoção terminou na data marcada",
  "estoque.oferta_pedida": "Pediu oferta de produto parado",
  "estoque.oferta_enviada": "Enviou a oferta de produto parado",
  "fornecedor.criar": "Cadastrou o fornecedor",
  "fornecedor.pagamento": "Registrou pagamento ao fornecedor",
  "fornecedor.pagamento.correcao": "Corrigiu um pagamento ao fornecedor",
  "ia.assistente": "Assistente respondeu à equipe",
  "ia.responder": "IA respondeu ao cliente",
  "ia.encaminhar": "IA encaminhou para a equipe",
  "ia.bloqueio": "IA recusou um pedido fora das regras",
  "ia.injecao_detectada": "IA ignorou uma tentativa de mudar as regras",
  "ia.consulta": "IA consultou dados do cliente",
  "ia.avaliar": "Aprovou uma resposta da IA",
  "ia.corrigir": "Corrigiu uma resposta da IA",
  "ia.lacuna_resolvida": "Cadastrou a resposta de uma pergunta pendente",
  "ia.lacuna_ignorada": "Ignorou uma pergunta sem resposta da IA",
  "importacao.previa": "Pré-visualizou uma importação",
  "importacao.csv": "Importou planilha",
  "importacao.falhou": "Importação com erro",
  "oportunidade.criar": "Criou a oportunidade",
  "oportunidade.etapa": "Mudou a etapa da oportunidade",
  "orcamento.criar": "Criou o orçamento",
  "orcamento.converter": "Converteu o orçamento em pedido",
  "orcamento.estado": "Atualizou o orçamento",
  "pedido.criar": "Criou o pedido",
  "pedido.confirmar": "Confirmou a venda",
  "pedido.cancelar": "Cancelou o pedido",
  "pedido.desconto_aprovado": "Aplicou desconto aprovado",
  "pedido.recebimento": "Registrou recebimento do cliente",
  "pedido.recebimento_rastreamento": "Alterou o controle de recebimento",
  "pedido.status_entrega": "Atualizou a entrega",
  "piloto.medicao": "Registrou medição do piloto",
  "produto.criar": "Cadastrou o produto",
  "produto.editar": "Editou o produto",
  "regra.alterar": "Alterou uma regra da IA",
  "satisfacao.registrar": "Registrou a pesquisa de satisfação",
  "suporte.abrir": "Abriu a solicitação de suporte",
  "suporte.status": "Atualizou a solicitação de suporte",
  "tarefa.criar": "Criou a tarefa",
  "tarefa.status": "Atualizou a tarefa",
  "usuario.funcao": "Alterou o perfil de um usuário",
};

const ENTITIES: Record<string, string> = {
  Message: "Mensagem do atendimento",
  AI: "Assistente",
  ApprovalRequest: "Aprovação",
  Campaign: "Campanha",
  Conversation: "Conversa",
  Customer: "Cliente",
  EmailDraft: "E-mail",
  FollowUpTask: "Tarefa",
  ImportBatch: "Importação",
  KnowledgeEntry: "Base de conhecimento",
  Opportunity: "Oportunidade",
  Order: "Pedido",
  Organization: "Configurações",
  PilotMeasurement: "Piloto",
  Product: "Produto",
  Purchase: "Compra",
  Quote: "Orçamento",
  SupplierInstallment: "Parcela",
  Supplier: "Fornecedor",
  SupportTicket: "Suporte",
  User: "Usuário",
  Warehouse: "Depósito",
  AiRule: "Regra da IA",
};

const TOOLS: Record<string, string> = {
  searchProducts: "buscou produto e estoque",
  getOrderStatus: "consultou o status do pedido",
  searchKnowledge: "consultou a base de conhecimento",
  requestHumanHandoff: "encaminhou para a equipe",
  requestApproval: "pediu aprovação",
  listLowStock: "listou estoque baixo",
  listStagnantStock: "listou estoque parado",
  listSupplierDueRisks: "verificou parcelas de fornecedor",
  getStockIntelligence: "analisou indicadores do produto",
  getCustomerSummary: "resumiu o histórico do cliente",
  listPendingConversations: "listou atendimentos pendentes",
  createEmailDraft: "criou rascunho de e-mail",
  createFollowUpTask: "criou tarefa de acompanhamento",
  getCommercialPerformance: "consultou o desempenho das vendas",
  listInactiveCustomers: "listou clientes inativos",
  listPendingApprovals: "listou aprovações pendentes",
  listCostRecovery: "verificou a recuperação de custo",
  getCampaignAudience: "calculou o público de uma campanha",
};

export function describeAction(action: string): string {
  if (ACTIONS[action]) return ACTIONS[action];
  const tool = action.match(/^ia\.ferramenta\.(.+)$/);
  if (tool) return `IA ${TOOLS[tool[1]] ?? "usou uma ferramenta"}`;
  const [area, verb] = action.split(".");
  return `${(verb ?? area).replace(/_/g, " ")} (${area})`;
}

export function describeEntity(entityType: string): string {
  return ENTITIES[entityType] ?? entityType;
}

const MONEY_KEY = /^(total|valor|desconto|receitaRevertida|preco|precoNovo|precoAntigo|custo)$|Cents$/;
const HIDDEN_KEY = /(^id$|Id$|^ids$|hash|token|senha|password)/i;
const brl = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

/** Detalhes do evento em texto legível ("motivo: Cliente desistiu; total: R$ 599,80"). */
export function describeMetadata(raw: string | null | undefined): string {
  if (!raw || raw === "{}") return "";
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(obj)
      .filter(([k, v]) => v !== null && v !== undefined && v !== "" && !HIDDEN_KEY.test(k))
      .map(([k, v]) => {
        const label = k.replace(/Cents$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
        const value =
          typeof v === "number" && MONEY_KEY.test(k)
            ? brl(v)
            : typeof v === "boolean"
              ? v
                ? "sim"
                : "não"
              : Array.isArray(v)
                ? v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ")
                : typeof v === "object"
                  ? JSON.stringify(v)
                  : String(v);
        return `${label}: ${value}`;
      })
      .join("; ");
  } catch {
    return raw;
  }
}
