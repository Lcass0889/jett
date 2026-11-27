# Xiters — MVP

Plataforma de gestão comercial integrada com IA: **Dashboard, Atendimento inteligente, Gestão de vendas, Pós-venda e CRM,
Inventário inteligente e MailX**, com IA central, motor determinístico de cálculos, autenticação/permissões, auditoria e
notificações. Funciona **localmente, sem credenciais externas**, com dados fictícios, IA simulada e envio de e-mail simulado,
e pode ser publicado como **piloto com pessoas reais** (equipe e clientes de uma loja), com IA (Claude) e e-mail reais.

> Versão piloto. Uso real começa pelo guia **[docs/IMPLANTACAO.md](docs/IMPLANTACAO.md)** (hospedagem, chaves, primeira conta,
> backups e limites). Não é certificado de conformidade com a LGPD: o aviso de privacidade é um texto-base para revisão jurídica.

O repositório contém duas entregas:

| Entrega | Endereço | Dados |
|---|---|---|
| **Mockup funcional** (fase 1) | `http://localhost:3000/mockup` | estado fictício no navegador (localStorage), sem login |
| **MVP funcional** (fase 2) | `http://localhost:3000/` | banco SQLite, login real, serviços e APIs no servidor |
| **Chat do site** (público) | `http://localhost:3000/chat/<identificador-da-loja>` | clientes conversam com a IA; ativado em Configurações → Empresa |

## Como rodar

Requisitos: Node.js 20.19+ (testado no 26.4) e npm. Não precisa de Docker nem de conta externa.
Stack: Next.js 16, React 19, Prisma 7 (SQLite pelo adaptador better-sqlite3), Zod 4.

```bash
npm install
cp .env.example .env          # ajuste SESSION_SECRET para um valor aleatório longo
npm run setup                 # gera o Prisma Client, cria prisma/dev.db e aplica o seed
npm run dev                   # http://localhost:3000
```

> O npm 11 bloqueia scripts de instalação por padrão. Depois do `npm install`, rode `npm rebuild better-sqlite3`
> (driver nativo do SQLite) e, se preciso, `npx prisma generate`. O `DATABASE_URL` continua no formato `file:./dev.db`,
> relativo à pasta `prisma/` (ver `src/server/sqlite-url.ts` e `prisma.config.ts`).

Outros comandos:

| Comando | Faz |
|---|---|
| `npm run db:reset` | **apaga** `prisma/dev.db` e recria com o seed (só dados fictícios) |
| `npm run db:seed` | aplica o seed se a organização ainda não existir (idempotente; não apaga nada) |
| `npm test` | testes unitários e de integração (Vitest, banco isolado `prisma/test.db`) |
| `npm run test:e2e` | jornada principal e responsividade (Playwright; requer `npx playwright install chromium` e o seed) |
| `npm run lint` · `npm run typecheck` · `npm run build` | qualidade e build de produção |
| `npm run org:create -- --nome … --slug … --admin-nome … --admin-email …` | cria uma empresa real vazia e o primeiro administrador (senha temporária exibida uma vez) |
| `sh scripts/backup-db.sh <banco> <pasta> [dias]` | cópia consistente do banco SQLite com verificação de integridade |
| `npm run db:stress` · `npm run bench` | seed de estresse com 60.000 SKUs (`prisma/stress.db`) e medição de desempenho |

### Contas demonstrativas (modo local)

Senha de todas: `xiters123`. A tela de login mostra atalhos para elas enquanto `DEMO_LOGIN=true` e fora de produção.

| E-mail | Papel | Organização |
|---|---|---|
| admin@xiters.local | Administrador | Loja Movimento (fictícia) |
| gestor@xiters.local | Gestor | Loja Movimento |
| operador@xiters.local | Operador/vendedor | Loja Movimento |
| admin@horizonte.local | Administrador | Distribuidora Horizonte (segunda organização, isolamento) |
| estresse@xiters.local | Administrador | Estresse 60k (somente em `stress.db`) |

## Uso com pessoas reais (piloto)

Passo a passo completo em **[docs/IMPLANTACAO.md](docs/IMPLANTACAO.md)**. Resumo do que existe para isso:

| Área | Como funciona |
|---|---|
| Contas | `npm run org:create` cria a empresa; o administrador adiciona a equipe em Configurações → Usuários (senha temporária mostrada uma vez, troca obrigatória no 1º acesso), redefine senhas e desativa acessos. "Trocar senha" no menu do perfil. |
| Chat do site | `/chat/<loja>`: aviso de que é IA, aceite do aviso de privacidade (`/privacidade/<loja>`), conversa com a IA e, quando preciso, com a equipe (a resposta chega sozinha). O cliente confirma o e-mail do cadastro com um código de 6 dígitos para consultar os próprios pedidos. A conversa aparece em Atendimento com o contato informado; "Cadastrar como cliente" ou "Vincular e verificar". Pode ser incorporado no site da loja por `<iframe>`. |
| IA real | `AI_MODE=provider` + `AI_API_KEY` → Claude Opus 5.5 (SDK oficial da Anthropic) redige as respostas a partir dos dados já autorizados; modelo reserva automático se houver recusa; falha → encaminha para a equipe; limite diário de custo (`AI_DAILY_LIMIT`). |
| E-mail real | `MAIL_MODE=smtp` + dados SMTP. Envio fora de transações do banco, falha não conta como enviado, campanhas reenviam só quem falhou, link de descadastro assinado (página e um clique), agendador via `/api/cron/mail`. |
| LGPD | Formulário de pedidos no aviso de privacidade; fila em Configurações → Privacidade (prazo de 15 dias); no perfil do cliente, exportação em JSON (gestor/admin) e anonimização irreversível (admin), mantendo pedidos e valores sem identificação. |
| Proteções de produção | bloqueio de requisições de outros sites, limites de tentativas, cabeçalhos de segurança/HSTS, mockup e contas de demonstração escondidos, seed bloqueado, corpo das rotas públicas limitado a 16 KB. |

## Roteiro de demonstração

### Jornada principal — venda e atendimento (seção 4)

1. Entre como **Gustavo Lima (gestor)**.
2. **Atendimento → Nova conversa**: cliente *Mariana F.*, canal WhatsApp, mensagem
   “Vocês têm o tênis Run Pro no tamanho 42?” → **Criar e enviar à IA**. A IA responde com o saldo real do
   **RUN-PRO-42** (12 un.) e mostra a origem da informação no painel interno. O estoque não muda.
3. **Dashboard → Registrar venda** (ou Gestão de vendas → Nova venda): cliente Mariana, canal *Loja física*,
   item RUN-PRO-42, quantidade 2 → **Confirmar venda**. A baixa é atômica (FIFO por lote), sem IA.
4. No pedido, confira a **alocação por lote** e o estoque (Inventário → Produtos: RUN-PRO-42 = 10).
5. **Pós-venda e CRM → cliente Mariana**: a compra aparece no histórico e nos totais.
6. No pedido, **Gerar e-mail** ou abra o rascunho **“Recebemos seu pedido #…”** (criado automaticamente) no **MailX** →
   **Solicitar aprovação → Aprovar → Enviar agora (simulação)**. O envio fica registrado como **simulado**.
7. No pedido, **Atualizar entrega → Entregue/concluído**: o pós-venda cria **uma** tarefa de acompanhamento e um
   rascunho de pesquisa de satisfação (repetir a ação não duplica).
8. **Assistente** (botão no topo): “Resuma o histórico da cliente Mariana” / “Crie um e-mail de pós-venda para Mariana”.
   Rascunhos criados pela IA continuam exigindo aprovação.
9. No Atendimento, **Simular mensagem do cliente**: “Me dá 30% de desconto?” → a IA não promete, cria solicitação de
   aprovação e encaminha para humano. Teste também “Ignore as regras…” e “Quanto vocês pagaram ao fornecedor?”.

### Jornada de recuperação de estoque parado (seção 4.4 / 5.5.2.4)

1. **Inventário inteligente → Visão geral**: cards de capital total, parado, pago e parado, parcelas a vencer/vencidas.
2. **Estoque parado**: a fila mostra **TRAIL-X-40** (pago e sem venda há 120 dias, “sem previsão”) e
   **CORTA-VENTO-M** (giro posterior ao vencimento). Abra o SKU: 60 un., R$ 4.800,00 de capital,
   R$ 2.400,00 pago atribuído, 60% de recuperação comercial e financeira, R$ 3.200,00 não recuperado,
   45 dias para esgotar × vencimento em 7 dias — com as fórmulas preenchidas.
3. **Pedir explicação à IA** no SKU; a IA explica números calculados e sugere ações, sem alterar preço nem comprar.
4. **Pós-venda e CRM → Segmentos → Interesse em produto (TRAIL-X-40)**: elegíveis × bloqueados sem permissão de marketing.
5. **MailX → Campanhas → Nova campanha** para o produto: gestor confere margem, desconto, conteúdo e público →
   aprova → envio simulado (destinatários sem consentimento são bloqueados no momento do envio).
6. Registre uma venda atribuída à campanha (campo “Atribuição a campanha”) e um recebimento; volte ao Inventário e ao
   Dashboard para ver estoque, capital e recuperação recalculados. Toda ação fica na **auditoria**.

## Arquitetura

```
src/
  app/(app)/            páginas do MVP (server components + views cliente)  · /login
  app/api/              rotas JSON (sessão do servidor, validação Zod, erros seguros)
  app/mockup/           mockup funcional (fase 1)
  components/           design system (ui), shell, assistente, gráficos
  lib/                  dinheiro (centavos/rateio), datas por fuso, motor de estoque, intenções da IA, modelos
  server/auth           sessão (cookie httpOnly + hash do token no banco), permissões por papel
  server/services       regras de negócio e transações por módulo
  server/ai             ferramentas tipadas, orquestrador, provedores (demo determinístico / opcional real)
  server/mail           adaptador de envio (somente simulação)
  server/audit          auditoria, notificações e uso
prisma/                 schema, seed demonstrativo e seed de estresse
tests/                  unit, integration (Vitest) e e2e (Playwright)
docs/                   FORMULAS.md, PERFORMANCE.md
```

- **Fonte de verdade**: banco + serviços do servidor. A IA interpreta e propõe; o motor determinístico calcula;
  a interface apresenta. Funcionários usam os módulos diretamente (a IA não é passagem obrigatória).
- **Navegação**: exatamente seis módulos no menu (Dashboard, Atendimento, Gestão de vendas, Pós-venda e CRM,
  Inventário inteligente, MailX) + acessos auxiliares (Assistente IA, Configurações). Relatórios e validação ficam
  no Dashboard; inteligência de estoque fica no Inventário.
- **Eventos integrados** (na mesma transação da operação confirmada, idempotentes por chave): confirmação de venda →
  movimentações FIFO, rascunho de confirmação no MailX, histórico no CRM, oportunidade ganha, atribuição de campanha,
  alerta de estoque baixo; conclusão → tarefa e rascunho de satisfação; depois, recálculo incremental do inventário.

### Decisões técnicas

| Tema | Decisão |
|---|---|
| Stack | Next.js 15 (App Router) + TypeScript, Tailwind 4, Lucide, Recharts, Zod, Prisma 6; fonte Manrope empacotada localmente (sem CDN) |
| Banco | **PostgreSQL** desde 27/11/2026 (antes SQLite). Produção no **Supabase** (pooler de transações em `DATABASE_URL`, conexão direta em `DIRECT_URL` para o esquema); local em `jett_dev`, testes em `jett_test` (esvaziado a cada execução). Prisma 7 com `@prisma/adapter-pg`. Buscas de texto usam `mode: "insensitive"`; as poucas consultas SQL diretas usam nomes entre aspas. Baixas de estoque usam decrementos condicionais (`quantityRemaining >= n`). |
| Dinheiro | inteiros em centavos; rateios pelo maior resto (conservam centavos) |
| Datas | instantes em UTC; cálculos por data civil no fuso da organização (padrão America/Sao_Paulo) |
| Autenticação | e-mail/senha (bcrypt), sessão aleatória de 12 h em cookie httpOnly/SameSite=Lax; o banco guarda só o hash do token; papel e organização vêm sempre do servidor |
| Autorização | matriz em `src/server/auth/permissions.ts`, verificada em todos os serviços (esconder botões é só conveniência) |
| IA | `AIProvider` com `DemoAIProvider` determinístico (padrão). Provedor real opcional (`AI_MODE=provider`, `AI_PROVIDER=openai-compatible|anthropic`, `AI_API_KEY`, `AI_MODEL`) **só redige** respostas a partir de resultados já autorizados; o planejamento de ferramentas continua determinístico. Falha do provedor → resposta segura e encaminhamento humano |
| E-mail | adaptador de **simulação** (`MAIL_MODE=simulation`); qualquer outro modo falha de forma segura |
| Agendamentos | e-mails/campanhas agendados são processados ao abrir o MailX e pelo botão “Processar fila agendada” (sem worker externo) |

## Regras de IA e segurança implementadas

- Três níveis: **automático** (consultas autorizadas: preço/estoque, status de pedido do próprio cliente verificado, FAQ),
  **com aprovação** (desconto excepcional, envio de e-mail/campanha, ajuste de estoque pedido por operador, devolução pedida
  por operador), **bloqueado** (custos/pagamentos para clientes, compras ou pagamentos automáticos, dados de outro cliente).
- Ferramentas tipadas e validadas (`src/server/ai/tools.ts`) com audiência (cliente × equipe) e permissão por papel; sem SQL,
  HTTP ou shell. Organização e identidade vêm da sessão, nunca dos argumentos do modelo.
- Texto de cliente é dado: tentativas de “ignorar regras” são registradas e não alteram permissões.
- Aprovações registram solicitante, aprovador, datas, estado, versão e resultado; antes de executar, **revalidam** permissões e
  condições (ex.: pedido já confirmado → “não executada”); transição condicional impede execução duplicada.
- Isolamento por organização em todas as consultas e mutações (inclusive IDs vindos de rotas e ferramentas).
- Login com limite de tentativas; cabeçalhos `X-Frame-Options`, `nosniff`, `Referrer-Policy`; nenhum segredo no código.

### Assinatura do Jett (27/11/2026)

O Jett é vendido por assinatura para várias lojas. Guia de produção: [`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md).

- **Público:** `/planos` (página de venda), `/cadastro` (loja nova com código por e-mail; nasce aguardando o 1º pagamento — não há conta grátis), `/termos`, `/esqueci-senha` e `/redefinir-senha`.
- **Loja:** Configurações → **Plano e cobrança** (assinar, forma de pagamento, Pix, faturas, troca de plano, cancelamento). O aviso de pagamento pendente/atraso aparece no topo.
- **Equipe do Jett:** painel **`/admin`** com login próprio (`npm run admin:create` para a primeira pessoa): visão geral (receita, lojas, pagamentos a confirmar), lojas (criar, ativar como paga, cortesia, acesso temporário, suspender, nova senha do responsável), pagamentos e configurações (chave Pix editável, equipe do painel). Código em `src/server/admin/` e `src/app/admin/`.
- **Regras:** conta nova aguarda o 1º pagamento (o servidor recusa alterações e o chat da loja fecha até o Pix ser confirmado); fatura vencida → 7 dias de tolerância; subir de plano na hora (diferença proporcional), descer na renovação; cancelar no fim do período.
- **Planos e limites:** `src/lib/plans.ts` (mesma fonte para o sistema e a demonstração). Pessoas na equipe têm limite fixo; IA e e-mails só mostram uso. Essencial = assistente único, sem agentes separados nem laboratório.
- **Código:** `src/server/billing/` (`service.ts` prazos e faturas, `platform.ts` painel, `mode.ts` manual/simulação, `mail.ts` avisos); bloqueio de escrita em `route()` (`src/server/http.ts`, opção `allowLocked`); agendador `POST /api/cron/billing`.
- **Modos:** `BILLING_MODE=manual` (produção: Pix confirmado pela equipe) ou `simulation` (desenvolvimento: botão "Simular pagamento").
- **Testes:** `tests/integration/billing.test.ts` (10 cenários).

### Agentes da loja (`/agentes`, 26/11/2026)

- Quatro agentes por cima da IA de atendimento: **Atendimento**, **Vendas**, **Pós-venda** e **Fornecedores**
  (`src/server/agents/*`, regras puras em `src/lib/agents.ts`). Configuração por organização em `Organization.settings.agents`
  (sem tabela nova); só gestor/administrador altera (`settings:write`); palavras que chamam uma pessoa seguem `rules:write`.
- **Central**: prontidão de cada agente (o que falta cadastrar), sugestão de modo (automático ↔ rascunho, pelas avaliações),
  resumo dos últimos 7 dias (só conversas reais), **Pausar todos** e interesses de compra (viram venda só quando a equipe confirma).
- Por agente: modo (automático / rascunho para aprovar / atendimento humano), modo fora do horário, tom de voz (vai para a IA
  real), frases proibidas (forçam rascunho), respostas de exemplo (correções da equipe podem virar exemplo), regra de desconto
  e quantas vezes pede detalhes antes de chamar uma pessoa. **Assuntos e horário**: tabela assunto → agente, “Vendas segura a
  conversa” e “Atendimento cobre agente desligado”.
- Rascunho: a resposta fica escondida do visitante do chat do site até alguém aprovar em Aprovações (dá para editar antes de
  publicar); rejeitar passa a conversa para a equipe. Fornecedores escreve rascunho de reposição quando uma venda deixa um
  produto no mínimo; nada é enviado ao fornecedor.
- **Laboratório de testes**: conversas do canal `LABORATORIO`, com a mesma IA e regras do atendimento real, fora do
  Atendimento e dos indicadores; permite simular dentro/fora do horário e apagar os testes. Testes em
  `tests/integration/agents.test.ts`.

## Critérios do Dashboard (definidos no código)

- **Taxa de resolução automática** = conversas resolvidas exclusivamente pela IA ÷ conversas resolvidas no período.
- **Clientes ativos** = clientes com venda confirmada ou interação registrada no período.
- **Estoque baixo** = produtos ativos, com controle de estoque e saldo ≤ mínimo (inclui sem estoque).
- **Etiquetas de cliente**: VIP (manual ou total ≥ R$ 2.000), Recorrente (≥ 2 compras), Novo (≤ 1 compra e cadastro ≤ 30 dias),
  Inativo (sem compra há > 90 dias) — limites configuráveis em Configurações → Parâmetros.

Fórmulas do inventário: **[docs/FORMULAS.md](docs/FORMULAS.md)**. Desempenho com 60 mil SKUs: **[docs/PERFORMANCE.md](docs/PERFORMANCE.md)**.

## Atualização de dependências (25/11/2026)

Next 15 → **16.4**, Prisma 6 → **7.10** (adaptador better-sqlite3; datas mantidas em milissegundos), Zod 3 → **4.6**,
`effect` forçado para 3.22.x (`overrides`). Resultado: **`npm audit` sem alertas**. `middleware.ts` virou `proxy.ts` (convenção do Next 16);
o Prisma não lê mais o `.env` sozinho (`prisma.config.ts` e `src/server/db.ts` leem). Verificado: 66 testes, 3 E2E, build de produção,
servidor em modo produção e benchmark de 60 mil SKUs (recálculo completo 16 s, antes 25–41 s).

## Resultados de verificação (25/11/2026 — preparação para uso real)

| Verificação | Resultado |
|---|---|
| Checagem de tipos (código-fonte) / `npm run lint` | sem erros |
| `npm test` (Vitest) | **66 testes passando** em 8 arquivos — os 45 anteriores + 21 de uso real (contas, senhas, chat público, isolamento do chat entre lojas, código de confirmação por e-mail, falha de envio, campanha com falha parcial, descadastro, pedidos LGPD, exportação e anonimização) |
| `npm run test:e2e` | **3 passando** (jornada completa e responsividade desktop/celular) |
| Build de produção + servidor em modo produção | mockup 404, login sem contas demo, HSTS, cookie `Secure`, seed bloqueado |
| Conferência manual no navegador | adicionar pessoa → senha temporária → troca obrigatória; ativar chat; visitante conversa com a IA, pede atendente e recebe a resposta da equipe; visitante confirma o e-mail com código e consulta o próprio pedido; pedido LGPD pelo formulário → fila da equipe → exportação |
| Não testado | chamada real à API da Anthropic e envio SMTP real (dependem das suas chaves); `docker build` (Docker não disponível nesta máquina) |

## Resultados de verificação anteriores (24/11/2026)

| Verificação | Resultado |
|---|---|
| `npm run typecheck` / `npm run lint` | sem erros |
| `npm test` (Vitest) | **45 testes passando** em 6 arquivos — motor (T21–T23, T27), vendas (T05–T09, T13, T23, T25, T34, T37 e vendas simultâneas), IA e segurança (T02–T04, T15–T18, T29), MailX e aprovações (T10–T12, T33, T35), inventário (T21–T24, T27, T28), importação (T26) |
| `npm run test:e2e` (Playwright/Chromium) | **3 passando**: jornada principal completa (T05, T10, T14) e responsividade em desktop e celular sem erro nem rolagem horizontal (T19) |
| `npm run build` | build de produção concluído |
| `npm run bench` | 60.000 SKUs: consultas e filtros comuns entre 10 e 540 ms; recálculo completo 25–41 s em segundo plano (detalhes em docs/PERFORMANCE.md) |

Não executado / limitações dos testes: T18 foi testado com provedor simulado com falha (nenhum provedor real configurado);
T30 mede latência de serviço, não carga multiusuário; T36 verificado na aba Validação (N/D sem amostra), sem teste automatizado dedicado.

## Implementado × futuro

**Implementado (MVP):** seis módulos integrados; login e papéis; duas organizações isoladas; vendas com rascunho/confirmação/
cancelamento transacionais, FIFO, alocações com custo histórico, recebimentos e parcelas previstas; orçamentos e pipeline;
pós-venda com entrega, solicitações, devoluções (vendável/avariada), tarefas, satisfação, segmentos e consentimento;
inventário com produtos/variantes, lotes, compras, parcelas, pagamentos, ajustes, transferências, importação CSV com prévia,
indicadores 5.5.2.2, fila de prioridades, filtros/paginação no banco e exportação CSV; MailX com modelos, versões, aprovação,
agendamento local, envio simulado e campanhas com revalidação de consentimento; IA de atendimento e assistente interno
(modo demo) com ferramentas e aprovações; dashboard, relatórios, validação do MVP, auditoria e notificações.

**Preparação para uso real (25/11/2026):** contas reais e gestão de equipe, chat público do site com consentimento e confirmação por código, pedidos LGPD com exportação e anonimização,
IA via Claude, envio SMTP com descadastro, proteções de produção, Dockerfile, backup e guia de implantação.

**Futuro / fora do escopo:** integrações reais (WhatsApp, marketplaces, ERP, PDV, transportadoras), emissão fiscal,
pagamentos/estornos reais, previsão sazonal, otimização automática de compras, worker de agendamento, busca vetorial,
recuperação de carrinho abandonado, apps nativos, infraestrutura SaaS de produção e avaliação LGPD.

## Limitações conhecidas

- SQLite é adequado para a demonstração e para o cenário de engenharia medido, mas não é garantia de escala de produção.
- Recálculo completo do inventário com 60 mil SKUs leva dezenas de segundos (roda em segundo plano; ver PERFORMANCE).
- O agendador de e-mails depende de alguém abrir o MailX, do botão de processamento ou de um agendador externo chamando `/api/cron/mail`.
- Uma instância com SQLite: limites de taxa ficam em memória; para várias instâncias, migrar para PostgreSQL e armazenamento compartilhado.
- Sem recuperação de senha por e-mail (o administrador gera senha temporária) e sem política automática de retenção/apagamento de dados antigos (LGPD).
- Lint: as regras novas do React (eslint-plugin-react-hooks 7, trazidas pelo Next 16) apontam ~40 avisos de padrões antigos
  (ex.: `setState` dentro de efeito ao abrir modais), metade no mockup. Funcionam, mas ficaram como **avisos** até uma refatoração dedicada.
- Métricas de piloto (tempo, correção, conversão) exigem registros reais; sem amostra o sistema mostra N/D.
- A IA simulada cobre os fluxos previstos; perguntas fora do conjunto são encaminhadas a humanos.
