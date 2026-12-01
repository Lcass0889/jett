import { RETENTION_AFTER_CANCEL_DAYS } from "@/lib/plans";

const SECTIONS: [string, string[]][] = [
  [
    "1. Quem somos e qual o nosso papel",
    [
      "O Jett é um sistema on-line de vendas, atendimento, estoque e relacionamento para lojas.",
      "Para os dados de quem assina e usa o sistema (o dono da loja e a equipe), o Jett é o controlador: decide como esses dados são tratados.",
      "Para os dados dos clientes de cada loja (nome, e-mail, telefone, pedidos, conversas), a loja é a controladora e o Jett é o operador: trata esses dados só para prestar o serviço, conforme as instruções da loja. Cada loja tem a própria política de privacidade para os clientes dela.",
    ],
  ],
  [
    "2. Quais dados tratamos",
    [
      "Da conta: nome, e-mail, senha (guardada só como código irreversível), função na equipe e dados de cobrança (CPF ou CNPJ, se informado, e histórico de faturas).",
      "De uso: registros de acesso e das ações feitas no sistema, para segurança e para a loja saber quem fez o quê.",
      "Os dados que a loja cadastra ou recebe da loja virtual: produtos, estoque, vendas, clientes, conversas e e-mails.",
    ],
  ],
  [
    "3. Para que usamos",
    [
      "Para criar e manter a conta, prestar o serviço, cobrar a assinatura, dar suporte, manter o sistema seguro e cumprir obrigações legais.",
      "Não vendemos dados, não usamos os dados das lojas para publicidade e não usamos os dados de uma loja para outra.",
    ],
  ],
  [
    "4. Com quem compartilhamos",
    [
      "Só com fornecedores necessários para o serviço funcionar: hospedagem do sistema, banco de dados (no Brasil), envio de e-mails e o provedor de inteligência artificial que redige as respostas do atendimento. Alguns desses fornecedores podem estar fora do Brasil e seguem obrigações de confidencialidade e segurança.",
      "Com a plataforma da loja virtual que a própria loja conectar (por exemplo, para sincronizar pedidos e estoque).",
      "Com autoridades, quando a lei exigir.",
    ],
  ],
  [
    "5. Segurança",
    ["Acesso por perfil, senhas guardadas de forma irreversível, chaves de integração cifradas, registro de ações e cópias de segurança. Avisamos a loja e a autoridade competente em caso de incidente relevante, como a lei manda."],
  ],
  [
    "6. Por quanto tempo guardamos",
    [
      `Enquanto a conta estiver ativa. Depois do cancelamento, os dados ficam guardados por ${RETENTION_AFTER_CANCEL_DAYS} dias para o caso de a loja querer voltar e então são apagados, exceto o que a lei manda guardar por mais tempo (como faturas).`,
    ],
  ],
  [
    "7. Seus direitos",
    [
      "Você pode pedir confirmação de tratamento, acesso, correção, exclusão, portabilidade e informações sobre compartilhamento, e revogar consentimentos. Fale com a equipe do Jett pelo canal de suporte informado na página de planos.",
      "Se você é cliente de uma loja que usa o Jett, faça o pedido diretamente à loja, pela página de privacidade dela (o link fica no chat do site e nos e-mails da loja).",
    ],
  ],
  ["8. Mudanças nesta política", ["Mudanças relevantes são avisadas por e-mail e no sistema com pelo menos 30 dias de antecedência."]],
];

/** Política de privacidade do próprio Jett (quem assina e usa o sistema). */
export function PrivacyContent() {
  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">Política de privacidade do Jett</h1>
      <p className="mt-1 text-sm text-ink-3">Versão 1.0 · em linguagem simples · conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018)</p>
      <div className="mt-6 space-y-6">
        {SECTIONS.map(([title, ps]) => (
          <section key={title}>
            <h2 className="font-semibold text-ink">{title}</h2>
            <div className="mt-1.5 space-y-2 text-sm leading-relaxed text-ink-2">
              {ps.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
