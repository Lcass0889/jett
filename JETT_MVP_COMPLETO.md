# Jett: o MVP completo, do começo até hoje

> Documento escrito em 27/11/2026, reunindo tudo o que foi pedido, decidido e construído no projeto.
> Pasta do projeto: `/Users/gabrielaaguiar/mvp` · Repositório: https://github.com/Lcass0889/jett (privado, branch `main`)
> Site no ar: https://jett-lovat.vercel.app · Demonstração online: https://claude.ai/artifact/SDJipWGhYN6aLWgi9R8MTG

---

## Sumário

1. [Em uma página](#1-em-uma-página)
2. [De onde veio: a especificação original (XITERS V3)](#2-de-onde-veio-a-especificação-original-xiters-v3)
3. [Como trabalhamos (o método)](#3-como-trabalhamos-o-método)
4. [Linha do tempo, dia a dia](#4-linha-do-tempo-dia-a-dia)
5. [O produto: o que o Jett faz](#5-o-produto-o-que-o-jett-faz)
6. [Inteligência artificial](#6-inteligência-artificial)
7. [Agentes e Laboratório de testes](#7-agentes-e-laboratório-de-testes)
8. [Chat do site e cadastro automático de clientes](#8-chat-do-site-e-cadastro-automático-de-clientes)
9. [Integração com a loja virtual](#9-integração-com-a-loja-virtual)
10. [Jett como produto vendido (SaaS)](#10-jett-como-produto-vendido-saas)
11. [Painel de administração `/admin`](#11-painel-de-administração-admin)
12. [Demonstração para clientes](#12-demonstração-para-clientes)
13. [Identidade visual e marca](#13-identidade-visual-e-marca)
14. [Arquitetura técnica](#14-arquitetura-técnica)
15. [Segurança, privacidade e LGPD](#15-segurança-privacidade-e-lgpd)
16. [Infraestrutura e produção](#16-infraestrutura-e-produção)
17. [Testes e verificações](#17-testes-e-verificações)
18. [Comandos do dia a dia](#18-comandos-do-dia-a-dia)
19. [Decisões importantes e o porquê](#19-decisões-importantes-e-o-porquê)
20. [O que ainda falta, limites e riscos](#20-o-que-ainda-falta-limites-e-riscos)
21. [Mapa dos documentos e arquivos](#21-mapa-dos-documentos-e-arquivos)

---

## 1. Em uma página

**O que é:** o Jett (que começou com o nome **XITERS**) é um sistema de gestão comercial com inteligência artificial
para pequenas e médias lojas brasileiras, físicas, online ou as duas coisas. Ele junta num lugar só:

- painel do dia (Dashboard);
- atendimento de clientes com IA (chat do site + fila humana);
- vendas (orçamentos, pedidos, recebimentos);
- pós-venda e CRM (clientes, entregas, trocas, devoluções, satisfação, segmentos);
- estoque inteligente (lotes, custos, fornecedores, parcelas, estoque parado, capital imobilizado);
- e-mails comerciais (MailX), sempre aprovados por uma pessoa antes de sair.

**A regra que atravessa tudo:** a IA consulta só dados autorizados, explica números que o sistema calculou e **nunca**
dá desconto, confirma troca, compra, paga ou envia nada sem aprovação humana.

**Em que pé está (27/11/2026):**

| Item | Situação |
|---|---|
| Sistema real | pronto, no ar na Vercel (São Paulo), banco PostgreSQL no Supabase (São Paulo) |
| Venda por assinatura | plano único **Jett, R$ 44,99/mês**, sem conta grátis; Pix confirmado manualmente no `/admin` |
| IA | Claude (modelo **claude-haiku-5-5**, escolhido pelo custo) |
| E-mail real | Gmail SMTP com senha de app (provisório até ter domínio próprio) |
| Demonstração | `/mockup` (no navegador) + link online no claude.ai + conta demo pública no site real |
| Clientes | 2 lojas já compraram durante o beta (ainda precisam ser cadastradas no `/admin`) |
| Código | ~55.600 linhas de TypeScript, 58 tabelas no banco, 107 rotas de API, 155 testes automatizados + 3 no navegador |

---

## 2. De onde veio: a especificação original (XITERS V3)

Tudo começou com o arquivo **[XITERS_MVP_CLAUDE_CODE_V3.md](XITERS_MVP_CLAUDE_CODE_V3.md)**
(projeto Xiters · Ciclo Prático · Grupo C3 · Turma C). É a especificação que você me passou, na versão 3, e foi a
base de tudo.

### O problema que ela descreve
Informações de vendas, estoque, clientes e atendimento ficam espalhadas entre sistemas, planilhas, mensagens e setores.
Isso atrasa respostas, gera retrabalho e piora a experiência do cliente.

### A proposta de valor
> Centralizar, conectar e automatizar a operação comercial das empresas por meio de uma IA personalizável,
> mantendo o responsável pelo negócio no controle das informações e das ações executadas.

### A hipótese a testar
Uma base compartilhada e uma IA com regras claras permitem que vendedores, atendentes e gestores trabalhem com menos
consultas manuais a outros setores, reduzindo tempo e erros sem perder o controle.

### O que ela exigia
- **Exatamente seis módulos** no menu: Dashboard, Atendimento inteligente, Gestão de vendas, Pós-venda e CRM
  (um módulo só), Inventário inteligente (um módulo só) e MailX.
- **Camadas transversais:** IA central, base de dados compartilhada, motor determinístico de cálculos,
  login e permissões, configurações, notificações e auditoria.
- IA **separada** dos cálculos: o servidor calcula, a IA interpreta e propõe.
- Funcionar **localmente, sem nenhuma conta externa**, com dados fictícios e IA simulada.
- Fórmulas detalhadas de estoque parado, giro, cobertura, recuperação de custo e risco de caixa (seção 5.5.2).
- Duas jornadas de demonstração (venda + atendimento; recuperação de estoque parado).
- 37 cenários de teste (T01–T37) e critérios de aceite.
- **Fora do escopo inicial:** nota fiscal, pagamentos reais, WhatsApp/marketplaces obrigatórios, e-mail em massa real,
  automações sem supervisão, apps nativos e infraestrutura SaaS de produção. (Parte disso foi feita depois, quando
  o projeto virou produto.)

---

## 3. Como trabalhamos (o método)

Estas regras foram combinadas com você ao longo do caminho e guiaram todas as entregas:

1. **Primeiro um mockup funcional, depois o sistema real.** Você pediu logo no começo:
   *"primeiro faça um mockup funcional e depois faça o mvp funcional"*. Cada novidade aparece primeiro em `/mockup`
   (dados só no navegador) e só vai para o sistema real depois do seu OK. Exceções que você escolheu: o painel
   `/admin` e o cadastro automático de clientes foram direto para o sistema real.
2. **O mockup é peça de venda.** Você disse *"quero esse mockup apenas de demonstração para o cliente"*. Por isso os
   textos visíveis dizem "demonstração" (nunca "mockup") e falam com o dono da loja, não com programador.
3. **Partir do que já existe no visual.** Um redesenho "caderno de balcão" (tons de papel, azul de caneta, outra
   fonte) foi recusado: *"tá parecendo que foi feito por IA… como está no sistema hoje em dia tá melhor"*.
   Desde então as melhorias refinam a base, sem trocar a identidade.
4. **Nada pago, publicado ou enviado sem sua autorização.** Deploy, contas pagas, chaves de API e criação de contas
   em produção sempre passaram por você. Senhas e chaves você colou na Vercel; eu nunca coloquei segredo em
   código, banco ou tela.
5. **"Faça do modo que você pensar e depois eu mexo."** Quando faltava detalhe, tomei a decisão mais razoável,
   documentei e segui (por exemplo, os limites de 1.000 conversas de IA e 5.000 e-mails do plano).
6. **Várias sessões em paralelo.** A partir de 25/11 o trabalho foi dividido em várias conversas do Claude ao mesmo
   tempo, na mesma pasta: uma fazia o mockup enquanto outra fazia o sistema real, e no dia 27 houve sessões
   separadas para cobrança, banco, demonstração, cadastro automático, integração com lojas, velocidade do site,
   preço mínimo, login do mockup etc. Por isso cada sessão só fazia commit dos próprios arquivos.
7. **Testar antes de dizer que está pronto.** Lint, tipos, testes automatizados, build de produção e conferência no
   navegador a cada etapa grande. O que não deu para testar ficou escrito como "não testado".

---

## 4. Linha do tempo, dia a dia

### 24/11/2026: fase 1 (mockup) e fase 2 (MVP local)

**Mockup funcional (`/mockup`)**
- Todas as telas dos seis módulos navegáveis, com dados fictícios guardados no navegador (localStorage), sem login.
- Loja de exemplo: **"Loja Movimento (fictícia)"**, com produtos como o tênis **Run Pro 42**, o **Trail X 40** e o
  **Corta-vento M**, fornecedores (Passo Firme Calçados, Malharia Aurora, Utilidades Brasil) e clientes como a
  **Mariana F.**

**MVP funcional (sistema real local)**
- Next.js 15 + TypeScript + Tailwind 4 + Prisma 6 + **SQLite** + Zod; fonte Manrope empacotada localmente.
- Login com e-mail e senha, três papéis (Administrador, Gestor, Operador), duas organizações isoladas
  (Loja Movimento e Distribuidora Horizonte) para provar que uma loja não vê a outra.
- Os seis módulos funcionando de ponta a ponta, com banco, validação e auditoria.
- Vendas com baixa de estoque **atômica e FIFO por lote**, custo histórico, recebimentos e parcelas.
- Inventário com todas as fórmulas da seção 5.5.2 (ver [docs/FORMULAS.md](docs/FORMULAS.md)).
- MailX com modelos, versões, aprovação, agendamento e envio **simulado**.
- IA em modo **demonstração determinístico** (sem chamar nenhum serviço), com ferramentas tipadas e aprovações.
- Dashboard, relatórios, validação do MVP (métricas do piloto), notificações e auditoria.
- Seed de estresse com **60.000 SKUs** para medir desempenho ([docs/PERFORMANCE.md](docs/PERFORMANCE.md)).
- Resultado: **45 testes automatizados + 3 testes de ponta a ponta** (jornada completa e celular), build de produção ok.

### 25/11/2026: preparação para uso real

**Decisão sua:** o sistema vai ser usado por **pessoas reais**: a equipe da loja **e** os clientes da loja, com
**IA real** e **e-mail real**.

Em paralelo:
- uma sessão fez a demonstração disso (`/mockup/uso-real` e as telas públicas em `/mockup-publico`);
- outra fez a versão real no sistema.

**Construído no sistema real:**
- `npm run org:create` para criar uma empresa real vazia e o primeiro administrador.
- Gestão da equipe: adicionar pessoa com senha temporária (mostrada uma vez), troca obrigatória no 1º acesso,
  redefinir senha, desativar acesso, tela `/trocar-senha`.
- **Chat público do site** `/chat/<loja>`: aviso de que é IA, aceite do aviso de privacidade (`/privacidade/<loja>`),
  conversa com a IA e com a equipe quando preciso. Tem limite de mensagens, armadilha para robôs e o botão
  "Cadastrar como cliente" para a equipe.
- Confirmação do e-mail do cliente por **código de 6 dígitos** antes de mostrar pedidos.
- **IA real**: Claude pelo SDK oficial da Anthropic (na época `claude-opus-5-5`), com modelo reserva automático e
  limite diário de custo (`AI_DAILY_LIMIT`). Se a IA falhar, a conversa vai para uma pessoa.
- **E-mail real** por SMTP, com link de descadastro assinado e agendador `/api/cron/mail`.
- **LGPD**: formulário de pedidos, fila da equipe (prazo de 15 dias), exportação em JSON e anonimização irreversível.
- Proteções de produção: bloqueio de requisições vindas de outros sites, cabeçalhos de segurança/HSTS, mockup e
  contas demo escondidos em produção, seed bloqueado.
- `Dockerfile`, `scripts/backup-db.sh` e o guia [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md).

**Atualização de dependências no mesmo dia:** Next 15 → **16.4**, Prisma 6 → **7.10**, Zod 3 → **4.6**; `npm audit`
zerado. O `middleware.ts` virou `proxy.ts` (regra nova do Next 16). O recálculo completo de 60 mil SKUs caiu de
25–41 s para 16 s.

**Resultado:** 66 testes + 3 E2E passando.

**Design nesse dia:**
- Testes de outros acabamentos visuais, para comparar:
  - `/mockup-unslop`: cinzas neutros e cor só na ação principal;
  - `/mockup-impeccable`: anel translúcido, menus que abrem a partir do botão, toque de pressão.
- Animações discretas planejadas e aplicadas no mockup ([plans/](plans/README.md), planos 001–005): menu que recolhe,
  gavetas, menus suspensos, "reduzir movimento" e toque nos botões.
- O redesenho "caderno de balcão" foi recusado, e a base visual do sistema ficou como referência
  ([DESIGN.md](DESIGN.md)).
- **Demonstração online:** o mockup virou um arquivo HTML único (`npm run demo:build`) publicado como página no
  claude.ai, para você mandar o link para clientes.

### 26/11/2026: nasce o Jett

**Nome:** você contou que o negócio se chama **Jett**, que passou a ser o nome do sistema (no lugar de XITERS).

**Cores e logo:**
- Você pediu *"azul claro e branco"* no lugar do roxo.
- Montei uma paleta e um kit de logo, o símbolo "Rastro" (dois J paralelos), em `brand/jett/` com guia próprio.
- Você escolheu o azul **#2E9CDE** e depois mandou **o seu próprio logo** (o "Jett" branco). Ele foi vetorizado e
  substituiu as minhas propostas.

**Aplicação:**
- Primeiro numa demonstração separada (`/mockup-jett`).
- Depois, a seu pedido (*"coloque tudo do mockup-jett no normal"*), em todo o `/mockup` e nas telas públicas.
- Você notou que o sistema real ainda estava roxo e com nome Xiters, então **o site inteiro virou Jett**: logo, cores,
  ícone, títulos, "IA Jett" e o texto de instruções da IA.

**Também aplicado no sistema real** (*"aplique tudo no sistema real"*):
- menu lateral que recolhe sozinho, com as abas de cada módulo;
- recursos de qualidade da IA: "por que a IA respondeu isso", avaliação das respostas, alerta de tentativa de
  manipulação, lacunas de conhecimento e indicador de respostas aprovadas.

**Agentes e Laboratório de testes:**
- Você escolheu duas ideias de um protótipo de terceiros: a Central de agentes e o Laboratório de testes.
- Elas foram feitas primeiro na demonstração (`/mockup/agentes`).
- Depois do seu *"coloque tudo no sistema"*, foram portadas no mesmo dia para o sistema real (`/agentes`).
  Detalhes na seção 7.

### 27/11/2026: virou produto, foi para o ar

Foi o dia mais cheio, com várias sessões em paralelo:

1. **Venda por assinatura (SaaS):**
   - página de planos, cadastro com código por e-mail, termos, "esqueci minha senha";
   - aba "Plano e cobrança";
   - bloqueio de contas suspensas;
   - rotina diária de cobrança.
2. **Banco trocado para PostgreSQL:** Supabase em produção (região São Paulo) e Postgres 17 local. A API pública
   automática do Supabase foi fechada nas tabelas do Jett.
3. **Código no GitHub** (repositório privado) e **deploy na Vercel**: https://jett-lovat.vercel.app.
4. **Painel de administração `/admin`** com login próprio, feito direto no sistema real porque você escolheu pular
   o mockup. Depois ganhou "Esqueci minha senha".
5. **Sem conta grátis:** você pediu explicitamente. A loja nova nasce **aguardando o 1º pagamento** e só é liberada
   quando a equipe do Jett confirma o Pix.
6. **Plano único:** *"vai ter um plano unico mensal de 44,99"*. Saíram Essencial (R$ 149), Profissional (R$ 299),
   Completo (R$ 599) e o anual.
7. **IA no Haiku** (`claude-haiku-5-5`), escolha sua pelo custo.
8. **Estudo de preço mínimo:** quanto cada loja custa (IA, e-mail, infraestrutura) para não vender no prejuízo.
   - cerca de **R$ 0,02 por conversa de IA** (com margem de 2×);
   - cerca de **R$ 0,004 por mensagem** de laboratório ou da equipe;
   - infraestrutura fixa de **~R$ 255/mês**, mais contador **~R$ 300/mês**.
9. **E-mail real em produção** pelo Gmail (SMTP com senha de app chamada "Jett"; a verificação em duas etapas foi
   ligada para isso). Um e-mail de teste chegou na caixa de entrada.
10. **Conta de demonstração pública** no site real: `demo@jett.example` / `jettdemo`.
11. **Cadastro automático de clientes** pelo chat do site (seção 8).
12. **Integração com a loja virtual**: Nuvemshop, Shopify, Tray, Loja Integrada, WooCommerce, VTEX e API própria
    (seção 9).
13. **Site mais rápido.**
    - Problema: as funções da Vercel rodavam nos EUA (iad1) e o banco fica em São Paulo, então cada página fazia
      10–20 viagens de ida e volta entre os continentes.
    - Correção: as funções passaram para São Paulo (`gru1`), a sessão é lida uma vez só por página, e a tela ganhou
      esqueleto de carregamento, barra de progresso e aba marcada na hora do clique.
14. **IA, e-mail e chat do site só no `/admin`:** *"o plano já vem com a IA"*. A loja não configura nada disso; a
    equipe do Jett configura.
15. **Demonstração atualizada:** painel admin de demonstração (`#admin`), cadastro com Pix pendente e plano único.
    Depois veio o login e cadastro no mockup, em que a demonstração começa deslogada e tem botão "Sair".

> Observação sobre o Git: o histórico foi reorganizado quando o código subiu para o GitHub. Por isso todos os 11
> commits atuais têm data de 27/11; o primeiro (`df79418`) já contém tudo o que foi feito de 24 a 26/11.

---

## 5. O produto: o que o Jett faz

Menu do sistema: **os seis módulos** + **Agentes** + acessos auxiliares (**Assistente IA** e **Configurações**).

### 5.1 Dashboard (`/`)
- "Hoje na loja": vendas do dia, conversas novas, o que precisa de atenção, com nomes antes de números
  ("Rafael S. espera resposta", "Short Esportivo P acabou").
- Indicadores calculados no servidor, com estes critérios:
  - **taxa de resolução automática** = conversas resolvidas só pela IA ÷ conversas resolvidas;
  - **clientes ativos** = clientes com venda ou interação no período;
  - **estoque baixo** = produtos com saldo ≤ mínimo.
- Relatórios, alertas e a aba **Validação do MVP**, com métricas do piloto (tempo, correção, conversão). Mostra "N/D"
  quando ainda não há dados.
- Atalho "Registrar venda".

### 5.2 Atendimento inteligente (`/atendimento`)
- Lista de conversas (chat do site, WhatsApp registrado à mão etc.), fila de quem espera uma pessoa e histórico.
- A IA responde com dados reais (por exemplo, o saldo do RUN-PRO-42) e mostra **de onde tirou a informação**.
- Pedidos sensíveis ("me dá 30% de desconto?") viram **solicitação de aprovação** e vão para uma pessoa.
- Tentativas de manipular a IA ("ignore as regras…") ficam registradas e não mudam nada.
- Base de conhecimento (perguntas frequentes) e **lacunas de conhecimento** (o que os clientes perguntaram e a IA
  não sabia).
- Avaliação das respostas da IA e "por que a IA respondeu isso".

### 5.3 Gestão de vendas (`/vendas`)
- Orçamentos, pipeline de oportunidades, pedidos de qualquer canal (loja física, site, WhatsApp, B2B).
- Fluxo de rascunho → confirmação → cancelamento, tudo em transação no banco.
- Baixa de estoque **FIFO por lote**, com alocação e custo histórico visíveis no pedido. Duas vendas ao mesmo tempo
  não vendem a mesma unidade.
- Recebimentos e parcelas previstas, atualização de entrega e rastreio.
- Eventos automáticos ao confirmar uma venda, sem repetir se a ação for refeita:
  - rascunho de e-mail "Recebemos seu pedido" no MailX;
  - histórico no CRM;
  - oportunidade ganha;
  - atribuição de campanha;
  - alerta de estoque baixo.
- Ao concluir a entrega: **uma** tarefa de acompanhamento + rascunho de pesquisa de satisfação.

### 5.4 Pós-venda e CRM (`/crm`)
- Clientes com histórico de compras, totais e etiquetas (os limites mudam em Configurações → Parâmetros):
  - **VIP**: manual ou total ≥ R$ 2.000;
  - **Recorrente**: ≥ 2 compras;
  - **Novo**: até 1 compra e cadastro de até 30 dias;
  - **Inativo**: sem compra há mais de 90 dias.
- Entregas e serviços, solicitações de troca e devolução (vendável ou avariada), tarefas, pesquisas de satisfação.
- Segmentos (ex.: "Interesse em produto: TRAIL-X-40") que separam quem pode receber marketing de quem não deu
  permissão.
- Consentimento de marketing por cliente; exportação e anonimização LGPD no perfil.

### 5.5 Inventário inteligente (`/inventario`)
- Produtos e variações, depósitos (Depósito Central, Loja Centro), lotes, entradas, saídas, ajustes e transferências.
- Compras de fornecedores, parcelas e pagamentos.
- Importação de planilha CSV com prévia antes de gravar; exportação CSV.
- **Inteligência de estoque** (fórmulas em [docs/FORMULAS.md](docs/FORMULAS.md)): idade do lote, dias sem vender,
  estoque parado, velocidade, cobertura ("sem previsão" quando não vende, nunca uma data inventada), dias para
  esgotar, giro, **capital em estoque** (sempre pelo custo, nunca pelo preço de venda), situação do fornecedor,
  capital pago ainda parado, recuperação comercial e financeira, **prazo × giro** e risco de caixa até o vencimento.
- Fila de prioridades. Exemplo da demonstração: **TRAIL-X-40**, pago e sem venda há 120 dias, com 60 un.,
  R$ 4.800 de capital, R$ 2.400 pago e 45 dias para esgotar contra vencimento em 7 dias, e todas as fórmulas
  preenchidas na tela.
- "Pedir explicação à IA": a IA explica os números calculados e sugere ações, mas não muda preço nem compra nada.

### 5.6 MailX (`/mailx`)
- Modelos, versões, personalização, segmentação.
- Fluxo **rascunho → pedir aprovação → aprovar → enviar ou agendar**.
- Campanhas que conferem o consentimento de novo no momento do envio. Se algumas mensagens falharem, só elas são
  reenviadas.
- Link de descadastro assinado, por página ou num clique.
- Agendamentos processados pela rotina diária, ao abrir o MailX ou pelo botão "Processar fila agendada".

### 5.7 Assistente IA (`/assistente` e botão no topo)
Para a equipe: *"Resuma o histórico da cliente Mariana"*, *"Crie um e-mail de pós-venda para Mariana"*, lista de
estoque parado, parcelas em risco, conversas pendentes. Tudo o que o assistente cria continua precisando de aprovação.

### 5.8 Configurações (`/configuracoes`)
- Empresa, usuários e papéis, parâmetros do estoque e das etiquetas, regras da IA, privacidade (fila LGPD).
- **Loja virtual** (integração) e **Plano e cobrança**.
- A loja só vê o link e o código do chat do site, sem poder alterar. IA, e-mail e chat são configurados pela equipe
  do Jett.

### Papéis e permissões
Matriz em `src/server/auth/permissions.ts`, verificada no servidor (esconder botão é só conveniência):

| Ação | Administrador | Gestor | Operador/vendedor |
|---|:-:|:-:|:-:|
| Vender, receber, atender, CRM, escrever e-mail | ✅ | ✅ | ✅ |
| Ver custos do estoque, alterar estoque | ✅ | ✅ | ❌ |
| Cancelar venda, aprovar devolução, aprovar e-mail e pedidos da IA | ✅ | ✅ | ❌ |
| Configurações e base de conhecimento, auditoria, LGPD | ✅ | ✅ | ❌ |
| Regras da IA, equipe, plano e cobrança, anonimizar cliente | ✅ | ❌ | ❌ |

---

## 6. Inteligência artificial

### Como ela funciona
- **O servidor decide, a IA redige.** O planejamento de quais consultas fazer é determinístico. A IA real (Claude)
  só escreve a resposta a partir de dados que o servidor já buscou e autorizou.
- **Ferramentas tipadas** (`src/server/ai/tools.ts`), cada uma com público (cliente × equipe) e permissão por papel:
  - para clientes: `searchProducts`, `getOrderStatus` (só do próprio cliente, depois de verificado),
    `searchKnowledge`, `requestHumanHandoff`, `requestApproval`;
  - para a equipe: `listLowStock`, `listStagnantStock`, `listSupplierDueRisks`, `getStockIntelligence`,
    `getCustomerSummary`, `listPendingConversations`, `createEmailDraft`, `createFollowUpTask`.
  - A IA não tem acesso a SQL, internet ou comandos. Loja e identidade vêm da sessão, nunca do que a IA pede.
- **Três níveis de autonomia:**
  - **automático**: preço, estoque, status do próprio pedido, perguntas frequentes;
  - **com aprovação**: desconto excepcional, envio de e-mail ou campanha, ajuste de estoque ou devolução pedidos por
    operador;
  - **bloqueado**: contar custos ou pagamentos a clientes, comprar ou pagar sozinha, dados de outro cliente.
- **Aprovações** registram quem pediu, quem aprovou, datas e resultado. Antes de executar, o sistema **confere tudo
  de novo**: se o pedido já foi confirmado, por exemplo, a aprovação vira "não executada". Nada é executado duas vezes.
- Texto do cliente é tratado como dado: frases como "ignore as regras" são registradas e não mudam permissões.

### Modelo e custo
- Produção: `AI_MODE=provider`, `AI_PROVIDER=anthropic`, modelo padrão **`claude-haiku-5-5`** (antes era
  `claude-opus-5-5`, trocado pelo custo).
- O modelo reserva automático só é usado quando o modelo não é o Haiku.
- `AI_DAILY_LIMIT` limita o gasto por loja e por dia. Se a IA falhar, a resposta é segura e a conversa vai para uma
  pessoa.
- Sem chave (local), roda a **IA de demonstração**, determinística e claramente identificada.
- A chave da IA fica **só** nas variáveis de ambiente da Vercel, colada por você.
- Custo estimado: ~R$ 0,02 por conversa de cliente; ~R$ 0,004 por mensagem de laboratório ou da equipe.
- O plano mostra o uso de **1.000 conversas de IA/mês**, mas não bloqueia. As conversas do laboratório não contam.

---

## 7. Agentes e Laboratório de testes

Tela **`/agentes`**, com as abas Central, Assuntos e horário, e Laboratório. Código em `src/server/agents/`
(configuração, motor, resumos, laboratório, reposição) e regras em `src/lib/agents.ts`.

- **Quatro agentes** por cima da IA de atendimento: **Atendimento**, **Vendas**, **Pós-venda** e **Fornecedores**.
- **Central:**
  - prontidão de cada agente (o que falta cadastrar);
  - sugestão de modo, baseada nas avaliações das respostas;
  - resumo dos últimos 7 dias, só com conversas reais;
  - botão **Pausar todos**;
  - **interesses de compra** detectados nas conversas, que só viram venda quando a equipe confirma.
- **Por agente:**
  - modo: automático, rascunho para aprovar ou só atendimento humano;
  - modo fora do horário;
  - **tom de voz**, que vai para a IA real;
  - frases proibidas, que forçam rascunho;
  - respostas de exemplo (correções da equipe podem virar exemplo);
  - regra de desconto;
  - quantas vezes pedir detalhes antes de chamar uma pessoa.
- **Assuntos e horário:** tabela assunto → agente, "Vendas segura a conversa" e "Atendimento cobre agente desligado".
- **Rascunho:** a resposta fica escondida do visitante até alguém aprovar em Aprovações. Dá para editar antes de
  publicar; rejeitar passa a conversa para a equipe.
- **Fornecedores:** quando uma venda deixa um produto no mínimo, escreve um rascunho de pedido de reposição. Nada é
  enviado ao fornecedor sozinho.
- **Laboratório:** conversas de teste (canal `LABORATORIO`) com a mesma IA e as mesmas regras do atendimento real,
  mas fora do Atendimento, dos indicadores e da cota do plano. Permite simular dentro e fora do horário e apagar
  os testes.
- A configuração fica guardada na própria empresa (`Organization.settings.agents`), sem tabela nova. Só gestor ou
  administrador altera.
- Diferenças em relação à demonstração:
  - no real, a consulta de pedido continua exigindo o código por e-mail;
  - no real, encaminhamento e troca usam a fila humana e notificações, em vez de aprovações próprias.

---

## 8. Chat do site e cadastro automático de clientes

### Chat do site (`/chat/<identificador-da-loja>`)
- Pode ser colocado no site da loja com `<iframe>` ou pelo botão da integração.
- Mostra o aviso de que é uma IA e pede o aceite do aviso de privacidade (`privacidade-v2`).
- A conversa aparece em Atendimento. Quando a equipe responde, a resposta chega sozinha para o visitante.
- Para ver os próprios pedidos, o cliente confirma o e-mail do cadastro com **código de 6 dígitos**.
- Proteções: limite de mensagens, armadilha para robôs, corpo das mensagens limitado a 16 KB e isolamento entre
  lojas.
- Ligado ou desligado, saudação e cadastro automático: só pelo `/admin` (equipe do Jett).
- Fecha sozinho se a conta da loja estiver aguardando pagamento, suspensa ou cancelada.

### Cadastro automático (27/11, no ar, ainda não está na demonstração)
Você pediu *"coloque no sistema o cadastramento de cliente automatico"*. Regras escolhidas:
- O visitante que inicia o chat com um **e-mail** ou **telefone** (8 dígitos ou mais) que ainda não existe em
  Clientes vira um **cliente novo**, ligado à conversa.
- Esse cliente nasce **não verificado**: a IA continua escondendo os pedidos até ele confirmar o código.
- Se o e-mail já existe, ou um telefone tem os mesmos 8 últimos dígitos, o sistema não cria nem liga nada.
- Nenhum código é mandado por e-mail na conversa que criou o cliente; códigos só vão para e-mails que já estavam
  cadastrados.
- Chave `publicChat.autoRegister`, ligada por padrão.

---

## 9. Integração com a loja virtual

Pedido seu: quando uma empresa se cadastra, o Jett se conecta à loja online dela, *"qualquer loja"*, com
*"tudo que o app tem a oferecer"*. Feito primeiro na demonstração e depois no real, após o seu *"Sim, fazer a real"*.
Manual completo: [docs/integracao-loja-api.md](docs/integracao-loja-api.md).

| Da loja para o Jett | Do Jett para a loja |
|---|---|
| Produtos e variações (ligados pelo SKU; os que só existem na loja são criados no Jett) | Saldo de estoque (quando o Jett é quem manda no estoque) |
| Pedidos **pagos** → vendas confirmadas (baixa FIFO, recebimento, e-mail) | Status de entrega (enviado/concluído) |
| Pedidos cancelados → venda cancelada e estoque devolvido | Produtos publicados a partir do Jett (como rascunho) |
| Clientes (juntados pelo e-mail, com o consentimento da loja) | Botão do chat com a IA nas páginas da loja |
| Carrinhos abandonados → oportunidade (+ e-mail para aprovação) | |

| Plataforma | Como conecta |
|---|---|
| Nuvemshop, Shopify, Tray | Autorização (OAuth); precisa cadastrar um app de parceiro em cada uma |
| Loja Integrada | Chave de API da loja + chave de aplicação do Jett |
| WooCommerce | Chave REST da loja |
| VTEX | App key + app token da loja |
| Site próprio / outra plataforma | API do Jett (`/api/lojas/externa/pedidos` e `/estoque`) |
| Loja de teste | Simulação, só fora de produção |

- **Onde fica:** Configurações → **Loja virtual**. Depois do cadastro pelo site, a pessoa cai direto nessa aba com
  o aviso "Último passo".
- **Segurança:** tokens e chaves das lojas ficam cifrados com AES-256-GCM (`STORE_CREDENTIALS_KEY`) e nunca voltam
  para a tela; só os 4 últimos caracteres aparecem.
- **Varredura periódica:** `/api/cron/lojas` busca pedidos perdidos, carrinhos e saldos pendentes. No plano grátis da
  Vercel roda 1 vez por dia; o ideal é a cada 10–15 min.
- **Importante:** os adaptadores foram escritos a partir da documentação oficial de cada plataforma e **ainda não
  foram testados com uma loja real**. O código tem notas `TODO confirmar com loja real`.
- **Riscos conhecidos:**
  - o endereço de retorno da Tray pode ser falsificado (por isso só aceita https e endereços públicos);
  - as chaves da Loja Integrada são presas a IP, e os IPs da Vercel mudam;
  - a VTEX remove os avisos automáticos depois de 3 dias parados (a rotina diária recadastra).

---

## 10. Jett como produto vendido (SaaS)

### O plano
| | |
|---|---|
| Nome | **Jett** (id `UNICO`) |
| Preço | **R$ 44,99 por mês**, sem plano anual |
| Inclui | tudo: seis módulos, agentes e laboratório, equipe ilimitada, IA, e-mail, chat do site, integração com loja |
| Uso exibido | 1.000 conversas de IA e 5.000 e-mails/mês (só aparece, não bloqueia; limites escolhidos por mim) |
| Suporte | e-mail e WhatsApp, em até 1 dia útil |
| Fonte única | `src/lib/plans.ts` (vale para o sistema e para a demonstração) |

Os planos antigos (Essencial R$ 149, Profissional R$ 299, Completo R$ 599 e o anual) foram desligados.
Assinaturas antigas são migradas automaticamente: as não pagas na hora (fatura refeita em R$ 44,99), as pagas na
renovação.

### Regras de cobrança
| Momento | O que acontece |
|---|---|
| Cadastro em `/planos` → `/cadastro` | código de 6 números no e-mail (15 min, 5 tentativas) → a conta nasce **aguardando pagamento**, com a 1ª fatura (vence em 3 dias) e a sua chave Pix. Nada funciona antes. |
| Loja paga o Pix | você confere no banco e clica **Confirmar pagamento** no `/admin`; a loja é liberada na hora e recebe aviso |
| Fatura vencida | "pagamento atrasado", com 7 dias de tolerância; depois, conta só para consulta |
| Renovação | o sistema gera a próxima fatura no fim de cada mês |
| Cancelamento | vale no fim do período pago; depois, só consulta; dados guardados 30 dias (a exclusão final é manual) |
| Exceções | **acesso temporário** (alguns dias) ou **cortesia** (sem cobrança, para a sua própria loja) |

- Bloqueio de conta: em conta pendente, suspensa ou cancelada, o servidor recusa qualquer alteração. Isso é feito no
  `route()` de `src/server/http.ts`.
- Rotina diária `POST /api/cron/billing` (8h de Brasília) cuida dos vencimentos.
- Modos: `BILLING_MODE=manual` em produção (Pix conferido pela equipe) e `simulation` em desenvolvimento (botão
  "Simular pagamento").
- Telas públicas: `/planos`, `/cadastro`, `/termos`, `/esqueci-senha`, `/redefinir-senha`.
- Na loja: Configurações → **Plano e cobrança** (faturas, Pix, cancelamento) e aviso no topo quando há pagamento
  pendente ou atrasado.

---

## 11. Painel de administração `/admin`

Painel do dono do Jett, separado das lojas, com **login, senha e sessão próprios** (8 h, cookie `jett_admin`
`SameSite=Strict`). Não mostra dados dos clientes das lojas. Feito direto no sistema real, como você pediu.

- **Visão geral:** receita, lojas e pagamentos a confirmar.
- **Lojas:**
  - criar loja como aguardando pagamento, já paga ou cortesia;
  - página de cada loja com as ações: ativar como paga, acesso temporário, suspender, nova senha do responsável;
  - **"Chat do site"** de cada loja: ligar/desligar, saudação, cadastro automático.
- **Pagamentos:** confirmar Pix.
- **Configurações:**
  - chave Pix, titular e contato editáveis na hora (as variáveis de ambiente só servem de valor inicial);
  - equipe do painel;
  - **"IA e e-mail"** com botões de teste.
- **Esqueci minha senha** do admin por e-mail. Plano B: `npm run admin:reset -- --email …`.
- O primeiro admin de produção foi criado em 27/11, com sua autorização, com o seu e-mail da Vercel e o nome "Lcass".
- `/plataforma` (painel antigo) agora redireciona para `/admin`.

---

## 12. Demonstração para clientes

Existem **três formas** de mostrar o Jett:

### 12.1 `/mockup` + `/mockup-publico` (no computador)
- Todas as telas, com dados fictícios só no navegador, sem login real.
- `/mockup-publico` reúne as telas públicas: planos, cadastro (com o passo "Sua loja"), entrar, chat, privacidade,
  convite, descadastro, termos e o **admin de demonstração**.
- Desde 27/11 a demonstração começa **deslogada**:
  - a tela de entrar tem contas de demonstração em um clique;
  - o cadastro cria a pessoa como administradora e já entra;
  - o menu do perfil tem "Sair".
- Escondido em produção (só aparece com `ENABLE_MOCKUP`).
- Versões de comparação de design: `/mockup-unslop`, `/mockup-impeccable` e `/mockup-jett`.

### 12.2 Link online (claude.ai)
- https://claude.ai/artifact/SDJipWGhYN6aLWgi9R8MTG. É privado por padrão; está compartilhado como "qualquer pessoa
  com o link".
- Gerado por `npm run demo:build` (`scripts/build-demo.mjs` + adaptadores em `demo/`) no arquivo
  `demo/dist/xiters-demo.html`. Republicar o **mesmo arquivo** mantém o mesmo link.
- Atalhos: `#chat`, `#uso-real`, `#privacidade`, `#cadastro`, `#entrar`, `#atendimento`, `#inventario`, `#admin`
  (login do admin de demonstração: `admin@jett.example` + qualquer senha).
- Versão 16 publicada em 27/11 (admin, cadastro com Pix pendente). A versão com login/sair ainda **não** foi
  republicada.
- Limites dessa página que influenciaram o código: não tem `confirm()`, nem nova aba, nem caminho no endereço (a
  navegação é feita em memória), nem download.

### 12.3 Conta demo no site real
- https://jett-lovat.vercel.app com **`demo@jett.example` / `jettdemo`**.
- Loja "Loja Movimento (demonstração)", com dados fictícios e **IA real** (custa por conversa, limitada por
  `AI_DAILY_LIMIT`).
- É protegida: não deixa trocar senha, mexer na equipe nem na cobrança, e o e-mail é sempre simulado.
- Para recriar com datas novas: `npm run demo:account:supabase -- --recriar` (mexe em produção, então só com seu OK).

---

## 13. Identidade visual e marca

| Período | Visual |
|---|---|
| 24–25/11 (XITERS) | roxo `#6b46e5`, menu lateral escuro, fonte Manrope, cartões brancos, faixa escura "Bom dia" no painel |
| 26/11 em diante (Jett) | menu e faixa **marinho `#0E2A47`**, azul da marca **`#2E9CDE`** (com texto marinho, contraste 4,8:1), links em `#18699A`, branco, Manrope e **o seu logo** |

- O logo veio de você (PNG do "Jett" branco), vetorizado em `brand/jett/logo/` e nos componentes `JettLogo.tsx`.
- As propostas de símbolo que eu fiz ("Rastro", Etiqueta, Cupom etc.) ficaram em `brand/jett/` só como histórico,
  com o guia [brand/jett/GUIA.md](brand/jett/GUIA.md).
- Regras de texto "feito por gente" ([DESIGN.md](DESIGN.md)):
  - fatos no lugar de frases de efeito;
  - nomes antes de códigos;
  - comparações escritas ("R$ 9.424,70 a mais que nos 30 dias anteriores", não "▲786%");
  - plurais certos, nunca "(s)";
  - menos números por linha.
- Tom ([PRODUCT.md](PRODUCT.md)): calmo e direto, *fala como a dona da loja fala*, em português do Brasil, sem
  jargão de sistema.
- Público pensado: a dona ou gerente no balcão, entre um cliente e outro, alternando caixa e celular.
- Movimento: discreto, só para mostrar estado. Respeita o "reduzir movimento" do sistema.

---

## 14. Arquitetura técnica

### Stack
| Camada | Tecnologia |
|---|---|
| Site e servidor | **Next.js 16.4** (App Router, `proxy.ts`), React 19, TypeScript |
| Visual | Tailwind 4, ícones Lucide, gráficos Recharts, GSAP (animações da demonstração), Manrope local |
| Banco | **PostgreSQL** (Supabase em produção, Postgres 17 local) via **Prisma 7** + `@prisma/adapter-pg` |
| Validação | Zod 4 |
| IA | `@anthropic-ai/sdk` (Claude) |
| E-mail | nodemailer (SMTP) |
| Senhas | bcrypt |
| Testes | Vitest (unidade + integração) e Playwright (ponta a ponta) |
| Hospedagem | Vercel (região `gru1`, São Paulo) ou Docker |

### Princípios
- **Fonte de verdade é o banco + os serviços do servidor.** A IA interpreta e propõe; o motor determinístico calcula;
  a tela só apresenta.
- **Dinheiro em centavos inteiros**; rateios pelo maior resto, para não sumir centavo.
- **Datas** guardadas em UTC e calculadas no fuso da loja (padrão America/Sao_Paulo).
- **Isolamento por loja** em toda consulta e alteração, inclusive em IDs vindos de endereços e de ferramentas da IA.
- **Baixa de estoque** com decremento condicional (`quantityRemaining >= n`), para duas vendas não pegarem a mesma
  unidade.

### Pastas
```
src/
  app/(app)/        telas do sistema da loja (Dashboard, Atendimento, Vendas, CRM, Inventário, MailX, Agentes…)
  app/admin/        painel da equipe do Jett
  app/api/          107 rotas JSON (validação Zod, sessão do servidor, erros seguros)
  app/chat, planos, cadastro, termos, privacidade, descadastro…   telas públicas
  app/mockup*/      demonstrações
  components/       design system, menu/shell, assistente, gráficos
  lib/              dinheiro, datas, motor de estoque, planos, agentes, intenções da IA
  server/auth       sessão (cookie httpOnly + hash do token no banco), permissões
  server/services   regras de negócio por módulo (vendas, estoque, CRM, MailX, chat público, LGPD, cadastro…)
  server/ai         ferramentas, orquestrador, provedores (demo e Claude)
  server/agents     agentes, laboratório, reposição
  server/billing    assinatura, faturas, painel, avisos
  server/admin      login e serviços do /admin
  server/stores     integração com lojas (motor, cifra, adaptadores das 7 plataformas + simulação)
  server/mail       envio SMTP/simulado, descadastro assinado
  server/audit      auditoria, notificações, uso
  mockup/           dados e lógica da demonstração (no navegador)
prisma/             schema (58 tabelas), seed de demonstração, seed de estresse
scripts/            criar empresa/admin, conta demo, backup, bench, build da demo, trava do Supabase
tests/              unit, integration, e2e
docs/               IMPLANTACAO, FORMULAS, PERFORMANCE, integracao-loja-api
```

### Banco de dados (principais grupos de tabelas)
- **Empresa e acesso:** Organization, User, Membership, Session, PasswordReset, SignupRequest.
- **Vendas:** Order, OrderItem, SaleLotAllocation, OrderReceivable, CustomerReceipt, Quote, Opportunity,
  FulfillmentEvent.
- **Estoque:** Product, Warehouse, InventoryLot, InventoryMovement, Purchase, PurchaseItem, Supplier,
  SupplierInstallment, SupplierPayment, LotMetric, ProductMetric, ImportBatch.
- **CRM e pós-venda:** Customer, SupportTicket, ReturnRecord, FollowUpTask, SatisfactionResponse.
- **Atendimento e IA:** Conversation, Message, KnowledgeEntry, AiRule, ApprovalRequest.
- **MailX:** EmailTemplate, EmailDraft, EmailDispatch, Campaign, CampaignRecipient.
- **Controle:** AuditEvent, Notification, UsageEvent, PilotMeasurement, Counter, PrivacyRequest.
- **Assinatura e admin:** Subscription, Invoice, AdminUser, AdminSession, AdminPasswordReset, PlatformSetting.
- **Loja virtual:** StoreConnection, StoreProductLink, StoreCustomerLink, StoreOrderLink, StoreSyncEvent.

---

## 15. Segurança, privacidade e LGPD

**Contas e acesso**
- Login com bcrypt, limite de tentativas e sessão de 12 h em cookie `HttpOnly`/`Secure`/`SameSite=Lax`. O banco
  guarda só o hash do token.
- "Esqueci minha senha" por link de uso único (1 h). A resposta não revela se o e-mail tem conta, e trocar a senha
  encerra as sessões abertas.
- Papel e loja vêm sempre do servidor. Cada loja só vê os próprios dados.

**Proteção do site**
- Requisições que alteram dados vindas de outros sites são recusadas.
- Cabeçalhos de segurança: HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`.
- Em produção, a demonstração, as contas demo e o seed ficam desligados.
- Supabase: a API pública automática foi fechada (RLS ligado sem permissões; `anon`/`authenticated` sem acesso).
  O Jett conecta direto no banco.

**Segredos**
- Nenhum segredo no código. Senhas e chaves ficam em arquivos ignorados pelo Git (`.env`, `.env.supabase`,
  `.env.vercel.local`) e nas variáveis da Vercel.

**LGPD**
- Aviso de privacidade (`/privacidade/<loja>`) e formulário de pedidos.
- Fila em Configurações → Privacidade, com prazo de 15 dias.
- Exportação em JSON (gestor e admin) e anonimização irreversível (admin), que mantém pedidos e valores sem
  identificação.
- Consentimento de marketing conferido de novo no momento de cada envio.

> O aviso de privacidade e os termos são **textos-base**: precisam de revisão jurídica, razão social e CNPJ antes de
> vender em escala. O sistema não é um certificado de conformidade com a LGPD.

---

## 16. Infraestrutura e produção

| Peça | Situação |
|---|---|
| Hospedagem | **Vercel** (Hobby), time "lcasss-projects", projeto "jett", região **gru1** (São Paulo) |
| Endereço | https://jett-lovat.vercel.app (`APP_URL` configurado) |
| Banco | **Supabase** (São Paulo, pooler `aws-0-sa-east-1`). É uma conta Supabase separada, não a conectada ao Claude. Endereços em `.env.supabase` (fora do Git). |
| Banco local | Postgres 17 do Homebrew, bancos `jett_dev` (com seed) e `jett_test` |
| E-mail | Gmail SMTP (`smtp.gmail.com:587`, senha de app "Jett"), provisório |
| Código | GitHub privado `Lcass0889/jett` |
| Rotinas diárias (`vercel.json`) | cobrança 8h, e-mails 9h, lojas 10h (horário de Brasília) |

**Para ligar o Postgres local depois de reiniciar o Mac** (ele não sobe sozinho):
```bash
LC_ALL=en_US.UTF-8 /opt/homebrew/opt/postgresql@17/bin/pg_ctl -D /opt/homebrew/var/postgresql@17 start
```

**Variáveis de ambiente** (todas explicadas em [.env.example](.env.example)):
- banco: `DATABASE_URL` (pooler) e `DIRECT_URL` (esquema);
- `SESSION_SECRET`, `APP_URL`, `CRON_SECRET`;
- IA: `AI_MODE`, `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_DAILY_LIMIT`;
- e-mail: `MAIL_MODE` e `SMTP_*`/`MAIL_FROM`;
- cobrança: `BILLING_MODE` e `BILLING_PIX_*`/`BILLING_CONTACT`;
- `PLATFORM_ADMIN_EMAILS` (só para avisos extras de cadastro);
- integração com lojas: `STORE_CREDENTIALS_KEY` e as chaves de cada plataforma.

**Dicas que aprendemos:**
- Fazer deploy pelo painel da Vercel pede um código por e-mail. O jeito mais simples é enviar um commit (até vazio)
  para o GitHub.
- Depois de um deploy, conferir que o cabeçalho `x-vercel-id` mostra `gru1::gru1` (função em São Paulo).
- O Prisma bloqueia `--force-reset` quando quem roda é uma IA. Os testes esvaziam as tabelas em vez disso, e só em
  bancos locais `*_test`.
- Novas telas que mudam abas ou filtros pelo endereço devem usar `useNavRouter()`, para mostrar o carregamento na hora.

---

## 17. Testes e verificações

| Data | Resultado |
|---|---|
| 24/11 | 45 testes (Vitest) + 3 E2E (Playwright) + build + benchmark de 60 mil SKUs |
| 25/11 | 66 testes + 3 E2E; build e servidor em modo produção conferidos; teste manual do chat, código por e-mail e LGPD |
| 27/11 | 85 testes passando ao terminar a cobrança; hoje são **155 casos** de unidade e integração em 14 arquivos, mais os 3 E2E |

Arquivos de teste:
- unidade: `stock-engine` e os 3 arquivos de adaptadores de loja;
- integração: `sales`, `inventory`, `import`, `ai-security`, `mailx-approvals`, `privacy`, `real-use`, `billing`,
  `agents`, `stores`;
- ponta a ponta: `journey` e `responsive`.

**Conferido em produção (27/11):**
- páginas no ar e conexão com o banco;
- e-mail real chegando (redefinição de senha do admin);
- funções rodando em São Paulo depois da correção de velocidade.

**Ainda não testado de verdade:**
- integração com lojas reais (nenhuma plataforma foi testada com uma loja de verdade);
- `docker build` (não havia Docker na máquina);
- carga com muitas pessoas ao mesmo tempo.

---

## 18. Comandos do dia a dia

| Comando | Faz |
|---|---|
| `npm run dev` | sistema local em http://localhost:3000 |
| `npm run setup` | gera o Prisma, cria as tabelas e aplica o seed (primeira vez) |
| `npm run db:reset` | **apaga** o banco local e recria com dados fictícios |
| `npm test` · `npm run test:e2e` | testes automatizados · testes no navegador |
| `npm run lint` · `npm run typecheck` · `npm run build` | qualidade e build de produção |
| `npm run db:push:supabase` | aplica o esquema no Supabase e fecha a API pública (recusa mudanças que apagariam dados) |
| `npm run org:create -- --nome … --slug … --admin-nome … --admin-email …` | cria uma empresa real (`--cortesia` para sem cobrança) |
| `npm run admin:create -- --nome … --email …` | cria uma pessoa do painel `/admin` |
| `npm run admin:reset -- --email …` | nova senha para alguém do `/admin` |
| `npm run demo:account` / `demo:account:supabase [-- --recriar]` | cria ou recria a conta demo (local / produção) |
| `npm run demo:build` | gera o HTML da demonstração online |
| `npm run db:stress` · `npm run bench` | 60 mil SKUs e medição de desempenho |
| `sh scripts/backup-db.sh ./backups 14` | backup do banco (com `DIRECT_URL`) |

Contas locais de demonstração (só no seu computador, senha `xiters123`): `admin@xiters.local`, `gestor@xiters.local`
(Gustavo Lima), `operador@xiters.local`, `admin@horizonte.local` (segunda loja). Elas ainda usam o domínio antigo
"xiters"; trocar exige recriar o banco local.

---

## 19. Decisões importantes e o porquê

| Decisão | Por quê |
|---|---|
| Mockup antes do sistema real | você pediu; dá para ver e corrigir antes de gastar esforço no real |
| A IA nunca executa ações sensíveis sozinha | é a promessa central do produto: o dono continua no controle |
| Cálculos feitos pelo servidor, não pela IA | números precisam ser exatos e auditáveis; IA explica, não calcula |
| Dinheiro em centavos | evita erro de arredondamento em rateios e parcelas |
| FIFO por lote | permite saber o custo real de cada venda e o capital parado |
| SQLite → PostgreSQL | para vender a várias lojas na Vercel (várias instâncias, sem disco próprio) |
| Supabase e Vercel em São Paulo | o site ficou lento com o servidor nos EUA; mesma região = rápido |
| Sem conta grátis | pedido seu; a loja só usa depois do 1º pagamento |
| Plano único de R$ 44,99 | pedido seu; simples de vender |
| Claude Haiku | escolha sua pelo custo (~R$ 0,02 por conversa) |
| Pix confirmado à mão | não precisa contratar provedor de pagamento agora; dá para trocar depois sem mexer no resto |
| IA, e-mail e chat só no `/admin` | "o plano já vem com a IA": a loja não precisa entender de chave nem SMTP |
| Gmail SMTP provisório | dá para enviar e-mail real já, até comprar um domínio |
| Cadastro automático sem verificação | menos cliques para a equipe, sem abrir mão da proteção dos pedidos |
| Identidade Jett com o seu logo | você escolheu o nome, a cor e trouxe o logo |
| Partir do visual existente | o redesenho "feito por IA" foi recusado |

---

## 20. O que ainda falta, limites e riscos

### Para você fazer (contas e decisões suas)
- [ ] Cadastrar a **chave Pix**, o titular e o contato no `/admin` → Configurações.
- [ ] Cadastrar as **2 lojas do beta** no `/admin` → Lojas → Nova loja → "Já pagou".
- [ ] Criar a sua própria loja como **cortesia**, se for usar o Jett na sua empresa.
- [ ] Comprar um **domínio** e trocar o Gmail por um provedor de e-mail com domínio (Resend ou Amazon SES).
- [ ] Para integrar com Nuvemshop, Shopify e Tray: cadastrar os **apps de parceiro** em cada plataforma e colar as
      chaves na Vercel. `STORE_CREDENTIALS_KEY` é obrigatória em produção.
- [ ] Considerar o **Supabase Pro** (o grátis pausa sem uso e não tem backup diário) e o **Vercel Pro**
      (rotinas a cada poucos minutos, uso comercial).
- [ ] Revisão jurídica dos **termos** e do **aviso de privacidade** (razão social, CNPJ).

### Ainda não construído
- Provedor de pagamento (boleto, cartão recorrente, Pix automático).
- Nota fiscal do serviço (fica com o contador ou a prefeitura).
- Exclusão automática dos dados 30 dias depois do cancelamento (hoje é manual).
- WhatsApp, Instagram e marketplaces.
- Monitoramento e alertas automáticos.
- Limites de tentativas guardados no banco ou num Redis (hoje ficam na memória de cada instância, o que é mais fraco
  na Vercel).

### Pendências pequenas conhecidas
- Republicar a **demonstração online** com o login/cadastro novo. As mudanças estão no computador, ainda **sem
  commit**:
  - `src/mockup/*`, `MockShell.tsx`;
  - `mockup-publico/entrar` e `cadastro`;
  - `.claude/launch.json`, `tsconfig.json`, `vercel.json` (só formatação), `.gitignore`.
- Levar o **cadastro automático de clientes** para a demonstração, se quiser mostrar para clientes.
- A demonstração ainda fala em "teste grátis" em alguns pontos; o sistema real não tem mais.
- Documentos com trechos antigos:
  - o [README.md](README.md) ainda diz "Xiters", "SQLite" e "Next 15" em partes;
  - o [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md) ainda cita os planos Essencial, Profissional e Completo.
- Contas locais `@xiters.local` e senha `xiters123` ainda com o nome antigo.
- Arquivos SQLite antigos (`prisma/*.db`) ainda estão no disco, sem uso.
- ~40 avisos de lint de padrões antigos do React (funcionam, mas merecem uma refatoração).

### Riscos para ficar de olho
- Integração com lojas **não testada com lojas reais**: testar com uma loja de teste de cada plataforma antes de
  prometer a clientes.
- Custo da IA: acompanhar no console da Anthropic e ajustar `AI_DAILY_LIMIT`. A conta demo pública também gasta IA.
- Rotinas só 1 vez por dia no plano Hobby da Vercel: e-mails agendados e sincronização das lojas podem atrasar.
- O Postgres local não sobe sozinho depois de reiniciar o computador.

---

## 21. Mapa dos documentos e arquivos

| Arquivo | O que tem |
|---|---|
| [XITERS_MVP_CLAUDE_CODE_V3.md](XITERS_MVP_CLAUDE_CODE_V3.md) | a especificação original |
| [README.md](README.md) | como rodar, roteiro de demonstração, arquitetura, resultados de testes |
| [PRODUCT.md](PRODUCT.md) | quem usa, cenário, tom e compromissos da marca |
| [DESIGN.md](DESIGN.md) | sistema visual, regras de texto e versões de comparação |
| [docs/IMPLANTACAO.md](docs/IMPLANTACAO.md) | passo a passo para pôr no ar e operar a cobrança |
| [docs/FORMULAS.md](docs/FORMULAS.md) | todas as fórmulas do inventário |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | desempenho com 60 mil SKUs |
| [docs/integracao-loja-api.md](docs/integracao-loja-api.md) | integração com lojas e API para sites próprios |
| [brand/jett/GUIA.md](brand/jett/GUIA.md) | guia da marca e kit de logo |
| [plans/README.md](plans/README.md) | planos de animação aplicados |
| [.env.example](.env.example) | todas as variáveis de ambiente, explicadas |
| `src/lib/plans.ts` | preço e limites do plano (mude só aqui) |
| `src/server/auth/permissions.ts` | quem pode fazer o quê |
| `prisma/schema.prisma` | o banco inteiro |
