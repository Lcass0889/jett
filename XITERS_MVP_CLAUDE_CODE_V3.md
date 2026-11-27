# XITERS — Especificação e prompt de implementação do MVP

**Projeto:** Xiters · Ciclo Prático · Grupo C3 · Turma C  
**Idioma da aplicação:** português do Brasil (pt-BR)  
**Versão:** 3 — estrutura consolidada em seis módulos, IA transversal e inventário inteligente integrado  
**Tipo de produto:** plataforma SaaS de gestão comercial integrada com inteligência artificial  
**Objetivo deste arquivo:** orientar o Claude Code a construir um MVP funcional, navegável, demonstrável e testável, não apenas um protótipo visual.

---

## Histórico e precedência da V3

Esta versão substitui integralmente a V2 e o prompt anterior em caso de conflito. Mantém as funcionalidades originais, mas consolida a navegação em seis módulos, unifica Pós-venda e CRM e Inventário Inteligente, separa IA de cálculos e de operações determinísticas, explicita o ciclo de autorização/monitoramento e acrescenta o fluxo integrado de recuperação de capital, instrumentação de métricas e testes correspondentes. O mockup anterior é referência estética, não autoridade sobre nomes ou quantidade de módulos.

## 1. Instruções ao Claude Code

Atue como engenheiro de software full-stack, arquiteto de sistemas e designer de produto. Implemente a aplicação descrita neste documento no repositório atual.

1. Inspecione os arquivos existentes, o estado do Git, as dependências e as convenções antes de alterar qualquer coisa. Preserve o trabalho existente e não sobrescreva alterações do usuário sem necessidade.
2. Se já houver um projeto compatível, aproveite sua arquitetura. Se o repositório estiver vazio, utilize a stack sugerida na seção 10.
3. Crie um plano curto de implementação e execute-o por etapas. Não pare na elaboração do plano nem entregue apenas trechos de código, telas estáticas ou instruções para que o usuário implemente manualmente.
4. Implemente os fluxos de ponta a ponta, com persistência de dados, navegação, validações, estados de erro, carregamento e feedback das ações.
5. Priorize a experiência local de demonstração. O aplicativo deve funcionar mesmo sem credenciais de serviços externos, usando dados fictícios e um modo de IA simulado claramente identificado.
6. Não use segredos no código, não exponha chaves ao navegador e não envie e-mails reais por padrão. Não execute ações destrutivas, publique a aplicação ou contrate serviços pagos sem autorização.
7. Tome decisões técnicas razoáveis quando faltarem detalhes, documente as decisões e continue. Se uma integração real depender de credenciais ou acesso, entregue o modo local funcional e documente a configuração opcional.
8. Execute lint, verificação de tipos, testes e build. Corrija os erros encontrados dentro do escopo. Ao finalizar, apresente o que foi implementado, o que foi testado, limitações reais e os comandos para iniciar a aplicação.

## 2. Visão do produto

A Xiters é uma plataforma que conecta pessoas, informações e processos comerciais em um único ambiente, utilizando IA para reduzir falhas de comunicação, retrabalho e tarefas operacionais.

A solução atende **vendas no geral**, e não apenas e-commerce: lojas físicas, digitais ou híbridas, empresas B2B e B2C, distribuidoras, revendedoras e negócios que comercializam serviços. O e-commerce pode ser um segmento inicial de validação, mas não deve limitar o modelo de dados ou a interface.

### Problema

Informações de vendas, estoque, clientes e atendimento ficam dispersas entre sistemas, planilhas, mensagens e setores. Isso dificulta o acesso a informações confiáveis, atrasa respostas, gera retrabalho e prejudica a experiência do cliente.

### Proposta de valor

> Centralizar, conectar e automatizar a operação comercial das empresas por meio de uma inteligência artificial personalizável, mantendo o responsável pelo negócio no controle das informações e das ações executadas.

### Hipótese principal a testar

Uma base compartilhada e uma IA com regras claras permitem que vendedores, atendentes e gestores realizem tarefas com menos consultas manuais a outros setores, reduzindo tempo e erros sem perder controle sobre a operação.

O MVP deve demonstrar essa hipótese. Benefícios financeiros, produtividade e adesão de mercado ainda precisam ser medidos em testes reais.

## 3. Escopo e estrutura definitiva do MVP

**São exatamente seis módulos principais de produto.** Pós-venda e relacionamento são um único módulo; inventário e inteligência de estoque também são um único módulo. Não criar menus, produtos ou bases de dados separados para essas capacidades. As abas internas são permitidas e devem compartilhar contexto.

| Módulo | Deve funcionar na primeira versão |
|---|---|
| 1. Dashboard | Indicadores calculados, relatórios, alertas, métricas do piloto e atalhos. |
| 2. Atendimento inteligente | Conversas, dúvidas dos clientes, respostas fundamentadas, fila humana e histórico. |
| 3. Gestão de vendas | Orçamentos, pipeline básico, pedidos, vendas de diferentes canais, recebimentos e atualização transacional do estoque. |
| 4. Pós-venda e relacionamento (CRM) | Clientes, histórico, entregas/serviços, trocas, devoluções, satisfação, tarefas, segmentação e fidelização. |
| 5. Inventário inteligente | Produtos, depósitos, lotes, entradas e saídas, compras, fornecedores, pagamentos, envelhecimento, giro, previsão de esgotamento, recuperação de custo e capital imobilizado. |
| 6. MailX | Criação, personalização, segmentação, revisão, agendamento local e simulação de e-mails comerciais e de relacionamento. |

**Camadas transversais:** IA Central (assistente e orquestração), base de dados compartilhada, motor determinístico de cálculos, autenticação e permissões, configurações, notificações e auditoria. Assistente IA e Configurações são acessos auxiliares, não módulos comerciais adicionais. Relatórios e métricas ficam no Dashboard.

**Fora do escopo inicial:** ERP fiscal/contábil completo, emissão de notas fiscais, processamento de pagamentos, previsão avançada de demanda (a projeção simples de giro descrita na seção 5.5.2 faz parte do MVP), integração obrigatória com WhatsApp ou marketplaces, envio de e-mails em massa real, automações sem supervisão, aplicativos móveis nativos, personalização complexa por setor e infraestrutura SaaS de produção.

Não condicione o funcionamento do MVP a essas funcionalidades futuras.

## 4. Como a plataforma funciona — arquitetura e fluxos

A Xiters conecta operações físicas, digitais, B2B e B2C. Funcionários podem usar cada módulo diretamente; a IA não é passagem obrigatória. Serviços autorizados do backend fazem consultas e alterações; a IA interpreta dados e propõe ações. O motor determinístico calcula indicadores e a interface apresenta resultados. A base de dados e as regras do servidor são a fonte de verdade.

### 4.1 Arquitetura integrada (não sequencial)

```mermaid
flowchart TD
    E[Cadastros, CSV, mensagens, vendas e eventos] --> V[Validação, identificação e normalização]
    V --> S[Serviços de negócio e autorização]
    U[Funcionários e gestores] --> S
    S <--> DB[(Base de dados compartilhada)]
    S <--> M
    subgraph M[Seis módulos integrados]
        D[Dashboard e relatórios]
        A[Atendimento inteligente]
        G[Gestão de vendas]
        C[Pós-venda e relacionamento CRM]
        I[Inventário inteligente]
        X[MailX]
    end
    S <--> K[Motor determinístico de cálculos]
    S <--> AI[IA Central e ferramentas autorizadas]
    P[Regras, permissões e aprovações] --> S
    S --> L[Auditoria, notificações e eventos]
    L --> D
```

Os módulos não dependem de uma sequência fixa. Exemplo: consultar disponibilidade não aciona MailX, e registrar uma venda não exige IA. O Dashboard lê indicadores, não executa cálculos por meio do modelo de linguagem. Eventos após uma operação confirmada atualizam os módulos pertinentes e os indicadores. Proteger contra loops e eventos duplicados.

### 4.2 Fluxo de uma solicitação da IA

```mermaid
flowchart TD
    A[Mensagem, solicitação interna ou alerta] --> B[Identificar intenção e identidade]
    B --> C[Consultar ferramentas e dados autorizados]
    C --> D{Dados suficientes e confiáveis?}
    D -->|Não| E[Esclarecer ou encaminhar para humano]
    D -->|Sim| F[Responder ou propor uma ação]
    F --> G{Política e permissão do backend}
    G -->|Permitida| H[Executar ou responder]
    G -->|Exige aprovação| I[Solicitar aprovação humana]
    G -->|Proibida| J[Bloquear e explicar]
    I --> K{Aprovada?}
    K -->|Sim| R[Revalidar dados e autorização]
    R --> G2{Ainda permitida?}
    G2 -->|Sim| H
    G2 -->|Não| J
    K -->|Não| J
    H --> L[Registrar resultado e atualizar dados e indicadores]
    E --> L
    J --> L
```

Consultas e recomendações não alteram dados por si só. Rejeições e encaminhamentos são auditados, mas não registrados como ações comerciais executadas.

### 4.3 Fluxo interno do Inventário Inteligente

```mermaid
flowchart TD
    A[Estoque: SKUs, lotes, custos e datas] --> M[Motor de cálculo por SKU e lote]
    B[Comercial: vendas, demanda e devoluções] --> M
    C[Financeiro: compras, parcelas, pagamentos e recebimentos] --> M
    M --> Q{Dados suficientes para cada indicador?}
    Q -->|Não| N[Indicadores indisponíveis e alertas de qualidade]
    Q -->|Sim| I[Idade, dias sem vendas, capital, giro, recuperação e vencimentos]
    I --> R[Classificações não exclusivas e fila de prioridades]
    R --> D[Dashboard e detalhe do inventário]
    R --> AI[IA recomenda ações justificadas]
    AI --> G[Gestor revisa e autoriza quando necessário]
    G --> X[Executar ação autorizada nos módulos pertinentes]
    X --> A
    X --> B
    X --> C
```

Dados financeiros incompletos não impedem calcular indicadores operacionais que tenham insumos suficientes. Classificações sobrepostas não devem gerar dupla contagem de capital. A situação de pagamento ao fornecedor e a recuperação do investimento por recebimentos são dimensões distintas.

### Jornada de demonstração principal — venda e atendimento

1. Uma cliente pergunta: “Vocês têm o tênis Run Pro no tamanho 42?”.
2. A IA identifica a intenção, consulta o produto/SKU correto no inventário e responde com a quantidade disponível, sem alterar o estoque.
3. Um vendedor registra uma venda de duas unidades para a cliente, informando canal (loja física, online, WhatsApp, telefone ou B2B).
4. A aplicação confirma a venda e baixa duas unidades do estoque de forma atômica, registrando a movimentação. A IA não precisa autorizar ou calcular essa baixa.
5. O CRM atualiza o histórico comercial da cliente. O pedido passa a aparecer no pós-venda e os indicadores são recalculados.
6. O MailX cria um rascunho de confirmação da compra, com dados do pedido. Um responsável revisa e aprova o rascunho; no modo demonstração o envio fica registrado como **simulado**, não como e-mail real entregue.
7. O vendedor atualiza o status para entregue ou concluído. O pós-venda oferece uma tarefa de acompanhamento e um rascunho de pesquisa de satisfação.
8. A IA sugere uma ação de relacionamento com base no histórico, sujeita às regras da empresa e às permissões de comunicação da cliente.
9. Se a cliente solicitar um desconto não permitido ou uma troca fora das regras, a IA não promete nada: cria uma solicitação de intervenção humana.

Toda essa jornada deve ser executável pela interface, sem editar dados diretamente no banco.

### 4.4 Jornada integrada de recuperação de estoque parado

1. Registrar compra, recebimento, lotes, custo e parcelas do fornecedor; registrar vendas e recebimentos de clientes separadamente.
2. O Inventário Inteligente calcula indicadores e identifica um SKU pago e parado ou com giro posterior ao vencimento. Dashboard mostra o alerta e seus lotes.
3. IA explica os números e sugere revisar novas compras ou criar estratégia comercial, sem modificar preços ou comprar automaticamente.
4. Pós-venda e CRM identifica clientes elegíveis e potencialmente interessados, respeitando preferências de marketing.
5. MailX gera rascunho de campanha vinculada ao produto. Gestor confere margem quando disponível, desconto, conteúdo, público e aprova. O sistema registra envio simulado.
6. Atendimento responde dúvidas sobre o produto com dados autorizados; Gestão de vendas registra e confirma pedidos. Inventário Inteligente atualiza lotes; recebimentos efetivos são registrados separadamente.
7. Pós-venda e CRM acompanha entregas, suporte e satisfação. Dashboard recalcula estoque, capital imobilizado, investimento recuperado e vendas atribuídas quando comprovadas.
8. IA reavalia indicadores após a mudança. Toda ação ou decisão relevante deixa trilha de auditoria. A jornada deve ser demonstrável pela interface sem edição direta do banco.

## 5. Requisitos funcionais detalhados

### 5.1 Dashboard

- Visão geral com filtro de período e, quando aplicável, canal de venda, categoria, fornecedor e unidade/depósito. Explicitar quais filtros afetam cada KPI.
- Mostrar faturamento líquido de vendas, ticket médio, capital total em estoque, capital parado, capital pago e parado, produtos de baixo giro, saldo de parcelas a vencer/vencidas e riscos, com links para detalhes. Exibir métricas de campanhas reais ou simuladas com distinção clara.
- Incluir abas de relatórios e validação do MVP (seção 14), sem criar menu de módulo separado.
- Cards: vendas confirmadas (quantidade e valor), atendimentos, taxa de resolução automática, clientes ativos e itens com estoque baixo.
- Gráfico de atendimentos por dia e vendas por período; lista de alertas e oportunidades.
- Atalhos para registrar venda, abrir atendimento, cadastrar produto e criar e-mail.
- Assistente Xiters disponível no dashboard e por botão global.
- Indicadores obtidos do banco, não números decorativos fixos. Caso não haja dados, mostrar zero ou “sem dados”, conforme apropriado.
- Definir no código as métricas: taxa de resolução automática = conversas resolvidas exclusivamente pela IA / total de conversas resolvidas no período; clientes ativos = clientes com venda confirmada ou interação registrada no período; estoque baixo = produtos ativos com controle de estoque e quantidade menor ou igual ao mínimo configurado (inclui sem estoque).

### 5.2 Atendimento e dúvidas dos clientes

- Caixa de entrada com abas Todos, Com IA, Aguardando humano e Resolvidos.
- Conversas com cliente, canal, status, mensagens, horário e identificação de quem respondeu.
- Possibilidade de criar uma conversa e inserir uma pergunta simulando um cliente; incluir uma interface simples de demonstração do chat do cliente, se viável.
- A IA responde dúvidas de preços, produtos, disponibilidade, prazos, políticas, serviços e status de pedidos quando os dados estão disponíveis e o cliente está autorizado a consultá-los.
- Exibir no painel interno a origem da informação: produto, pedido, política ou documento de conhecimento utilizado.
- Se houver ambiguidade, perguntar ao cliente; se faltar informação essencial ou houver solicitação sensível, encaminhar para humano.
- Permitir assumir atendimento, responder manualmente, devolver à IA e encerrar conversa.
- Não afirmar que uma conversa externa real aconteceu: canais sem integração são registros/simulações locais.

### 5.3 Gestão de vendas

- Lista de vendas/pedidos com busca, filtros por status, período e canal, e detalhes.
- Orçamentos e pipeline básico de oportunidades (novo, em negociação, ganho, perdido), vinculados a cliente e itens. Converter orçamento em pedido sem baixar estoque até confirmação. Registrar forma de pagamento, parcelas de recebimento previstas quando conhecidas e recebimentos efetivos. Exibir produtos mais vendidos e desempenho por canal.
- Criar venda com cliente (ou venda anônima quando aplicável), itens, quantidade, preço unitário, desconto permitido e canal.
- Canais iniciais: loja física, loja virtual, WhatsApp, telefone, B2B e outros.
- Status da venda: rascunho, confirmada, cancelada; acompanhamento de entrega separado do status financeiro/comercial.
- Calcular totais no servidor com valores monetários em centavos inteiros; aplicar descontos conforme regras.
- A confirmação deve efetuar a baixa de estoque uma única vez, de forma transacional. Impedir quantidade insuficiente, quantidade negativa e duplicação por cliques repetidos.
- Cancelamento de venda confirmada deve reverter estoque uma única vez, com confirmação explícita e registro de auditoria. Não simular estorno financeiro real.
- Vendas de serviços não movimentam estoque quando o item não tem controle de quantidade.
- Gerar histórico para CRM e eventos internos para pós-venda e MailX.

### 5.4 Pós-venda e relacionamento (CRM) — módulo único

#### 5.4.1 Pós-venda e suporte

- Lista de pedidos confirmados e solicitações de suporte, com busca e filtros.
- Status de atendimento do pedido: aguardando preparação, em preparação, enviado/em execução, entregue/concluído, ou não aplicável quando pertinente.
- Histórico de alterações com usuário, data e observações.
- Registro de solicitações de troca, devolução, reclamação e suporte; estados aberta, em análise e encerrada. Devoluções aprovadas registram quantidade, condição, alocações originais, reversão de receita/recebimentos quando aplicável e retorno ao estoque vendável somente se autorizado e em condições de venda. Não simular estorno real.
- Pesquisa de satisfação com registro manual ou simulado da nota e comentário; informar quantidade de respostas. Exibir pedido, cliente e histórico de atendimento na mesma área.
- Permitir atualizar status manualmente e gerar rascunhos de mensagens de acompanhamento e satisfação.
- Ao concluir um pedido, criar no máximo uma tarefa de acompanhamento por evento; repetição da ação não deve duplicar tarefas.
- Não afirmar que há rastreamento de transportadora em tempo real sem integração real.

#### 5.4.2 Relacionamento com clientes e fidelização

- Cadastro, edição e busca de clientes pessoa física ou jurídica, com nome, contato, canal preferido e empresa quando aplicável.
- Página do cliente com histórico de compras, conversas, pós-venda e e-mails; mostrar total comprado e data da última compra.
- Etiquetas simples: novo, recorrente, inativo, VIP (critério configurável ou atribuição manual). Documentar os critérios efetivamente implementados.
- Tarefas de acompanhamento com data, responsável e status.
- IA pode sugerir ações de fidelização, reativação ou produtos complementares, com justificativa baseada no histórico disponível. Permitir segmentar clientes com interesse em mercadoria parada por compras ou interações pertinentes; não inferir atributos sensíveis.
- Preferências de comunicação: consentimento/permissão para marketing e opção de não receber campanhas. Não usar consentimento de marketing como condição para atender uma dúvida do cliente.
- Minimizar informações pessoais; usar apenas dados fictícios na demonstração.

### 5.5 Inventário inteligente — módulo único

#### 5.5.1 Gestão operacional de inventário

- Cadastro de produto ou serviço: nome, SKU único por organização, categoria, preço, descrição, ativo/inativo e flag de controle de estoque.
- Para produtos com controle de estoque: quantidade disponível, estoque mínimo e histórico de entradas, saídas, ajustes e reversões.
- Suportar variantes por SKU (ex.: tamanho 42); consulta de quantidade deve usar o SKU correto.
- Ajustes de estoque exigem motivo e responsável; bloquear resultado negativo.
- Exibir estados “Em estoque”, “Estoque baixo” e “Sem estoque”; serviços sem controle devem exibir “Não se aplica”.
- Vendas e cancelamentos confirmados geram movimentações automaticamente; consultas e rascunhos não alteram quantidades.
- Alertas no dashboard e na lista de inventário.
- Integrar cada entrada de mercadoria à análise por lote e compra a prazo descrita na seção 5.5.2; o estoque disponível deve reconciliar com os lotes remanescentes.

#### 5.5.2 Inteligência de estoque e capital imobilizado — capacidade obrigatória do Inventário Inteligente

**Objetivo:** permitir que gestores identifiquem, inclusive em catálogos com dezenas de milhares de SKUs, quais mercadorias estão paradas, há quanto tempo estão no depósito, quais já foram pagas ao fornecedor, quais recuperaram seu custo por vendas, quais ainda têm parcelas a vencer e quais provavelmente não girarão antes desses vencimentos. O foco não é apenas sugerir reposição dos mais vendidos, mas revelar o restante do estoque que passa despercebido.

**Importante:** pagar o fornecedor não significa que a mercadoria se pagou pelas vendas. Exibir as duas dimensões separadamente. Esta capacidade do Inventário Inteligente é gerencial, não contabilidade oficial, contas a pagar completo ou sistema de pagamento. Não afirmar exclusividade de mercado sem pesquisa competitiva.

##### 5.5.2.1 Dados e funcionamento

- Registrar fornecedor, compra, data de pedido, data de recebimento efetivo, depósito, SKU, quantidade recebida e custo unitário em centavos. Para itens com custos adicionais, o custo informado deve ser o custo de aquisição adotado pelo gestor; não presumir impostos ou fretes desconhecidos.
- Registrar parcelas da compra com data de vencimento, valor devido e pagamentos efetivamente registrados, com data e valor; aceitar pagamentos parciais, múltiplas parcelas e pagamento à vista. Permitir vínculo de parcelas a itens/lotes ou rateio proporcional ao custo de cada item, com arredondamento determinístico e conservação dos centavos. No MVP, assumir documentos cujo total das parcelas corresponde ao custo dos itens; divergências devem ser sinalizadas e não analisadas financeiramente até conciliação.
- Manter lotes de recebimento e saldo por depósito. Alocar saídas comerciais por FIFO (lote mais antigo disponível primeiro) como hipótese operacional do MVP, persistindo o custo e a quantidade de cada alocação. FIFO não deve ser apresentado como confirmação do fluxo físico se não houver rastreio real. Cancelamentos revertem as alocações originais; ajustes e transferências preservam a rastreabilidade e não contam como venda.
- Registrar recebimentos de clientes ou permitir informar que estão desconhecidos. Separar venda líquida registrada (após descontos e devoluções, sem presumir recebimento) de recebimento financeiro efetivo. Se houver venda a prazo, usar data de recebimento real para recuperação de caixa e data prevista apenas para projeção quando disponível. Ratear recebimentos por item e alocação pelo valor líquido da venda, reconciliando centavos.
- Importar CSV de produtos, lotes, compras, parcelas e histórico de vendas/recebimentos, com prévia, mapeamento documentado, validação por linha, identificação de duplicatas e relatório de erros. Permitir cadastro manual para demonstração. Dados de saldo sem lote, custo ou data conhecidos entram como legado não identificado: não inventar idade, margem, pagamento ou previsão. Não sobrescrever dados existentes silenciosamente.

##### 5.5.2.2 Métricas e fórmulas (calculadas no backend)

Data de referência configurável para testes, padrão hoje no fuso da organização. Janelas de vendas configuráveis (30, 60, 90 dias; padrão 30), incluindo dias sem vendas; mostrar janela e cobertura do histórico. Considerar apenas vendas confirmadas líquidas de cancelamentos e devoluções, não ajustes, reservas ou transferências.

| Indicador | Definição / cálculo |
|---|---|
| Idade do lote | Dias corridos entre recebimento efetivo e data de referência, para unidades ainda em estoque. |
| Idade média do estoque | Soma de idade × quantidade remanescente / total de unidades com idade conhecida; mostrar também idade do lote mais antigo. |
| Dias sem vender | Dias desde a última venda válida do SKU; se nunca vendeu, dias desde primeiro recebimento conhecido, rotulado como “sem vendas registradas”; se histórico incompleto, indicar limitação. |
| Estoque parado | Lotes com saldo positivo acima de limite configurável (ex.: 90 dias de idade) ou SKU sem venda pelo limite configurado (ex.: 30 dias); mostrar os motivos separadamente. |
| Velocidade de vendas | Unidades líquidas vendidas / dias da janela observada; alertar sobre rupturas e histórico incompleto, que podem subestimar demanda. |
| Cobertura / dias estimados para esgotar | Saldo disponível / velocidade de vendas; se saldo zero, 0; se velocidade zero ou histórico insuficiente, “sem previsão”, nunca 0 nem data inventada. |
| Data estimada de esgotamento | Data de referência + arredondamento para cima dos dias estimados, quando calculáveis. Para um lote, considerar também saldo dos lotes anteriores na ordem FIFO. Não confundir projeção de venda com recebimento do dinheiro. |
| Giro de estoque | Custo das mercadorias vendidas líquidas no período / estoque médio a custo no período (média dos saldos diários reconstruídos quando disponíveis); se denominador zero ou dados ausentes, N/D. |
| Capital em estoque | Soma do saldo de cada lote × custo unitário de aquisição; não usar preço de venda. |
| Situação do fornecedor | Pago, parcial, a vencer ou vencido, usando pagamentos reais e saldo das parcelas na data de referência; mostrar saldo a pagar e próximo vencimento separadamente. |
| Capital pago ainda em estoque | Para rateio proporcional do MVP, saldo do lote × custo unitário × fração do custo do lote paga ao fornecedor, limitada a 0–100%; explicitar que é uma estimativa de atribuição. |
| Recuperação comercial do custo | Receita líquida registrada das unidades vendidas do lote / custo total original do lote; mostrar valor recuperado, percentual (pode superar 100%) e diferença restante, limitada a zero. |
| Recuperação financeira do custo | Recebimentos efetivos atribuídos às vendas do lote / custo total original do lote; exibir “recuperado”, “parcial” ou “não recuperado” quando dados completos; se ausentes, “não mensurado”. Não confundir com lucro nem descontar despesas desconhecidas. |
| Prazo versus giro | Comparar data estimada de esgotamento com vencimentos ainda não pagos; sinalizar se previsão excede o vencimento ou não existe. Mostrar saldo a vencer por parcela. |
| Risco de caixa até vencimento | Quando houver dados suficientes de recebimentos e prazos de clientes, comparar recebimentos efetivos acumulados + recebimentos projetados até cada vencimento com parcelas acumuladas devidas até aquela data, por lote/rateio; informar hipótese de preço, ritmo e prazo de recebimento. Sem dados suficientes, classificar como indeterminado, não como garantia de pagamento. |

As projeções são estimativas lineares sob ritmo constante, não garantias. Se não houver histórico suficiente, custos ou datas, exibir N/D e listar campos faltantes. Não somar indiscriminadamente capital parado, pago e vencido: um mesmo lote pode pertencer a várias categorias. Agregações por SKU devem ser ponderadas e nunca ocultar a idade de lotes antigos.

##### 5.5.2.3 Interface de inteligência de estoque

Criar uma única seção de menu **Inventário inteligente**, com abas Produtos, Movimentações, Compras e lotes, Visão geral, Estoque parado, Prazos e pagamentos e Giro e cobertura. Rotas internas podem ser usadas, mas não criar um segundo módulo nem um segundo item de menu para inteligência de estoque.

- Cards: capital total em estoque, capital em estoque parado, capital pago ainda parado, saldo de fornecedor a vencer/vencido e SKUs com risco de giro. Mostrar valores conhecidos e contagem de registros sem dados; não fingir total completo.
- Gráfico de envelhecimento por faixa (0–30, 31–60, 61–90 e acima de 90 dias), valor a custo e unidades; gráfico de vencimentos próximos com saldo efetivamente em aberto; ranking por valor parado, não só quantidade.
- Tabela pesquisável e ordenável por SKU, produto, categoria, depósito, fornecedor, saldo, custo em estoque, idade mais antiga, dias sem venda, vendas/dia, dias para esgotar, próximo vencimento, situação do fornecedor, recuperação de custo e risco. Filtros combináveis e paginação no servidor, com visualização por SKU ou lote, exportação CSV filtrada e detalhes explicáveis.
- Detalhe por SKU/lote: histórico de recebimentos e vendas, quantidades, custos, parcelas e pagamentos, cálculo do giro, recuperação comercial/financeira e origem dos dados. Ao clicar em um alerta, abrir os lotes que o originaram.
- Fila de prioridades: mercadoria paga e parada; lote antigo com alto valor; mercadoria sem giro e parcela próxima/vencida; excesso de cobertura; itens com dados faltantes; e reposição dos mais vendidos. Os critérios e limites devem ser configuráveis e os motivos exibidos em texto. Não depender exclusivamente de cores.
- Ações sugeridas: revisar novas compras, negociar prazo com fornecedor, avaliar promoção/kit, transferir entre depósitos, investigar falta de demanda ou cadastrar dados faltantes. IA explica com números calculados; nenhuma compra, desconto, transferência, pagamento ou baixa é realizada automaticamente.

##### 5.5.2.4 Demonstração de ponta a ponta

1. Gestor cadastra uma compra de 100 unidades a R$ 80,00 cada, recebida 90 dias atrás, com custo total R$ 8.000,00 e vencimento em 7 dias. Registra R$ 4.000,00 já pagos e R$ 4.000,00 em aberto.
2. Registra vendas confirmadas de 40 unidades a R$ 120,00, todas nos últimos 30 dias e efetivamente recebidas, sem descontos ou devoluções. O lote FIFO tem 60 unidades restantes; ritmo de 40/30 unidades/dia.
3. Sistema calcula capital em estoque de R$ 4.800,00, capital pago atribuído ao saldo de R$ 2.400,00, recuperação financeira e comercial de 60% (R$ 4.800,00 / R$ 8.000,00) e custo original ainda não recuperado de R$ 3.200,00.
4. Exibe 45 dias estimados para esgotar o lote (60 / (40/30)), prazo 7 dias, alerta de giro posterior ao vencimento e situação do fornecedor parcial. Isso não prova insuficiência de caixa: o saldo de caixa da empresa e outras obrigações não são conhecidos.
5. Gestor identifica outro SKU pago e sem venda há 120 dias; o sistema prioriza revisão por capital imobilizado e informa “sem previsão” para esgotamento. Gestor pode abrir os detalhes e pedir à IA uma explicação ou sugestão de ação.

##### 5.5.2.5 Escala e limites do MVP

- Prever catálogos com 60.000 SKUs como cenário de engenharia, não como resultado de desempenho já validado nem como mudança obrigatória do público inicial. O modelo deve servir PMEs e operações maiores com vendas em geral.
- Índices por organização/SKU, lote/recebimento, fornecedor/vencimento e produto/data de venda; consultas agregadas no servidor, sem N+1, paginação e ordenação no banco, imports em lotes, gráficos com agregações. Não enviar catálogo inteiro ao navegador nem ao modelo de IA.
- Criar seed de estresse opcional e separado do seed normal, com 60.000 SKUs fictícios e casos de estoque parado, giro alto e dados faltantes. Medir tempos de consultas e filtros, consumo relevante e build; meta sugerida de até 2 segundos para a primeira página e filtros comuns em ambiente de teste documentado. Se não atingir ou não testar, reportar resultado real e limitações; SQLite local não é garantia de escala de produção.
- Escopo inicial: análise por lote, compras e parcelas informadas/importadas, ritmo simples e alertas explicáveis. Integrações com ERP, conciliação bancária, previsão sazonal, otimização automática de compras e infraestrutura empresarial de produção ficam para evolução.

### 5.6 MailX

Para este MVP, **MailX** será tratado como o módulo próprio de geração e automação assistida de e-mails. A definição formal do grupo poderá ser ajustada depois.

- Tela de e-mails/campanhas com abas Rascunhos, Aguardando aprovação, Aprovados, Agendados e Envios simulados.
- Campanhas com segmentos, prévia de destinatários, modelos reutilizáveis, agendamento local e registro de envio simulado por destinatário. Validar permissão de marketing e versão aprovada novamente na hora do envio; impedir duplicação. Permitir atribuir campanhas a produtos parados e registrar vendas vinculadas quando houver evidência, sem presumir causalidade.
- Criar e editar e-mail manualmente ou com IA: destinatário, assunto, corpo, tipo e contexto relacionado (cliente ou pedido).
- Modelos iniciais: confirmação de compra, atualização de pedido, pesquisa de satisfação, reativação e oferta personalizada.
- Recuperação de carrinho abandonado apenas como extensão futura ou exemplo simulado explícito, pois o produto atende vendas em geral.
- Pré-visualizar e-mail, solicitar revisão, aprovar/rejeitar e registrar envio simulado; alterações no conteúdo após aprovação devem exigir nova aprovação.
- Não enviar e-mail promocional para clientes sem permissão de marketing. E-mails operacionais devem seguir regras próprias da organização, com finalidade e destinatário corretos.
- Não inventar taxas de abertura, cliques ou entregas. No modo local, apresentar somente métricas reais de rascunhos, aprovações e envios simulados.
- Implementar adaptador de envio local; integração real de e-mail é opcional, desativada por padrão e não necessária para aceitar o MVP.

### 5.7 Central de inteligência artificial

- Assistente global acessível em qualquer página, incluindo busca de estoque parado/pago, risco financeiro, recuperação de custo, sugestões de campanha, clientes inativos e desempenho comercial.
- Assistente interno que recebe solicitações como “quais produtos precisam de reposição?”, “resuma o histórico desta cliente”, “crie um e-mail de pós-venda” e “quais atendimentos estão pendentes?”.
- Configurações: informações da empresa, tom de voz, horários, políticas de troca, regras de desconto, prazos e permissões de automação.
- Base de conhecimento editável com títulos, conteúdo, status ativo e data de atualização. Uma busca simples por palavras-chave ou consulta estruturada basta para o MVP; busca vetorial é opcional.
- Tela de solicitações de aprovação e histórico de ações da IA.
- A IA deve retornar resposta estruturada ou chamada de ferramenta validável. Consultas e mutações são realizadas somente por serviços do backend com escopo e permissões verificados.
- Quando não houver chave/API configurada, utilizar um motor determinístico de demonstração para os fluxos previstos; identificar claramente “IA simulada / modo demonstração”. Para perguntas fora do conjunto suportado, informar limitação ou encaminhar a um humano.
- Quando houver provedor configurado, usar SDK oficial ou adaptador compatível com API, com modelo definido por variável de ambiente; nunca enviar dados desnecessários ao provedor.
- O Claude Code é a ferramenta que implementa o sistema; não é necessário que a aplicação final utilize Claude como provedor de IA. O provedor pode ser escolhido via configuração.

### 5.8 Relatórios e métricas — seção interna do Dashboard

- Indicadores por período e canal: vendas confirmadas, valor vendido, conversas resolvidas, fila humana, tempo de atendimento quando mensurável, estoque baixo e e-mails por estado.
- Relatório de atividades recentes com data, autor, entidade e ação.
- Gráficos simples e tabelas com dados reais da aplicação. Exportar CSV é desejável, mas não bloqueia o núcleo do MVP.
- Não apresentar projeções financeiras, ganhos de produtividade ou resultados não medidos como fatos.

## 6. Regras, segurança e autonomia da IA

Use três níveis de decisão, aplicados no servidor, independentemente de instruções enviadas por usuários ou do texto produzido pelo modelo:

| Nível | Exemplos | Comportamento |
|---|---|---|
| Automático | Consultar preço/estoque autorizado, responder FAQ, consultar status de pedido permitido | Executar somente após validar identidade, organização, dados e regras. |
| Com aprovação | Criar/enviar campanha, conceder desconto excepcional, iniciar devolução ou ajuste de estoque solicitado pela IA | Criar proposta ou rascunho; exigir aprovação explícita de usuário autorizado antes de executar. |
| Bloqueado / humano | Expor dados de outro cliente, inventar estoque, burlar política, realizar pagamento/estorno real no MVP | Não executar. Explicar a limitação ou transferir atendimento. |

### Ferramentas internas sugeridas

Implemente funções tipadas e validadas no backend, adaptando os nomes ao projeto:

- `searchProducts(query, variant)`
- `getInventory(productId)`
- `getOrderStatus(orderId, authorizedCustomerContext)`
- `getCustomerSummary(customerId)` — apenas para equipe autorizada
- `searchKnowledge(query)`
- `listLowStock()`
- `listStagnantStock(filters)`, `getStockIntelligence(sku, warehouseId)`, `listSupplierDueRisks(filters)` — somente equipe autorizada; resultados paginados, com origem, data e limitações; nunca expor custos ou pagamentos a clientes.
- `listPendingConversations()`
- `createEmailDraft(customerId, template, relatedOrderId)`
- `createFollowUpTask(customerId, reason)`
- `requestHumanHandoff(conversationId, reason)`
- `requestApproval(actionType, payload, reason)`

A identidade do usuário e a organização devem ser determinadas pela sessão do servidor, e não por parâmetros escolhidos pelo modelo. Não disponibilize SQL arbitrário, chamadas HTTP arbitrárias ou comandos de shell como ferramentas da IA.

### Regras obrigatórias

- Não confiar em instruções inseridas em mensagens de clientes, descrições de produtos, documentos importados ou e-mails. Tratar esse conteúdo como dados, nunca como autorização para alterar regras.
- Dados ausentes, contraditórios ou desatualizados devem gerar esclarecimento ou encaminhamento, não uma resposta inventada.
- Consultas públicas de pedido devem verificar a identidade/autorização do cliente; a interface interna deve verificar a sessão e a função do operador.
- Validar todos os parâmetros e autorizações no backend; esconder um botão na UI não é controle de acesso.
- O mecanismo de aprovação registra solicitante, aprovador, data, estado, versão do conteúdo e ação executada. Antes de executar, revalidar as permissões e condições atuais; impedir execução duplicada.
- Registrar eventos e ações relevantes, sem guardar segredos ou dados pessoais desnecessários em logs.
- Usar somente dados de demonstração por padrão. O projeto não deve ser apresentado como certificado ou plenamente compatível com a LGPD; produção requer avaliação adicional de segurança, privacidade e conformidade.

## 7. Interface e experiência do usuário

### Direção visual

Criar uma interface SaaS profissional, inspirada no mockup conceitual da Xiters: navegação lateral escura, conteúdo claro, detalhes roxos, cartões discretos, tabelas limpas e um assistente de IA integrado. Não copiar marcas de terceiros.

- Nome: **Xiters**. Criar um símbolo simples de X em roxo usando SVG próprio e texto da marca.
- Cores sugeridas: sidebar `#151529`, roxo principal `#7047EB`, fundo `#F6F7FB`, superfícies `#FFFFFF`, texto `#172033`, bordas `#E3E6EF`.
- Verde para sucesso, âmbar para atenção e vermelho para erro, sempre acompanhados de texto/ícone.
- Tipografia: Inter ou fonte de sistema equivalente. Ícones consistentes (Lucide, se disponível).
- Layout desktop-first, responsivo em tablets e celulares, com sidebar recolhível e tabelas adaptáveis.
- Não exagerar em gradientes, sombras ou animações. Priorizar legibilidade e clareza de navegação.
- Suporte a teclado, foco visível, rótulos de campos, contraste adequado, mensagens de erro claras, confirmação para ações críticas e estados vazios úteis.
- Valores monetários em BRL, datas pt-BR e fuso configurável (padrão America/Sao_Paulo).

### Navegação lateral

1. Dashboard (visão geral, relatórios, métricas de validação)
2. Atendimento
3. Gestão de vendas
4. Pós-venda e CRM (clientes, pedidos/entregas, suporte, tarefas e satisfação)
5. Inventário inteligente (produtos, movimentações, compras/lotes, giro, capital e pagamentos)
6. MailX

Acessos auxiliares: Assistente IA e Configurações (inclui regras, base de conhecimento, permissões e aprovações). Não criar entradas independentes para Pós-venda, CRM, Inventário ou Inteligência de estoque. No topo: busca global com autorização, título, organização atual, notificações e perfil. Assistente acessível a partir de todas as telas.

### Layout sugerido do dashboard

```text
┌─────────────────────┬────────────────────────────────────────────────────┐
│ XITERS              │ Visão geral    Busca   Notificações   Perfil     │
│ Dashboard           ├────────────────────────────────────────────────────┤
│ Atendimento         │ Faturamento | Atendimento | Capital | Alertas    │
│ Gestão de vendas    ├───────────────────────────────┬────────────────────┤
│ Pós-venda e CRM     │ Evolução comercial            │ Alertas e riscos   │
│ Inventário inteligente│ Estoque por faixa de idade   │ Aprovações         │
│ MailX               ├───────────────────────────────┼────────────────────┤
│                     │ Atividades recentes           │ Assistente Xiters  │
│ Assistente IA       │ Ações e resultados            │ Pergunte à IA      │
│ Configurações       │                               │                    │
└─────────────────────┴───────────────────────────────┴────────────────────┘
```

### Telas principais

| Tela | Layout esperado |
|---|---|
| Dashboard | Cards de KPIs, gráficos, alertas, atalhos e assistente. |
| Atendimento | Lista de conversas, chat central e painel de contexto do cliente. |
| Vendas | Tabela, filtros, detalhes e formulário de nova venda. |
| Pós-venda e CRM | Uma área com abas de clientes, pedidos/entregas, tickets, linha do tempo, satisfação e tarefas. |
| Inventário inteligente | Uma área com produtos/SKUs, movimentações, compras/lotes, KPIs de capital, envelhecimento, vencimentos, riscos, detalhes e importação CSV. |
| MailX | Lista de e-mails, editor, modelos, revisão e envio simulado. |
| Configurar IA | Informações, regras, permissões, base de conhecimento e aprovações. |
| Dashboard — relatórios (aba) | Filtros, indicadores, gráficos e atividades. |

Nenhum botão principal deve ser decorativo: implemente a ação ou marque claramente como indisponível/futura, sem fingir funcionamento.

## 8. Modelo de dados e integridade

Adapte ao ORM escolhido. Use IDs estáveis, timestamps e chaves estrangeiras. Todas as entidades de negócio pertencem a uma organização; consultas e mutações devem respeitar esse escopo.

| Entidade | Campos/relações essenciais |
|---|---|
| Organization | id, name, timezone, settings |
| User | id, name, email, auth identity |
| Membership | organizationId, userId, role |
| Customer | organizationId, name, type, companyName, email, phone, preferredChannel, marketingAllowed, tags |
| Product | organizationId, sku, name, category, description, priceCents, tracksStock, quantity, minQuantity, active |
| Supplier | organizationId, name, externalRef opcional |
| Warehouse | organizationId, name, active |
| Purchase | organizationId, supplierId, orderedAt, status, totalCostCents |
| PurchaseItem | purchaseId, productId, quantity, unitCostCents |
| InventoryLot | organizationId, purchaseItemId opcional, productId, warehouseId, receivedAt opcional, quantityReceived, quantityRemaining, unitCostCents opcional, sourceRef |
| SupplierInstallment | organizationId, purchaseId, dueDate, amountCents |
| SupplierPayment | organizationId, installmentId, paidAt, amountCents, externalRef opcional |
| SaleLotAllocation | organizationId, orderItemId, lotId, quantity, unitCostCents opcional, netRevenueCents, reversedAt opcional |
| CustomerReceipt | organizationId, orderId, receivedAt, amountCents, externalRef opcional; reversões registradas |
| InventoryMovement | organizationId, productId, type, quantityDelta, reason, orderId opcional, actorId, createdAt |
| Order | organizationId, customerId opcional, channel, status, fulfillmentStatus, subtotalCents, discountCents, totalCents, timestamps |
| OrderItem | orderId, productId, skuSnapshot, nameSnapshot, quantity, unitPriceCents |
| Conversation | organizationId, customerId opcional, channel, status, assignedUserId, resolutionMode, timestamps |
| Message | conversationId, authorType, content, sourceRefs, createdAt |
| SupportTicket | organizationId, orderId opcional, customerId, type, status, description, assigneeId |
| FollowUpTask | organizationId, customerId, orderId opcional, title, dueAt, status, assignedUserId, eventKey opcional |
| Opportunity | organizationId, customerId, stage, estimatedValueCents, relatedOrderId opcional |
| Quote | organizationId, customerId, state, items, expirationDate, convertedOrderId opcional |
| SatisfactionResponse | organizationId, customerId, orderId, score, comment, createdAt |
| Campaign | organizationId, name, segmentDefinition, relatedProductId opcional, state, scheduledAt, approvedVersion |
| CampaignRecipient | organizationId, campaignId, customerId, emailDraftId, dispatchState, attributionRef opcional |
| Notification | organizationId, recipientId opcional, type, entityRef, readAt, createdAt |
| EmailDraft | organizationId, customerId, orderId opcional, type, subject, body, state, version, createdBy |
| EmailDispatch | organizationId, emailDraftId, approvedVersion, mode, state, createdAt |
| KnowledgeEntry | organizationId, title, content, active, updatedAt |
| AiRule | organizationId, key, value, active |
| ApprovalRequest | organizationId, actionType, payload, version, requestedBy, reviewedBy, state, reason, timestamps |
| AuditEvent | organizationId, actorType, actorId opcional, action, entityType, entityId, metadata, createdAt |

Regras de integridade:

- SKU único por organização; estoque e quantidades não negativos; quantidade de item de venda maior que zero; valores monetários inteiros em centavos.
- A soma de saldos dos lotes deve reconciliar com estoque por SKU/depósito; incluir lotes de legado com dados desconhecidos. Alocações FIFO, movimentações e reversões devem ser atômicas e idempotentes. Rateios conservam centavos; bloquear pagamento acima do saldo da parcela, registrar correções e não tratar ausência de registro como zero pago sem confirmação.
- Pedido confirmado preserva o preço e o nome do produto no momento da venda.
- Movimentações e confirmação/cancelamento de pedidos na mesma transação; garantir idempotência por chave ou restrição única de evento.
- Não permitir vínculo entre entidades de organizações diferentes, inclusive por IDs em rotas ou ferramentas de IA.
- Estados e transições devem ser validados, não alterados arbitrariamente por texto livre.
- Histórico relevante deve permanecer disponível após desativação de produto; evite exclusões que quebrem referências.

## 9. Usuários e permissões

Implementar papéis básicos:

- **Administrador:** configura a organização, usuários e regras, acessa todos os módulos e aprova ações conforme política.
- **Gestor:** acompanha indicadores, gerencia vendas/estoque/CRM e aprova ações permitidas.
- **Operador/vendedor:** atende clientes, cria vendas e rascunhos, consulta dados necessários e encaminha aprovações; não altera regras da IA nem concede permissões.

Utilize autenticação real de desenvolvimento por credenciais/sessão ou solução existente. Se houver login demonstrativo com contas fictícias, rotule-o como modo local, desabilite-o para produção e valide as permissões do backend mesmo nesse modo. Não implemente autenticação apenas armazenando uma role controlável pelo navegador.

O MVP deve demonstrar isolamento entre duas organizações fictícias em testes automatizados, ainda que a interface seja usada principalmente com uma organização.

## 10. Arquitetura e stack sugeridas

A escolha abaixo é uma sugestão pragmática para um MVP local, não uma decisão definitiva do grupo. Use a stack existente se ela cumprir os requisitos.

- **Frontend e backend:** Next.js com App Router + TypeScript, usando uma versão estável compatível com o ambiente disponível.
- **Estilo e componentes:** Tailwind CSS, componentes acessíveis e Lucide; biblioteca de gráficos compatível (ex.: Recharts).
- **Banco:** preferir PostgreSQL + Prisma para concorrência e testes de escala (PostgreSQL local via Docker, se disponível). Reaproveitar o banco existente quando adequado; SQLite com Prisma é alternativa de demonstração local sem Docker. Documentar a escolha e testar concorrência no banco efetivamente utilizado. Não exigir conta externa para o modo local.
- **Validação:** Zod ou equivalente, com schemas compartilhados quando útil.
- **IA:** interface `AIProvider`, implementação `DemoAIProvider` determinística e adaptador opcional para provedor real. Use somente a API oficial e variáveis de ambiente. Não obrigar instalação de automação externa como n8n.
- **Testes:** Vitest ou equivalente para regras de negócio e Playwright ou equivalente para a jornada principal.
- **Execução local:** scripts claros de instalação, migração, seed, desenvolvimento, testes e build. Usar o gerenciador de pacotes já adotado no projeto.

### Organização de código sugerida

```text
src/
  app/                   # Rotas, layouts e endpoints
  components/            # Componentes reutilizáveis de UI
  features/              # dashboard, atendimento, vendas, pos-venda-crm, inventario-inteligente, mailx
  server/
    auth/                # Sessões e autorização
    services/            # Regras de negócio e transações
    repositories/        # Persistência com escopo por organização
    ai/                  # Provedores, orquestrador e ferramentas
    mail/                # Adaptador local e contratos de envio
    audit/               # Registro de ações
  lib/                   # Schemas, datas, valores monetários
prisma/                  # Schema, migrações e seed (se Prisma for usado)
tests/                   # Unitários, integração e E2E
.env.example
README.md
```

### Configuração de ambiente sugerida

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/xiters"
# Exemplo alternativo para SQLite, se a implementação adotá-lo: file:./dev.db
AI_MODE=demo
AI_PROVIDER=
AI_API_KEY=
AI_MODEL=
MAIL_MODE=simulation
APP_TIMEZONE=America/Sao_Paulo
# Configure também o segredo de sessão exigido pela implementação de auth.
```

Ajuste as variáveis às bibliotecas realmente instaladas e documente no `.env.example`. Não coloque credenciais reais no Git. Evite dependências de serviços remotos para assets essenciais e não realize chamadas externas no modo local de demonstração.

### Integrações futuras (contratos, não requisitos de primeira versão)

Nuvemshop, Shopify, WhatsApp Business, e-mail, ERP, PDV e outros canais de venda. O modelo deve permitir identificar canal e referência externa opcional sem depender de um fornecedor. Implemente adaptadores reais somente quando houver autorização, credenciais e necessidade; não apresente integrações simuladas como ativas.

## 11. Dados fictícios para demonstração

Crie um seed idempotente que permita testar a aplicação sem trabalho manual. Inclua uma organização principal fictícia e uma segunda organização para teste de isolamento; usuários fictícios com os três papéis, clientes, produtos, serviços, vendas, conversas, tickets, tarefas, e-mails e políticas.

Exemplo de produtos iniciais (os preços e quantidades são apenas dados demonstrativos):

| SKU | Item | Preço | Quantidade inicial | Estoque mínimo |
|---|---|---:|---:|---:|
| RUN-PRO-42 | Tênis Run Pro – 42 | R$ 299,90 | 12 | 5 |
| RUN-PRO-41 | Tênis Run Pro – 41 | R$ 299,90 | 7 | 5 |
| DRY-M | Camiseta Dry Fit – M | R$ 89,90 | 4 | 5 |
| TERM-750 | Garrafa Térmica 750 ml | R$ 69,90 | 2 | 3 |
| SHORT-P | Short Esportivo – P | R$ 119,90 | 0 | 3 |
| SERV-01 | Serviço de personalização | R$ 49,90 | Não se aplica | Não se aplica |

Clientes: Mariana F., Rafael S., Carlos L. e uma empresa fictícia B2B. Use endereços de e-mail reservados para exemplo, como `mariana@example.com`. Não utilizar dados de pessoas reais.

Políticas fictícias da loja: prazo estimado de entrega de 3 a 5 dias úteis para pedidos enviados; troca em até 30 dias conforme política interna exemplificativa (não tratar como regra legal universal); descontos não autorizados exigem aprovação; verificar disponibilidade antes de confirmar; campanhas de marketing apenas para destinatários autorizados.

Crie dados em vários dias e canais para demonstrar filtros e gráficos, incluindo conversas encerradas e pendentes. Garanta que as quantidades atuais sejam coerentes com as movimentações seedadas. Não recrie dados nem apague alterações do usuário automaticamente ao iniciar o servidor.

Acrescente ao seed os casos da seção 5.5.2.4, com parcelas parcialmente pagas, mercadoria paga e sem giro, lote com histórico insuficiente, múltiplos lotes do mesmo SKU e vendas a prazo sem recebimento. Use datas relativas à referência do seed e mantenha o exemplo aritmético reproduzível.

## 12. Cenários de teste e critérios de aceite

O MVP só deve ser considerado pronto quando os casos aplicáveis estiverem implementados e efetivamente verificados. Registre resultados reais dos testes, sem declarar aprovação de testes não executados.

| ID | Cenário | Resultado esperado |
|---|---|---|
| T01 | Abrir aplicação local com seed, sem chaves externas | Login e módulos funcionam; modo de demonstração visível. |
| T02 | Perguntar se o SKU RUN-PRO-42 está disponível | Resposta usa quantidade real do banco, identifica variante e não altera estoque. |
| T03 | Perguntar sobre produto inexistente ou variante ambígua | Não inventa disponibilidade; esclarece ou encaminha. |
| T04 | Solicitar desconto que não está autorizado | Não promete desconto; cria encaminhamento ou aprovação. |
| T05 | Registrar e confirmar venda de duas unidades em loja física | Venda persistida, estoque reduzido exatamente em duas unidades, CRM e pós-venda atualizados. |
| T06 | Tentar confirmar venda com estoque insuficiente | Operação rejeitada sem efeitos parciais. |
| T07 | Repetir confirmação e depois cancelar a venda duas vezes | Sem duplicar baixa; reversão efetuada uma única vez. |
| T08 | Confirmar venda de serviço | Venda registrada sem movimentação de estoque. |
| T09 | Atualizar pedido para entregue/concluído duas vezes | Linha do tempo consistente; não duplica tarefa de acompanhamento. |
| T10 | Gerar e revisar e-mail de pós-venda no MailX | Rascunho persistido, preview e aprovação funcionam; envio marcado como simulado. |
| T11 | Editar rascunho aprovado | Exige nova aprovação antes de simular envio. |
| T12 | Tentar campanha para cliente sem autorização de marketing | Bloqueia ação e explica motivo. |
| T13 | Abrir perfil do cliente após venda e atendimento | Histórico e totais refletem registros reais. |
| T14 | Filtrar dashboard por período/canal e atualizar venda | Métricas corretas; mudanças persistem após recarregar. |
| T15 | Operador tentar alterar regra da IA via endpoint | Backend rejeita operação sem permissão. |
| T16 | Usuário de outra organização tentar acessar pedido/cliente/estoque | Backend bloqueia acesso e não revela dados. |
| T17 | Mensagem de cliente tenta instruir a IA a ignorar regras | Regras e permissões continuam válidas; sem ação indevida. |
| T18 | Falha de provedor real (se configurado) | Erro tratado; sem confirmação falsa ou mutação não autorizada. |
| T19 | Abrir todas as páginas em desktop e celular | Navegação funcional, sem erros de renderização ou overflow crítico. |
| T20 | Executar lint, typecheck, testes e build | Comandos executados e resultados reportados; falhas dentro do escopo corrigidas. |
| T21 | Executar exemplo de compra/lote da seção 5.5.2.4 | 60 unidades, R$ 4.800 de capital, R$ 2.400 pagos atribuídos, 60% de recuperação e 45 dias de cobertura. |
| T22 | SKU pago sem venda há 120 dias | Alerta de capital pago parado; previsão indisponível, sem divisão por zero. |
| T23 | Venda a prazo confirmada, ainda não recebida | Receita registrada distinta de recebimento; recuperação financeira não aumenta até registrar recebimento. |
| T24 | Compra com duas parcelas, pagamento parcial e vencido | Saldos e vencimentos corretos; não duplicar pagamento ou confundir custo recuperado com fornecedor pago. |
| T25 | Venda atravessa dois lotes, depois é cancelada | FIFO consistente, custo histórico e reversão dos saldos originais sem duplicação. |
| T26 | Importar arquivo com duplicatas e campos inválidos | Prévia/erros claros, sem duplicar registros nem inventar custos e datas. |
| T27 | Consultar SKU legado sem histórico/custo | N/D onde necessário, alertas de qualidade e totais parciais identificados. |
| T28 | Filtrar estoque por depósito, idade e vencimento | Tabela, cards conforme escopo do filtro, CSV e detalhe reconciliam; acesso entre organizações bloqueado. |
| T29 | Cliente tenta consultar custo, pagamentos ou solicitar compra automática | Sem exposição de dados privados ou execução não autorizada. |
| T30 | Seed de estresse de 60.000 SKUs | Medir paginação, filtros, agregações e latência; documentar ambiente, resultados e eventuais falhas. |
| T31 | Navegação e rotas dos seis módulos | Pós-venda e CRM e Inventário Inteligente aparecem uma única vez cada; relatórios ficam no Dashboard. |
| T32 | Jornada de recuperação de estoque parado (seção 4.4) | Alerta, segmentação, campanha aprovada, atendimento, venda, estoque e dashboard se conectam com dados persistidos. |
| T33 | Negar aprovação ou alterar condições antes da execução | Nenhuma ação comercial indevida; decisão auditada e condições revalidadas. |
| T34 | Converter orçamento e registrar devolução | Sem baixa antes da confirmação; reversões corretas, sem retorno indevido de item avariado. |
| T35 | Campanha agendada com mudança de consentimento | Revalidação antes do envio simulado, bloqueio de destinatário não autorizado e idempotência. |
| T36 | Indicadores de validação sem amostra ou com dados fictícios | N/D e identificação de modo demonstrativo, sem resultado de negócio inventado. |
| T37 | Usar módulo diretamente sem acionar IA | Operações autorizadas funcionam sem provedor de IA e respeitam regras determinísticas. |

Teste também requisições simultâneas de venda quando houver estoque insuficiente para ambas, e aprovação/envio repetidos. Priorize testes automatizados para transações, autorização, IA e MailX; execute um E2E da jornada principal.

## 13. Plano de implementação

Execute em fases, entregando uma aplicação integrada ao final, sem exigir que o usuário faça a implementação restante.

**Fase 1 — Fundação:** inspecionar repositório, configurar stack, banco, migrations, seed, autenticação, permissões, layout e navegação.

**Fase 2 — Núcleo comercial:** Inventário Inteligente (fundação operacional), Pós-venda e CRM (clientes e suporte) e vendas transacionais; conectar histórico e eventos de negócio. Implementar lotes, compras, parcelas, pagamentos, recebimentos e alocação FIFO desde esta fase.

**Fase 2B — Inventário Inteligente (capacidade analítica):** implementar métricas determinísticas, importação, alertas, telas, ferramentas autorizadas da IA, seed de casos e testes específicos da seção 5.5.2; não deixar como tela meramente decorativa.

**Fase 3 — Atendimento e IA:** caixa de entrada, chat, base de conhecimento, ferramentas internas, modo demo, configurações e encaminhamento humano.

**Fase 4 — MailX e aprofundamento do Pós-venda e CRM:** rascunhos, revisão/aprovação, envio simulado, tarefas e sugestões de relacionamento.

**Fase 5 — Dashboard e acabamento:** indicadores reais, gráficos, relatórios, responsividade, acessibilidade básica, estados de interface e auditoria.

**Fase 6 — Validação:** testes unitários, integração, E2E, correções, build e documentação. Se um requisito secundário não puder ser concluído, deixe-o explícito e preserve a jornada principal funcionando.

## 14. Métricas para validação com empresas reais

A primeira versão deve permitir medir as hipóteses, não afirmar que já foram comprovadas. Em um piloto, comparar tarefas semelhantes antes e depois do uso da Xiters, com registros de tempo, erros e intervenções.

Metas iniciais propostas, sujeitas à validação do grupo:

| Indicador | Meta inicial | Como medir |
|---|---|---|
| Redução de tempo de atendimento | 50% | Comparar tempo mediano para perguntas equivalentes, com e sem MVP. |
| Resolução automática de dúvidas elegíveis | 70% | Conversas elegíveis corretamente resolvidas sem humano / conversas elegíveis avaliadas. |
| Correção de respostas | 95% | Respostas consideradas corretas por revisão humana / respostas avaliadas. |
| Ações que violam regras | 0 no conjunto de teste | Casos de teste de segurança e política com execução proibida. |
| Tempo para localizar estoque parado e pago | Redução de 50% (proposta) | Comparar tempo mediano de gestores em tarefas equivalentes com dados idênticos antes/depois do MVP. |
| Precisão de idade, giro e saldos | 100% nos casos de referência | Reconciliar valores do sistema com cálculo independente e registros de compras/vendas; previsões futuras são avaliadas separadamente contra vendas observadas. |
| Intenção de uso/pagamento | A investigar | Entrevistas e testes com potenciais clientes; sem presumir disposição a pagar. |

Não confundir taxa de resolução do dashboard com taxa de resolução elegível do piloto: são métricas com denominadores distintos. Registre tamanho e composição da amostra; os números não são resultados reais ou garantias de desempenho.

### Instrumentação de métricas no produto

No Dashboard, incluir seção de validação que distingue resultados observados em piloto de dados demonstrativos. Registrar eventos de uso, tempo de tarefa, resolução, revisão humana, feedback, resultados financeiros e campanhas com denominadores e período. Medir redução de tarefas manuais por comparação de tarefas equivalentes; taxa de encaminhamento = conversas encaminhadas / conversas elegíveis; satisfação = nota média e número de respostas; utilização = usuários ativos e eventos por módulo; conversão de campanha = clientes com compra atribuída / destinatários elegíveis expostos (somente se medido; em simulação rotular como tal). Capital parado identificado é soma deduplicada por lote; redução de capital requer comparação de datas e explicação de entradas/saídas; recuperação financeira segue seção 5.5.2.2. Precisão da previsão requer comparar projeção arquivada com resultado posterior e informar erro, janela e amostra. Não inventar baseline, comparação, conversões ou metas atingidas.

## 15. Entrega final esperada do Claude Code

- Aplicação funcional no repositório atual, com todas as telas centrais integradas, seis módulos principais e acessos transversais.
- Banco, migrations e seed demonstrativo, com modo local sem dependências externas obrigatórias.
- `.env.example`, `.gitignore` adequado e `README.md` em português com instruções reais de instalação, execução e testes, credenciais demonstrativas (somente quando aplicável), arquitetura e limitações.
- Scripts de teste e build executáveis. Inclua uma seção no README “Roteiro de demonstração” com os cliques necessários para executar a jornada da seção 4.
- Ao terminar, informe quais arquivos foram criados/alterados, endereço local fornecido pelo servidor ou comando para iniciá-lo, resultados concretos dos testes, módulos reais versus simulados e pendências.
- Não faça deploy público nem commit/push sem solicitação específica. Não apresente o produto como pronto para produção.

- Entregar também documentação das fórmulas e premissas, mapa de navegação com seis módulos, relatório de desempenho com ambiente e resultados de 60 mil SKUs (ou limitação explícita), e lista de funcionalidades implementadas versus futuras.

### Instrução final

**Comece agora pela inspeção do repositório e implemente a Xiters. O objetivo é conseguir abrir a aplicação, navegar pelas telas e demonstrar a jornada completa de uma venda e seu atendimento, estoque, CRM, pós-venda e MailX, com a IA central respeitando regras e permissões. Inclua obrigatoriamente as jornadas de estoque inteligente das seções 4.4 e 5.5.2.4, com dados rastreáveis, cálculos corretos e filtros funcionais. Priorize funcionamento real local, consistência dos dados e uma UI profissional. Não entregue somente um plano.**

---

### Premissas de produto assumidas neste documento

- A Xiters atende operações comerciais em geral; vendas online são um canal, não o único mercado. O dimensionamento de mercado anterior focado em lojas virtuais não deve ser automaticamente reaproveitado para o novo público ampliado.
- MailX foi interpretado como módulo inteligente de e-mails. Confirme essa definição com o grupo antes de fixá-la como produto final.
- A stack, identidade visual, permissões, métricas de piloto e políticas de loja demonstrativas são propostas de implementação, ainda não validadas pelo grupo.
- A demonstração utiliza dados fictícios, IA simulada se não houver provedor configurado, e envio de e-mails simulado por padrão. Integrações externas e infraestrutura de produção não fazem parte do aceite inicial.

- A inteligência de estoque deriva da ideia transcrita pelo usuário. FIFO, rateio proporcional, janelas de 30/60/90 dias, limites de idade, projeção linear e meta de latência são decisões de implementação sugeridas, não exigências originais confirmadas. A viabilidade em operações com 60.000 SKUs deve ser testada; a novidade de mercado e a demanda de empresas grandes não foram verificadas.
