/**
 * Central de automações (Agentes › Automações): catálogo, textos sugeridos e regras que valem na tela e no servidor.
 *
 * - Avisos para a equipe: falha com a loja virtual, resumo do dia, estoque acabando e produto empacado.
 * - Mensagens para clientes: Pix/boleto não pago, carrinho abandonado em sequência, boas-vindas e parcela a receber.
 *   Cada uma fica desligada, em "rascunho para aprovar" (cada mensagem passa por Aprovações) ou "automática com texto
 *   aprovado" (a gestão aprova o texto uma vez; desconto e cupom nunca entram nesse modo).
 */

export type AutoId = "SYNC_FALHA" | "RESUMO_DIARIO" | "ESTOQUE_ACABANDO" | "ESTOQUE_PARADO" | "PIX_PENDENTE" | "CARRINHO" | "BOAS_VINDAS" | "PARCELA";
export type AutoMode = "DESLIGADA" | "LIGADA" | "RASCUNHO" | "REGRA";
export type AutoStep = { subject: string; body: string };
export type AutoConfig = { mode: AutoMode; steps: AutoStep[]; approvedAt: string | null; approvedBy: string | null; param: number };
export type AutoOutcome = "ENVIADO" | "AGENDADO" | "RASCUNHO" | "ALERTA" | "RESOLVIDO" | "IGNORADO";

export type AutoMeta = {
  name: string;
  /** Para quem vai: a equipe da loja ou o cliente. */
  audience: "EQUIPE" | "CLIENTE";
  when: string;
  does: string;
  why: string;
  modes: AutoMode[];
  /** Momento de cada mensagem da sequência (o índice segue `steps`). */
  stepWhen: string[];
  /** Mensagens que vão sempre como rascunho para aprovar, mesmo no modo automático. */
  alwaysDraft?: number[];
  /** Precisa de permissão para receber novidades (LGPD). */
  needsConsent: boolean;
  param?: { label: string; options: { value: number; label: string }[] };
  depends?: string;
};

export const AUTO_ORDER: AutoId[] = ["SYNC_FALHA", "RESUMO_DIARIO", "ESTOQUE_ACABANDO", "ESTOQUE_PARADO", "PIX_PENDENTE", "CARRINHO", "BOAS_VINDAS", "PARCELA"];

export const AUTO_META: Record<AutoId, AutoMeta> = {
  SYNC_FALHA: {
    name: "Aviso de falha com a loja virtual",
    audience: "EQUIPE",
    when: "Um pedido, cancelamento ou saldo de estoque não passa entre a loja virtual e o Jett, ou a loja para de responder.",
    does: "Mostra o problema no painel “Para hoje” e aqui, avisa no sino e manda um e-mail para a gestão, com o que falhou e o botão “Tentar de novo”.",
    why: "Sincronização que falha em silêncio é a reclamação mais comum contra sistemas de gestão: estoque errado na loja e pedido que não entrou.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Avisar quando a loja ficar sem responder por", options: [2, 6, 12].map((h) => ({ value: h, label: `${h} horas` })) },
  },
  RESUMO_DIARIO: {
    name: "Resumo do dia para o dono",
    audience: "EQUIPE",
    when: "Todo dia de manhã, no horário escolhido.",
    does: "Um e-mail com as vendas de ontem, o que vence hoje, contas de fornecedor dos próximos 3 dias, produtos acabando, dinheiro parado no estoque e o que espera a equipe.",
    why: "Quem tem loja gasta cerca de 11 horas por semana com controle financeiro e papelada. O resumo junta tudo num lugar só.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Horário do envio", options: [7, 8, 9].map((h) => ({ value: h, label: `${h}h` })) },
  },
  ESTOQUE_ACABANDO: {
    name: "Aviso antes do estoque acabar",
    audience: "EQUIPE",
    when: "Um produto vai acabar antes de uma nova compra conseguir chegar, contando a venda por dia, o tempo que suas compras levam para chegar e uma folga.",
    does: "Na hora, só o urgente: o que acabou e vende, ou o que vai faltar mesmo comprando hoje. Cada produto é avisado uma vez por episódio. O resto vai no resumo do dia, com as novidades no topo. Nos primeiros 14 dias da loja, nada sai na hora (modo aprendizado). Quem decide e faz a compra é você; o Jett não fala com ninguém.",
    why: "Produto que falta é venda perdida e cliente que vai comprar no concorrente. Avisar só quando já acabou é tarde: a compra ainda leva dias para chegar.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Folga de segurança além do tempo de chegada", options: [3, 7, 14].map((d) => ({ value: d, label: `${d} dias` })) },
  },
  ESTOQUE_PARADO: {
    name: "Aviso de produto empacado",
    audience: "EQUIPE",
    when: "Um produto passa do tempo escolhido sem vender, com dinheiro parado no estoque.",
    does: "Toda segunda de manhã, manda a lista dos empacados com o valor parado e uma sugestão para cada um: promoção, kit, oferta a quem compra parecido ou mudar o destaque. Nada muda sem aprovação.",
    why: "Produto parado prende o dinheiro que pagaria a próxima compra. Quanto antes a loja age, menor o desconto necessário para vender.",
    modes: ["DESLIGADA", "LIGADA"],
    stepWhen: [],
    needsConsent: false,
    param: { label: "Avisar quando ficar sem vender por", options: [30, 60, 90].map((d) => ({ value: d, label: `${d} dias` })) },
  },
  PIX_PENDENTE: {
    name: "Lembrete de Pix ou boleto não pago",
    audience: "CLIENTE",
    when: "Um pedido da loja virtual continua aguardando pagamento depois do tempo escolhido.",
    does: "Manda um lembrete com o link do próprio pedido na loja, para o cliente pagar o Pix ou o boleto que já gerou.",
    why: "É o carrinho abandonado do Brasil: o Pix já é a forma de pagamento mais usada no comércio online, e muita gente gera o código e não paga.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Depois do tempo escolhido"],
    needsConsent: false,
    param: { label: "Esperar antes do lembrete", options: [1, 2, 6, 12].map((h) => ({ value: h, label: h === 1 ? "1 hora" : `${h} horas` })) },
    depends: "Funciona com lojas que enviam ao Jett os pedidos ainda não pagos.",
  },
  CARRINHO: {
    name: "Carrinho abandonado em sequência",
    audience: "CLIENTE",
    when: "Um cliente deixa produtos no carrinho da loja virtual sem finalizar.",
    does: "Vira oportunidade em Clientes e manda até duas mensagens: a primeira poucas horas depois e a segunda no dia seguinte, sem desconto.",
    why: "Entre as mensagens automáticas, o lembrete de carrinho é a que mais traz vendas por cliente alcançado.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Depois do tempo escolhido", "24 horas depois"],
    needsConsent: true,
    param: { label: "Primeira mensagem depois de", options: [2, 3, 4].map((h) => ({ value: h, label: `${h} horas` })) },
  },
  BOAS_VINDAS: {
    name: "Série de boas-vindas",
    audience: "CLIENTE",
    when: "Primeira compra confirmada de um cliente que aceitou receber novidades.",
    does: "Três e-mails: no dia, 3 dias depois e 7 dias depois. Apresentam a loja, a política de troca e os mais vendidos.",
    why: "Depois do carrinho, a série de boas-vindas é a mensagem automática que mais traz vendas. Uma série rende mais que um e-mail só.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["No dia da compra", "3 dias depois", "7 dias depois"],
    needsConsent: true,
  },
  PARCELA: {
    name: "Lembrete de parcela a receber",
    audience: "CLIENTE",
    when: "Uma venda a prazo tem parcela perto de vencer ou vencida.",
    does: "Avisa o cliente antes do vencimento, com valor e data calculados pelo Jett. Se a parcela atrasar, prepara um lembrete para a equipe aprovar.",
    why: "Cobrança organizada é o ponto forte dos sistemas financeiros, e controlar o caixa toma tempo de 4 em cada 10 donos de loja.",
    modes: ["DESLIGADA", "RASCUNHO", "REGRA"],
    stepWhen: ["Antes do vencimento", "1 dia depois do vencimento", "7 dias depois do vencimento"],
    alwaysDraft: [1, 2],
    needsConsent: false,
    param: { label: "Avisar antes do vencimento", options: [1, 3, 5].map((d) => ({ value: d, label: d === 1 ? "1 dia antes" : `${d} dias antes` })) },
  },
};

export const MODE_INFO: Record<AutoMode, { label: string; short: string; hint: string }> = {
  DESLIGADA: { label: "Desligada", short: "Desligada", hint: "Nada acontece." },
  LIGADA: { label: "Ligada", short: "Ligada", hint: "Avisa só a equipe da loja. Nada vai para clientes." },
  RASCUNHO: { label: "Rascunho para aprovar", short: "Para aprovar", hint: "Cada mensagem fica em Aprovações e só sai quando alguém aprova." },
  REGRA: { label: "Automática com texto aprovado", short: "Automática", hint: "Você aprova o texto uma vez e as mensagens saem sozinhas, sempre com o mesmo texto." },
};

export const OUTCOME_LABEL: Record<AutoOutcome, string> = {
  ENVIADO: "Enviado",
  AGENDADO: "Agendado",
  RASCUNHO: "Para aprovar",
  ALERTA: "Alerta",
  RESOLVIDO: "Resolvido",
  IGNORADO: "Não enviado",
};

/** Textos com estas palavras não podem sair sozinhos: desconto é sempre decidido por uma pessoa. */
export const NO_AUTO = /desconto|cupom|% ?off|\d+ ?%/i;

export const AUTO_TEXTS: Partial<Record<AutoId, AutoStep[]>> = {
  PIX_PENDENTE: [
    {
      subject: "{nome}, seu pedido {pedido} está esperando o pagamento",
      body: "Olá, {nome}!\n\nSeu pedido {pedido} ({valor}) está reservado, mas o pagamento ainda não apareceu para nós. O código do Pix ou o boleto continua valendo pelo link abaixo:\n\n{link}\n\nSe já pagou, pode ignorar esta mensagem. Qualquer dúvida, é só responder.\n\n{loja}",
    },
  ],
  CARRINHO: [
    {
      subject: "{nome}, o {produto} ainda está no seu carrinho",
      body: "Olá, {nome}!\n\nVimos que você deixou o {produto} ({valor}) no carrinho. Para continuar de onde parou:\n\n{link}\n\nSe ficou alguma dúvida sobre tamanho, prazo ou troca, é só responder este e-mail.\n\n{loja}",
    },
    {
      subject: "Separamos o {produto} para você",
      body: "Oi, {nome}!\n\nO {produto} continua disponível, mas o estoque é pequeno. Se quiser finalizar, o carrinho está guardado em:\n\n{link}\n\nQualquer dúvida, responda este e-mail que a equipe ajuda.\n\n{loja}",
    },
  ],
  BOAS_VINDAS: [
    {
      subject: "Boas-vindas à {loja}, {nome}!",
      body: "Olá, {nome}!\n\nObrigado pela sua primeira compra. Estamos por aqui para o que precisar: é só responder este e-mail ou chamar no chat do site.\n\nHorário de atendimento: {horario}.\n\n{loja}",
    },
    {
      subject: "Como funciona a troca na {loja}",
      body: "Oi, {nome}!\n\nSe algo não serviu, a troca é simples: fale com a gente pelo chat do site ou respondendo este e-mail, com o número do pedido.\n\n{loja}",
    },
    {
      subject: "Os mais procurados da semana",
      body: "Oi, {nome}!\n\nSeparamos os produtos mais procurados da loja nesta semana:\n\n{maisVendidos}\n\nSe quiser ajuda para escolher, é só responder.\n\n{loja}",
    },
  ],
  PARCELA: [
    {
      subject: "Lembrete: parcela de {valor} vence em {vencimento}",
      body: "Olá, {nome}!\n\nPassando para lembrar que a parcela de {valor} do pedido {pedido} vence em {vencimento}.\n\nSe já pagou, pode ignorar este aviso.\n\n{loja}",
    },
    {
      subject: "Parcela de {valor} em aberto",
      body: "Olá, {nome}!\n\nNão encontramos o pagamento da parcela de {valor} do pedido {pedido}, que venceu em {vencimento}. Se precisar de ajuda, responda este e-mail que nossa equipe entra em contato.\n\n{loja}",
    },
    {
      subject: "Pedido {pedido}: parcela ainda em aberto",
      body: "Olá, {nome}!\n\nA parcela de {valor} do pedido {pedido}, vencida em {vencimento}, continua em aberto. Fale com a gente para combinar a melhor forma de acertar.\n\n{loja}",
    },
  ],
};

export const AUTO_DEFAULT_MODE: Record<AutoId, AutoMode> = { SYNC_FALHA: "LIGADA", RESUMO_DIARIO: "LIGADA", ESTOQUE_ACABANDO: "LIGADA", ESTOQUE_PARADO: "LIGADA", PIX_PENDENTE: "RASCUNHO", CARRINHO: "RASCUNHO", BOAS_VINDAS: "DESLIGADA", PARCELA: "RASCUNHO" };
export const AUTO_DEFAULT_PARAM: Record<AutoId, number> = { SYNC_FALHA: 6, RESUMO_DIARIO: 8, ESTOQUE_ACABANDO: 7, ESTOQUE_PARADO: 30, PIX_PENDENTE: 2, CARRINHO: 3, BOAS_VINDAS: 0, PARCELA: 3 };

export const AUTO_IDS: readonly AutoId[] = AUTO_ORDER;
export const isAutoId = (v: unknown): v is AutoId => typeof v === "string" && (AUTO_ORDER as string[]).includes(v);

/** Troca {campo} pelo valor; campo sem valor fica como está. */
export function fillAuto(t: string, v: Record<string, string>) {
  return t.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}

/** Campos que cada mensagem aceita (aparecem na tela de textos). */
export function autoFields(id: AutoId) {
  return ["nome", "loja", ...(id === "CARRINHO" ? ["produto", "valor", "link"] : id === "PIX_PENDENTE" ? ["pedido", "valor", "link"] : id === "PARCELA" ? ["pedido", "valor", "vencimento"] : ["horario", "maisVendidos"])];
}

/** Texto que não pode sair sozinho (desconto, cupom, porcentagem), considerando as mensagens que vão no automático. */
export function blockedForAuto(id: AutoId, steps: AutoStep[]) {
  const meta = AUTO_META[id];
  return steps.some((x, i) => !meta.alwaysDraft?.includes(i) && NO_AUTO.test(`${x.subject} ${x.body}`));
}
