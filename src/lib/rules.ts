/** Regras da IA e políticas comerciais (valores padrão). Alteráveis somente por administradores. */
export const DEFAULT_RULES: Record<string, { value: string; label: string; help: string; kind: "texto" | "booleano" | "percentual" | "numero" }> = {
  "ai.tone": { value: "cordial, objetivo e transparente", label: "Tom de voz", help: "Como a IA deve se expressar com clientes.", kind: "texto" },
  "ai.answerStock": { value: "true", label: "IA pode informar disponibilidade e preço", help: "Nível automático: somente leitura de dados autorizados.", kind: "booleano" },
  "ai.answerOrderStatus": { value: "true", label: "IA pode informar status de pedido ao cliente verificado", help: "Exige cliente identificado na conversa.", kind: "booleano" },
  "ai.createEmailDrafts": { value: "true", label: "IA pode criar rascunhos de e-mail", help: "O envio sempre exige aprovação humana.", kind: "booleano" },
  "ai.createTasks": { value: "true", label: "IA pode criar tarefas de acompanhamento", help: "Tarefas internas, sem contato com o cliente.", kind: "booleano" },
  "ai.handoffKeywords": { value: "procon,advogado,processo,reclamação formal", label: "Palavras que exigem humano", help: "Separadas por vírgula.", kind: "texto" },
  "sales.maxDiscountPct.OPERADOR": { value: "5", label: "Desconto máximo — operador (%)", help: "Acima disso, exige aprovação.", kind: "percentual" },
  "sales.maxDiscountPct.GESTOR": { value: "15", label: "Desconto máximo — gestor (%)", help: "Acima disso, exige aprovação de administrador.", kind: "percentual" },
  "sales.maxDiscountPct.ADMIN": { value: "30", label: "Desconto máximo — administrador (%)", help: "Limite absoluto do MVP.", kind: "percentual" },
  "policy.deliveryDays": { value: "3 a 5 dias úteis", label: "Prazo estimado de entrega", help: "Para pedidos enviados.", kind: "texto" },
  "policy.exchangeDays": { value: "30", label: "Prazo de troca (dias)", help: "Política interna exemplificativa, não regra legal universal.", kind: "numero" },
};

export function defaultRuleValues(): Record<string, string> {
  return Object.fromEntries(Object.entries(DEFAULT_RULES).map(([k, v]) => [k, v.value]));
}
