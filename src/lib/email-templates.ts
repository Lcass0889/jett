/** Modelos reutilizáveis do MailX. Placeholders: {{cliente}}, {{pedido}}, {{itens}}, {{total}}, {{status}}, {{empresa}}, {{produto}}. */
export const EMAIL_TEMPLATES: Record<string, { name: string; subject: string; body: string; marketing: boolean }> = {
  CONFIRMACAO_COMPRA: {
    name: "Confirmação de compra",
    marketing: false,
    subject: "Recebemos seu pedido #{{pedido}}",
    body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} foi confirmado.\n\nItens:\n{{itens}}\n\nTotal: {{total}}\n\nAvisaremos sobre cada atualização. Obrigado por comprar com a {{empresa}}.",
  },
  ATUALIZACAO_PEDIDO: {
    name: "Atualização de pedido",
    marketing: false,
    subject: "Atualização do pedido #{{pedido}}",
    body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} está com status: {{status}}.\n\nQualquer dúvida, responda este e-mail.\n\nEquipe {{empresa}}",
  },
  PESQUISA_SATISFACAO: {
    name: "Pesquisa de satisfação",
    marketing: false,
    subject: "Como foi sua experiência com o pedido #{{pedido}}?",
    body: "Olá, {{cliente}}!\n\nSeu pedido #{{pedido}} foi concluído. Pode nos dar uma nota de 1 a 5 e contar como foi?\n\nSua opinião nos ajuda a melhorar.\n\nEquipe {{empresa}}",
  },
  REATIVACAO: {
    name: "Reativação",
    marketing: true,
    subject: "{{cliente}}, temos novidades para você",
    body: "Olá, {{cliente}}!\n\nFaz um tempo desde sua última compra. Separamos algumas novidades que combinam com o que você já levou.\n\nEquipe {{empresa}}\n\nPara não receber mais ofertas, responda com SAIR.",
  },
  OFERTA_PERSONALIZADA: {
    name: "Oferta personalizada",
    marketing: true,
    subject: "Uma sugestão para você, {{cliente}}",
    body: "Olá, {{cliente}}!\n\nCom base nas suas compras, achamos que você vai gostar de {{produto}}.\n\nEquipe {{empresa}}\n\nPara não receber mais ofertas, responda com SAIR.",
  },
  ACOMPANHAMENTO: {
    name: "Acompanhamento pós-venda",
    marketing: false,
    subject: "Tudo certo com seu pedido #{{pedido}}?",
    body: "Olá, {{cliente}}!\n\nQueremos saber se está tudo certo com o pedido #{{pedido}}. Se precisar de ajuda com uso, troca ou dúvidas, é só responder.\n\nEquipe {{empresa}}",
  },
};

export function fillTemplate(text: string, vars: Record<string, string>) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
}
