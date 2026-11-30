# Automações que ERPs e plataformas de e-commerce oferecem a lojistas PME no Brasil (com Shopify como referência), 2025–2026

Notas de pesquisa, novembro de 2026. Formato: gatilho → ação, com a área entre colchetes:
[VENDAS] vendas/pedidos · [ESTOQUE] estoque e compras · [ATEND] atendimento · [LOG] pós-venda/logística · [FIN] financeiro/cobrança · [OMNI] marketplaces/omnicanal.
"Nativo" quer dizer recurso da própria plataforma. "App" quer dizer loja de apps ou integração de terceiros.

Sobre as fontes: a maior parte é material de marketing ou de ajuda dos próprios fornecedores. Trate esses números como alegações do fornecedor, não como dados auditados. Informação anterior a 2025 está marcada como **[ANTIGO]**.

---

## 1. Quais automações Bling, Tiny ERP (Olist), Omie e Conta Azul oferecem?

### Takeaway
Os quatro ERPs automatizam o mesmo trio básico: importar pedidos dos canais, emitir NF-e e sincronizar estoque e preço. Bling e Tiny vão mais longe na operação de e-commerce (separação, etiquetas, marketplaces). Omie e Conta Azul se destacam no financeiro (boleto/Pix automático, régua de cobrança, baixa automática, protesto). Nos ERPs de e-commerce, o preço sobe conforme o volume de pedidos importados, não conforme as automações.

### Cited Findings

**Bling (Grupo LWSA)**
- [VENDAS/OMNI] Venda em marketplace ou loja virtual parceira → o pedido aparece no Bling sem digitação. Mudança de quantidade ou preço → atualização enviada a todas as lojas integradas ao mesmo tempo — [Blog Bling, "Automação de vendas", 13/02/2026](https://blog.bling.com.br/?p=21043)
- [FIN] Venda fechada → Bling gera as cobranças (boleto) e concilia os pagamentos automaticamente — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [VENDAS/FISCAL] Bling calcula os impostos e emite NF-e, NFC-e ou NFS-e conforme a região. O lojista escolhe quais canais de venda geram nota automaticamente; os demais emitem manualmente — [Blog Bling](https://blog.bling.com.br/?p=21043); [Blog Bling, ERP Bling](https://blog.bling.com.br/erp-bling/)
- [LOG] Pedidos aprovados → agrupamento, ordem de separação (picking) e impressão dos documentos da transportadora. Mudança de etapa logística → alerta ao comprador, da separação ao transporte — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [VENDAS/LOG] Exemplo que o blog apresenta como "caso real": Pix confirmado → NF-e emitida, etiqueta criada via Melhor Envio e código de rastreio enviado por e-mail ao cliente. Exemplo de regra: pagamento confirmado → status "Pronto para Separação" e SMS de agradecimento — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [OMNI] Venda na Shopee → estoque atualizado no Mercado Livre e na loja física — [Blog Bling](https://blog.bling.com.br/?p=21043). Sincronização automática de estoque e preço com o Magalu — [Blog Bling, Magalu](https://blog.bling.com.br/?p=20173)
- [LOG/ESTOQUE] Devolução recebida → estoque disponível atualizado e nota de devolução para regularizar o fiscal — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [FIN] Fim do período → resultados consolidados e comissões de vendedores calculadas — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [VENDAS] Carrinho abandonado há cerca de 2 horas → o sistema registra o abandono para disparar uma próxima ação. O blog não diz qual ação — [Blog Bling](https://blog.bling.com.br/?p=21043)
- [ESTOQUE] Os dashboards "Meu Negócio" têm "Curva ABC e planejamento de compras". A página não diz em qual plano, e não encontrei um recurso automático de sugestão de pedido de compra — [Bling Planos](https://www.bling.com.br/planos)
- [LOG] Bling Envios e impressão automática de etiquetas estão na página de planos, sem plano definido. Automações depois da conferência de pedidos (emissão de nota, remessa) também são citadas, sem plano definido. A integração com os Correios começa no Titânio — [Bling Planos](https://www.bling.com.br/planos)
- **Planos (pagamento anual, página consultada em nov/2026):**
  - Cobalto: R$60/mês, até 200 pedidos importados por mês, 5 usuários, NF-e ilimitada.
  - Titânio: a partir de R$120/mês, faixas de 500, 2.000 ou 5.000 pedidos, 50 usuários, até 3 empresas.
  - Diamante: R$650/mês, até 10.000 pedidos, 100 usuários.
  - Elite: a partir de R$1.250/mês, acima de 10.000 pedidos, usuários ilimitados, API até 8x maior.
  - Sincronização de estoque ilimitada em todos os planos, "mais de 400 canais", 30 dias grátis.
  - Pedidos manuais, do PDV e da loja virtual não contam no limite.
  - Fonte: [Bling Planos](https://www.bling.com.br/planos)
- **Conflito de preço:** um texto do blog do Bling (2026) diz que os planos começam em R$45/mês no plano anual — [Blog Bling, ERP Bling](https://blog.bling.com.br/erp-bling/). A listagem na Shopify mostra o Cobalto a US$9,57/mês ou US$97/ano — [Shopify App Store, Bling](https://apps.shopify.com/app76902). A página oficial de planos (R$60) é a referência mais confiável.
- O blog diz que o Plano Elite oferece sincronização de estoque mais rápida, emissão de NF-e e etiquetas em massa e suporte prioritário — [Blog Bling](https://blog.bling.com.br/?p=21043)
- Observação sobre a data: o artigo diz 13/02/2026, mas a página mostra artigos relacionados até outubro de 2026. A página pode ter sido capturada depois — [Blog Bling](https://blog.bling.com.br/?p=21043)

**Tiny ERP / Olist ERP**
- [VENDAS/FISCAL] Entrada centralizada de pedidos, emissão automatizada de NF-e e NFS-e e fluxo do pedido até a expedição — [SoftwareOne, listagem Tiny](https://platform.softwareone.com/product/platform/PCP-6975-3324)
- [LOG] Integração com a Nuvemshop: envio da nota à loja configurável como "Automático ao autorizar nota fiscal". Etiquetas do Nuvem Envio geradas no painel do ERP. NF-e, faturamento e etiqueta ficam no mesmo fluxo de expedição, e a NF-e autorizada com certificado digital válido é pré-requisito — [Central Nuvemshop, etiquetas Nuvem Envio pelo Tiny](https://atendimento.nuvemshop.com.br/pt_BR/gerencie-seus-envios/como-gerar-etiquetas-do-nuvem-envio-pelo-erp-tiny-olist)
- [OMNI/ESTOQUE] Sincronização de estoque em tempo real entre canais — [Wix App Market, Tiny ERP](https://www.wix.com/app-market/tiny-erp/overview)
- **Planos (Wix App Market; sem data de preço, avaliação mais recente de 17/09/2025):**
  - Avance: R$48,86/mês. NF-e, estoque, financeiro, PDV.
  - Construa: R$118,68/mês. Integrações ilimitadas, multi-CNPJ, separação e embalagem.
  - Impulsione: R$258,33/mês. "Gerenciador automático de pedidos" e "DRE e necessidade de compras".
  - Potencializar: R$637,40/mês. Gerente de contas dedicado.
  - 30 dias grátis e promoção de 3 meses com 50% de desconto.
  - Fonte: [Wix App Market, Tiny ERP](https://www.wix.com/app-market/tiny-erp/overview)
  - Ou seja, gerenciamento automático de pedidos e sugestão de compra só existem a partir do 3º plano (cerca de R$258/mês).

**Omie**
- [FIN] Boleto gerado no ERP → enviado automaticamente ao e-mail do cliente, com lembretes de cobrança configuráveis — [Omie, emissão de boletos](https://omie.com.br/funcionalidades/emissao-de-boletos)
- [FIN] Cada fatura gerada pode disparar uma régua de notificações "sem necessidade de intervenção humana constante". Os alertas por e-mail trazem link para o boleto ou Pix no Portal Omie — [Blog Omie, gestão de inadimplência](https://www.omie.com.br/blog/como-fazer-a-gestao-de-inadimplencia-no-sistema-omie/)
- [FIN] Régua de negativação e protesto integrada ao Contas a Receber, via Omie.Store. Exige boleto gerado e vencido, e que a empresa não tenha contrato ativo com a Serasa (parceiro Nexoos) — [Omie, parceiro Nexoos](https://www.omie.com.br/parceiros/nexoos/)
- [FIN] Bolecode (boleto com Pix) → conciliação bancária automática — [Blog Omie, Bolecode](https://www.omie.com.br/blog/bolecode-automatize-a-conciliacao-e-antecipe-o-caixa/). Integração por API para emitir cobranças sem arquivo de remessa, e integração CNAB automática para remessa e retorno — [Ajuda Omie, CNAB](https://ajuda.omie.com.br/pt-BR/articles/5632572-resumo-de-integracoes-cnab-de-pagamento-e-cobrancas-com-os-bancos-no-omie)
- [OMNI/VENDAS] O plano Omie.Multivarejo integra lojas virtuais e marketplaces com captura automática de pedidos. Há app oficial na Nuvemshop — [Nuvemshop App Store, Omie ERP](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/omie-erp)

**Conta Azul**
- [FIN] Lembretes de vencimento e cobranças por e-mail, SMS e WhatsApp — [Conta Azul, cobrança automática](https://contaazul.com/funcionalidades/cobranca-automatica/)
- [FIN] Contrato recorrente: data e recorrência definidas → cobrança e nota fiscal enviadas automaticamente por e-mail — [Conta Azul, contratos recorrentes](https://contaazul.com/contratos-recorrentes/)
- [FIN] Venda concluída → cobrança (boleto, Pix cobrança ou link de cartão) e nota fiscal enviadas ao cliente. Pix com vencimento, juros e multa. Cliente pagou → baixa automática da conta a receber, sem remessa e retorno. Inadimplência → protesto em cartório — [Conta Azul, Receba Fácil](https://contaazul.com/pro/receba-facil)
- [FIN] Pix Automático (pagamento recorrente do Banco Central): só para empresas com mais de 6 meses de atividade — [Blog Conta Azul, Pix Automático](https://contaazul.com/blog/pix-automatico/)
- Taxa: uma página diz "R$3,50 por boleto recebido" e outra fala em boleto "grátis e ilimitado". Pode ser diferença de plano ou de época — [Conta Azul, boleto](https://contaazul.com/pro/receba-facil/boleto/)

### Inferences
- O fluxo que todos vendem é: pagamento confirmado → NF-e → etiqueta → rastreio ao cliente. É a vitrine do Bling e está no fluxo de expedição do Tiny. Para um novo produto, esse fluxo é o mínimo esperado, não um diferencial.
- A régua de cobrança (lembrete → vencimento → juros → negativação/protesto) é forte em Omie e Conta Azul, que são ERPs de serviço e financeiro. É fraca ou genérica nos ERPs de e-commerce: Bling só fala em "disparo automático de cobranças".
- Sugestão automática de compra ou reposição aparece pouco, só como "necessidade de compras" (Tiny, plano Impulsione) e "planejamento de compras / Curva ABC" (Bling). Parece ser relatório, não uma automação que gera pedido ao fornecedor.

### Gaps
- Não encontrei documentação oficial detalhada de como funciona a "necessidade de compras" do Tiny ou o "planejamento de compras" do Bling (estoque mínimo, lead time, se gera pedido de compra).
- Preços oficiais de Omie e Conta Azul não apareceram nas buscas (as páginas de planos não foram consultadas).
- Os preços do Tiny vêm de listagem de terceiros (Wix), sem data; precisam ser confirmados em tiny.com.br.

---

## 2. O que Nuvemshop, Tray, Loja Integrada e VTEX oferecem (nativo e via apps)?

### Takeaway
A Nuvemshop é a mais agressiva em automação nativa com IA: Nuvem Marketing faz recuperação de carrinho e fluxos automáticos, Nuvem Chat é um agente de IA no WhatsApp e Instagram que fecha pedidos, e a Lumi é uma IA nativa em todos os planos pagos. A Loja Integrada tem automações nativas de recuperação (carrinho, produto visto, Pix/boleto não pago). Tray e VTEX dependem mais de parceiros para WhatsApp e recuperação de carrinho.

### Cited Findings

**Nuvemshop**
- [VENDAS] Nativo: o Nuvem Marketing envia mensagens automáticas a quem deixou produtos no carrinho — [Blog Nuvemshop, recuperação de carrinhos](https://www.nuvemshop.com.br/blog/recuperacao-de-carrinhos-abandonados); [Nuvem Marketing](https://www.nuvemshop.com.br/solucoes/nuvem-marketing)
- [VENDAS] Estatística: mais de um quarto das vendas das lojas Nuvemshop em 2025 teriam vindo de campanhas e fluxos do Nuvem Marketing. É dado do fornecedor e foi visto em resumo de busca da página — [Nuvem Marketing](https://www.nuvemshop.com.br/solucoes/nuvem-marketing)
- [ATEND/VENDAS] Nuvem Chat: assistente de IA nativo, 24/7, no WhatsApp e Instagram.
  - Recomenda produtos e promoções, monta o carrinho na conversa e leva ao checkout; "fecha pedidos automaticamente".
  - Entende texto, áudio e imagem.
  - Detecta quando precisa de uma pessoa e transfere o atendimento.
  - Integração na própria loja virtual: "em breve", sem data.
  - A página não cita recuperação de carrinho nem status de pedido.
  - Fontes: [Nuvem Chat](https://www.nuvemshop.com.br/solucoes/nuvem-chat); [Blog Nuvem Chat](https://www.nuvemshop.com.br/blog/nuvem-chat/)
- **Preço do Nuvem Chat (página atual, nov/2026), cobrado por mensagem respondida pela IA:**
  - Começo R$0,65 · Essencial R$0,55 · Impulso R$0,45 · Escala R$0,35 · Next R$0,30.
  - WhatsApp tem R$0,05 a mais por mensagem; Instagram não tem adicional.
  - Sem taxa de instalação, 15 dias grátis.
  - Fonte: [Nuvem Chat](https://www.nuvemshop.com.br/solucoes/nuvem-chat)
  - **Conflito:** um resumo de busca anterior mostrava cobrança por conversa (R$1,50 / 1,20 / 0,95 / 0,80 / 0,70), provavelmente de uma versão mais antiga do preço.
- Caso Meta/Nuvemshop "Rei das Multimídias", 3 meses: ROI de 10,7x, 76% do atendimento resolvido só pela IA, +40% nas vendas da loja física, 1 em cada 4 carrinhos online vindo de conversa com a IA. Números do fornecedor, sem verificação independente — [Nuvem Chat](https://www.nuvemshop.com.br/solucoes/nuvem-chat)
- A Nuvemshop anunciou investimento de R$55 milhões em IA e "conversational commerce" — [E-Commerce Brasil](https://www.ecommercebrasil.com.br/noticias/nuvemshop-investe-r-55-milhoes-em-ia-e-lanca-solucao-para-liderar-conversational-commerce)
- Lumi, a IA nativa: todos os planos pagos têm acesso, e os planos maiores recebem mais cota — [Nuvemshop IA](https://www.nuvemshop.com.br/ia)
- Novidades de setembro de 2026 incluem anunciar no ChatGPT com dados da loja (título da página) — [Novidades set/2026](https://www.nuvemshop.com.br/novidades-setembro-2026)
- [VENDAS] Apps de WhatsApp para carrinho abandonado na loja de apps:
  - Sak: envios automáticos ilimitados para 10.000 contatos, R$0,12 por contato excedente — [App Sak](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/sak-recuperador-de-carrinhos-whatsapp)
  - Wames: conecta a loja à API oficial do WhatsApp para recuperar carrinhos — [App Wames](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/wames)
  - Também há os apps Notificações Inteligentes, Enviou (automação de marketing) e Cloudwhats — [Notificações Inteligentes](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/notificacoes-inteligentes); [Enviou](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/enviou-marketing-automation); [Cloudwhats](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/cloudwhats)
- [LOG] Nuvem Envio com geração de etiquetas, inclusive a partir do ERP Tiny/Olist — [Central Nuvemshop](https://atendimento.nuvemshop.com.br/pt_BR/gerencie-seus-envios/como-gerar-etiquetas-do-nuvem-envio-pelo-erp-tiny-olist)

**Loja Integrada** [ANTIGO: out/2024]
- [VENDAS] Nativo:
  - Produto Abandonado: visitou a página do produto e não comprou → mensagens personalizadas.
  - Recuperação de Pedidos sem Pagamento: gerou Pix ou boleto e não pagou → e-mails automáticos.
  - Carrinho Abandonado (lançado em 2023): mais de R$23 milhões em vendas recuperadas.
  - Fonte: [Loja Integrada Hub, out/2024](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce); [Mercado & Consumo, 01/10/2024](https://mercadoeconsumo.com.br/01/10/2024/automacao/loja-integrada-lanca-solucao-para-recuperar-vendas-por-meio-de-mensagens-automatizadas/)
- [VENDAS] Recomendação de produtos por IA na vitrine e por e-mail ou WhatsApp. Desconto progressivo por valor ou quantidade do carrinho. Preço por faixa de CEP — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)
- [OMNI] Hub de Canais (beta para os primeiros 100 lojistas): IA sugere atributos e adapta o cadastro a cada marketplace (marketplaces do grupo VTEX e Magalu; Mercado Livre e Shopee planejados). Dado interno: só 13% dos anúncios enviados por ferramentas de integração são aprovados na primeira tentativa — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)
- [OMNI/LOG] Multi-CD com a Neomode: estoque omnicanal, envio de vários centros de distribuição, retirada e ship-from-store — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)
- O texto não diz em qual plano cada recurso está — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)

**Tray**
- [ATEND/VENDAS] Tem produto próprio de WhatsApp Marketing e integração com WhatsApp. A página não detalha recuperação de carrinho — [Tray WhatsApp](https://tray.com.br/whatsapp); [Tray integração WhatsApp](https://tray.com.br/integracao-whatsapp)
- [VENDAS] Via parceiro (SocialHub, conexão por token de API): carrinho abandonado na Tray → aviso em tempo real → mensagem no WhatsApp. "Cada venda da loja vira mensagem automática" — [SocialHub, integração Tray](https://www.socialhub.pro/integracoes/tray/)

**VTEX**
- [ATEND] VTEX CX Platform ("Agentic CX"): atendimento com agentes de IA — [VTEX Agentic CX](https://vtex.com/en-us/products/agentic-cx/). WhatsApp Store para vender e atender pelo WhatsApp, como parceira oficial da Meta — [VTEX WhatsApp Store](https://www.vtex.com/en-us/solutions/business-needs/whatsapp-store/)
- [VENDAS] Segundo um parceiro, detectar carrinho abandonado na VTEX exige webhooks, porque não é nativo — [SleekFlow](https://sleekflow.io/pt-br/blog/carrinho-abandonado-vtex). Um resumo de busca diz que a VTEX lançou recuperação de carrinho para clientes da CX Platform e que a Promofarma relatou 54,8% de conversão. Não confirmei na fonte primária — [VTEX Agentic CX](https://vtex.com/en-us/products/agentic-cx/)

### Inferences
- A Nuvemshop está transformando atendimento em canal de venda (IA que fecha pedido no WhatsApp) e cobra por uso, por mensagem. É o concorrente mais próximo de qualquer produto com "agentes de IA para a loja".
- Recuperação de vendas tem três variantes comuns no Brasil: carrinho abandonado, produto visto e não comprado, e **Pix/boleto gerado e não pago**. A terceira é específica do Brasil e aparece como recurso nativo na Loja Integrada.
- Tray e VTEX (no segmento PME) terceirizam a automação de WhatsApp para parceiros como SocialHub e SleekFlow.

### Gaps
- Não consultei as tabelas oficiais de planos de Nuvemshop, Tray, Loja Integrada e VTEX, então não há preço por tier de Nuvem Marketing ou da automação da Loja Integrada.
- Não confirmei se o Nuvem Marketing está em todos os planos ou só nos superiores.
- As informações da Loja Integrada são de 2024. Não achei atualização de 2025–2026.

---

## 3. O que Shopify Flow e Shopify Magic/Sidekick oferecem (benchmark global)?

### Takeaway
O Shopify Flow é grátis nos planos Basic, Grow, Advanced e Plus. Tem uma biblioteca de templates (mais de 150, ou "centenas", conforme a fonte) que cobre estoque, risco/fraude, tags de clientes, fulfillment, B2B, lembretes de pagamento e promoções. Desde a Winter '26 Edition (dez/2025), o Sidekick cria workflows do Flow a partir de uma descrição em linguagem natural.

### Cited Findings
- Disponibilidade: Flow é grátis e está "disponível em todos os países" nos planos Basic, Grow, Advanced e Plus. A interface do app só existe em inglês — [Shopify Flow](https://www.shopify.com/my/flow); [App Store, Flow](https://apps.shopify.com/flow). **[ANTIGO]** Antes, o Flow era restrito aos planos Shopify, Advanced e Plus — [Shopify Community](https://community.shopify.com/t/shopify-flow-option-for-stores-on-the-shopify-basic-plan/229784). Um guia de terceiros diz que a ação "Send HTTP Request" exige Grow ou superior. Não confirmei na documentação oficial — [Lilach Bullock](https://www.lilachbullock.com/shopify-flow/)
- **Templates por categoria** (todos da [Ajuda Shopify, exemplos de Flow](https://help.shopify.com/en/manual/shopify-flow/create/examples)):
  - [ESTOQUE] Alerta de estoque baixo; esconder e republicar produtos conforme o estoque; alerta de demanda por item esgotado. Gatilho "Inventory quantity changed".
  - [VENDAS/RISCO] Gatilho "Order risk analyzed" → tag, notificação, capturar pagamento ou cancelar e repor estoque de pedidos de alto risco.
  - [VENDAS] Tags de clientes por domínio de e-mail ou gasto total; e-mail quando item da wishlist entra em promoção; nota após o 2º pedido.
  - [LOG] Solicitar ou segurar fulfillment por critério; sinalizar quantidades fora do normal; e-mail para a logística acelerar pedidos.
  - [FIN] Lembretes de pagamento no vencimento ou depois.
  - [VENDAS] Recuperar checkouts abandonados; boas-vindas com desconto; upsell depois da 1ª compra.
  - Outros: B2B (tag de pedidos, faturas, empresas), fidelidade (alerta de desconto alto), monitoramento de erros dos workflows, conectores (Klaviyo, avaliações negativas, e-mail de reposição).
- Templates marcados como "populares" pela Shopify: tag de clientes por preferência de compra; tarefa no Asana quando o estoque fica baixo; esconder produto esgotado da loja — [Shopify Flow templates](https://www.shopify.com/enterprise/flow-templates)
- Playbook de estoque: estoque baixo → tag "low-stock" exibida na loja para criar urgência, aviso ao time de estoque para repor e ao marketing para pausar anúncios — [Shopify Automation Playbook, estoque (PDF)](https://cdn.shopify.com/static/flow/Automation_Playbook_-_Inventory_Final.pdf)
- Tamanho da biblioteca: "mais de 150 templates" numa fonte, "centenas" em outra — [Shopify Flow templates](https://www.shopify.com/enterprise/flow-templates); [Ajuda Shopify](https://help.shopify.com/en/manual/shopify-flow/create/examples)
- **Sidekick + Flow (Winter '26, 11–12/12/2025):**
  - Lojista descreve a automação → Sidekick gera o workflow completo (condições, ações, lógica) para revisão. Nada é ativado sem clicar em "Activate".
  - Funciona bem para tags de clientes e pedidos, notificações por e-mail e Slack, alertas de estoque e automações agendadas. Liquid avançado ou código customizado podem exigir edição manual.
  - Só no desktop, com o Flow instalado e aberto. Usa gatilhos e ações de apps de terceiros instalados.
  - Fontes: [Shopify Changelog](https://changelog.shopify.com/posts/create-flow-automations-with-sidekick); [Shopify Blog, Flow updates 2025](https://www.shopify.com/blog/flow-automation-updates-2025); [Shopify Winter '26 Edition](https://www.shopify.com/news/winter-26-edition-merchant)
- Novidades do Flow em 2025: editor vertical; **execução de teste** com dados de exemplo (mostra se cada condição deu verdadeiro ou falso e para antes de alterar pedidos, clientes ou estoque); cancelamento de execuções com falha, individual ou em massa — [Shopify Blog, Flow updates 2025](https://www.shopify.com/blog/flow-automation-updates-2025)
- Cobertura da imprensa sobre o Sidekick mais poderoso na Winter '26 — [Retail Brew, 11/12/2025](https://www.retailbrew.com/stories/2025/12/11/shopify-plugs-in-more-ai-power-to-merchant-assistant)

### Inferences
- O padrão de referência global combina três coisas: (a) templates prontos por área, (b) criação de automação por linguagem natural com revisão humana antes de ativar, e (c) modo de teste que não altera dados. Nenhum ERP brasileiro pesquisado mostrou um construtor de regras com IA ou modo de teste equivalente.

### Gaps
- Não há dados publicados de uso por template (instalações ou execuções). O rótulo "popular" é da própria Shopify.
- Não pesquisei os recursos do Shopify Magic além de Sidekick + Flow (textos de produto, respostas no Inbox).

---

## 4. Quais automações são mais promovidas ou mais usadas (estatísticas, cases, popularidade de templates)?

### Takeaway
As mais promovidas são: (1) recuperação de carrinho e de pagamento, que é a única com números de resultado publicados; (2) pagamento → NF-e → etiqueta → rastreio; (3) sincronização de estoque entre canais; (4) atendimento por IA no WhatsApp que vende. Quase todos os números são do próprio fornecedor.

### Cited Findings
- Nuvemshop: mais de um quarto das vendas das lojas em 2025 vieram de campanhas e fluxos do Nuvem Marketing (dado do fornecedor) — [Nuvem Marketing](https://www.nuvemshop.com.br/solucoes/nuvem-marketing)
- Nuvem Chat, case Rei das Multimídias: ROI de 10,7x, 76% do atendimento feito pela IA, 1 em 4 carrinhos online vindo da IA (dado do fornecedor/Meta) — [Nuvem Chat](https://www.nuvemshop.com.br/solucoes/nuvem-chat)
- Loja Integrada: carrinho abandonado recuperou mais de R$23 milhões desde 2023 **[ANTIGO: out/2024]** — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)
- VTEX/Promofarma: 54,8% de conversão em campanhas de recuperação de carrinho. Visto só em resumo de busca, não confirmado — [VTEX Agentic CX](https://vtex.com/en-us/products/agentic-cx/)
- O Bling usa como vitrine o caso "Pix → NF-e → etiqueta Melhor Envio → rastreio por e-mail". Cita que 33%+ das empresas brasileiras investem em ERP para ampliar automação (Panorama Mercado de Software/Valor) e que 87% dizem usar automação, mas ainda têm dificuldade no processamento fiscal (webinar V360, 2026) — [Blog Bling](https://blog.bling.com.br/?p=21043)
- Shopify: populares segundo a própria Shopify são tag de cliente por preferência, alerta de estoque baixo (tarefa no Asana) e esconder produto esgotado — [Shopify Flow templates](https://www.shopify.com/enterprise/flow-templates). Os casos que o Sidekick "faz bem" (tags, notificações, alertas de estoque, agendadas) indicam os usos mais comuns — [Shopify Changelog](https://changelog.shopify.com/posts/create-flow-automations-with-sidekick)

### Inferences
- Recuperação de receita é o argumento de venda mais fácil de provar com número, por isso todos publicam estatística dela. Back-office (NF-e, estoque) é vendido como economia de tempo e redução de erro, sem métricas.

### Gaps
- Não há ranking independente de uso de automações no Brasil (nada da ABComm, E-Commerce Brasil ou Ecommerce na Prática apareceu nas buscas).
- Shopify não publica contagem de instalações por template.

---

## 5. Quais lacunas e reclamações os lojistas PME relatam sobre automação nessas ferramentas?

### Takeaway
A reclamação dominante é a **confiabilidade da sincronização**: estoque que não bate, pedidos que não importam, cancelamentos que não voltam ao ERP, status atualizado na hora errada. Ela aparece junto com suporte lento. Faltar automação incomoda menos do que automação que falha sem avisar.

### Cited Findings
- Avaliações do app Bling na Shopify são majoritariamente negativas:
  - Gerar a nota no Bling arquiva o pedido na Shopify antes de a NF-e ser autorizada.
  - Cancelamentos na Shopify não voltam ao Bling.
  - App "desatualizado" causando problemas de estoque.
  - Falhas na exportação de pedidos e na atualização de preços.
  - Fontes: [Shopify App Store, avaliações do Bling](https://apps.shopify.com/app76902/reviews); [listagem do app](https://apps.shopify.com/app76902)
- Bling + Nuvemshop: a principal crítica resumida é suporte lento e falhas de sincronização de estoque e de instalação (resumo de busca da listagem) — [Nuvemshop App Store, Bling](https://www.nuvemshop.com.br/tienda-aplicaciones-nube/bling)
- Reclame Aqui, Olist: "problemas na integração de estoque e vendas com falha no atendimento telefônico". Estoque puxado de catálogo inativo e vendas do site não contabilizadas — [Reclame Aqui, Olist](https://www.reclameaqui.com.br/olist-oficial/problemas-na-integracao-de-estoque-e-vendas-com-falha-no-atendimento-telefonico_OBQL3lFV-WWe7lLc/). Também "multiempresas e sincronia de estoque, 3 meses sem solução" — [Reclame Aqui, Olist](https://www.reclameaqui.com.br/olist-oficial/problemas-com-multiempresas-e-sincronia-de-estoque-3-meses-sem-solucao_PV87_OHfdOw1EEWE/)
- Reclame Aqui, Conta Azul: "falhas recorrentes na importação de vendas, lentidão e bugs" — [Reclame Aqui, Conta Azul](https://www.reclameaqui.com.br/contaazul/conta-azul-apresenta-falhas-recorrentes-na-importacao-de-vendas-lentidao-e-bugs-em-diversas-funcionalidades_wbtOR3VyBr8W-aeV/)
- Reclame Aqui, integração Ploomes x Omie com "erros críticos" — [Reclame Aqui, Ploomes](https://www.reclameaqui.com.br/ploomes/assunto-reclamacao-urgente-integracao-ploomes-x-omie-com-erros-criticos_qIG5eRWKbxrEC36l/)
- Reclame Aqui, Gestão Click: sincronização ERP–site rodando por dias. O usuário pede para sincronizar só os produtos com movimento de estoque, não o catálogo inteiro — [Reclame Aqui, Gestão Click](https://www.reclameaqui.com.br/gestao-click/sincronizacao-entre-erp-e-site_g0idmq9i8X-HAtzO/)
- Reclame Aqui, Linx/Millennium: falha grave causando problemas de estoque e de integração com o site — [Reclame Aqui, Millennium](https://www.reclameaqui.com.br/e-millennium/falha-grave-nos-sistemas-rp-linx-millennium-causa-problemas-de-estoque-e-integracao-com-site_Aohhbo8Z6u1HUUsY/)
- Cadastro em marketplace: só 13% dos anúncios enviados por ferramentas de integração são aprovados na primeira tentativa (dado interno da Loja Integrada) **[ANTIGO: 2024]** — [Loja Integrada Hub](https://lojaintegrada.com.br/hub/dados-e-automacao-no-e-commerce)
- Lacunas estruturais observadas nas fontes acima:
  - Automações avançadas presas a planos caros: gerenciador automático de pedidos e necessidade de compras só no Impulsione do Tiny (cerca de R$258/mês) — [Wix App Market, Tiny](https://www.wix.com/app-market/tiny-erp/overview).
  - Limite de pedidos importados por plano no Bling (Cobalto: 200 por mês) — [Bling Planos](https://www.bling.com.br/planos).
  - Interface do Flow só em inglês — [Shopify Flow](https://www.shopify.com/my/flow).

### Inferences
- Para PMEs, "automação confiável, que avisa quando falha" parece valer mais do que mais automações. O Shopify já trata isso com templates de monitoramento de erro e execução de teste — [Ajuda Shopify](https://help.shopify.com/en/manual/shopify-flow/create/examples); [Shopify Blog](https://www.shopify.com/blog/flow-automation-updates-2025). Os ERPs brasileiros pesquisados não mostram nada equivalente.
- Há espaço para automações que hoje são só relatório: reposição e compra, alerta de divergência de estoque entre canais, e um construtor de regras em português com IA, que nenhum ERP brasileiro pesquisado oferece e o Flow só tem em inglês.

### Gaps
- As reclamações do Reclame Aqui foram vistas pelos títulos e resumos de busca, não lidas na íntegra. Não há contagem de volume, nota da empresa nem índice de solução.
- Não achei reclamação específica de "pedido duplicado" no Bling.
- Não pesquisei fóruns (Reddit, grupos de lojistas) nem reviews do Capterra ou G2 para Bling, Tiny, Omie e Conta Azul.
