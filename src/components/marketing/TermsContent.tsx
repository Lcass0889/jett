import { GRACE_DAYS, RETENTION_AFTER_CANCEL_DAYS } from "@/lib/plans";

const SECTIONS: [string, string[]][] = [
  ["1. O serviço", ["O Jett é um sistema on-line de vendas, atendimento, estoque e relacionamento para lojas. A loja que assina (\"cliente\") usa o sistema pela internet; não há instalação."]],
  [
    "2. Conta e acesso",
    [
      "Quem cria a conta vira o administrador da loja e responde pelas pessoas que convidar.",
      "Cada pessoa tem login próprio. Senhas não devem ser compartilhadas. Avise-nos se suspeitar de acesso indevido.",
    ],
  ],
  [
    "3. Plano e pagamento",
    [
      "Não há período grátis: a conta é liberada depois que o pagamento da primeira mensalidade é confirmado.",
      "O Jett tem um plano único, cobrado por mês, adiantado, por Pix (e boleto ou cartão quando essas formas estiverem disponíveis). O preço e os limites de uso (conversas com IA e e-mails por mês) aparecem na página de planos e no próprio sistema.",
      "Assinaturas contratadas antes do plano único mantêm o período já pago e, na renovação, passam para o plano único mensal.",
      `Se um pagamento atrasar, o sistema continua funcionando por ${GRACE_DAYS} dias. Depois disso, a conta fica só para consulta até o pagamento.`,
      "Os preços podem ser reajustados uma vez por ano, com aviso de pelo menos 30 dias.",
    ],
  ],
  [
    "4. Cancelamento",
    [
      "Você cancela quando quiser, pelo sistema, sem multa. O acesso continua até o fim do período já pago.",
      `Antes de cancelar você pode baixar seus dados. Depois do cancelamento eles ficam guardados por ${RETENTION_AFTER_CANCEL_DAYS} dias e então são apagados.`,
    ],
  ],
  [
    "5. Inteligência artificial",
    [
      "As respostas da IA usam os dados cadastrados pela loja. A loja escolhe o que a IA pode fazer sozinha e o que precisa de aprovação.",
      "Descontos fora da regra, cancelamentos e reembolsos sempre passam por uma pessoa da equipe.",
      "A loja deve conferir as informações que cadastra (preços, prazos, políticas), pois a IA responde com base nelas.",
    ],
  ],
  [
    "6. Dados e LGPD",
    [
      "Os dados dos clientes da loja pertencem à loja, que é a controladora. O Jett trata esses dados apenas para prestar o serviço (operador).",
      "Usamos acesso por perfil, registro de ações e cópias de segurança. Não vendemos nem compartilhamos dados para publicidade.",
      "A política de privacidade explica quais dados são tratados e como pedir acesso, correção ou exclusão.",
    ],
  ],
  [
    "7. Uso permitido",
    ["Não é permitido usar o sistema para enviar mensagens sem consentimento, praticar fraude ou violar direitos de terceiros. Nesses casos a conta pode ser suspensa."],
  ],
  ["8. Disponibilidade e suporte", ["Trabalhamos para manter o sistema no ar o tempo todo e avisamos com antecedência sobre manutenções programadas. O canal e o prazo de suporte aparecem na página de planos."]],
  ["9. Mudanças nestes termos", ["Mudanças relevantes são avisadas por e-mail e no sistema com pelo menos 30 dias de antecedência."]],
];

/** Termos de uso do Jett (texto único para o sistema real e a demonstração). */
export function TermsContent({ draftNote }: { draftNote?: React.ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">Termos de uso do Jett</h1>
      <p className="mt-1 text-sm text-ink-3">Versão 1.1 · em linguagem simples</p>
      {draftNote}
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
