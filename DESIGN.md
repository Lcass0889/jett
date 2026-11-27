---
name: XITERS
description: Gestão comercial para lojas pequenas — identidade atual do sistema, com acabamento "feito por gente".
colors:
  brand: "#6b46e5"
  brand-600: "#5a37d1"
  brand-700: "#4a2bb3"
  brand-50: "#f3f0fe"
  brand-100: "#e6dffd"
  sidebar: "#17142a"
  sidebar-2: "#221e38"
  sidebar-text: "#b4b0cb"
  canvas: "#f6f6f9"
  surface: "#ffffff"
  ink: "#1e1b2e"
  ink-2: "#4b4760"
  ink-3: "#6e6a82"
  line: "#e5e3ec"
  line-2: "#f0eff4"
  ok: "#1f7a4d"
  warn: "#a15c07"
  bad: "#b42318"
  info: "#2453b8"
typography:
  page-title:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
  body:
    fontFamily: "Manrope Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
rounded:
  control: "8px"
  card: "16px"
  hero: "24px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "40px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
---

# Design System: XITERS

## Overview
Identidade do sistema atual: roxo da marca usado com parcimônia, menu lateral escuro, fonte Manrope, cartões brancos sobre fundo cinza-claro e uma faixa escura de boas-vindas no painel. É a base aprovada pela usuária (25/11/2026). Um redesenho alternativo ("caderno de balcão") foi testado e recusado por parecer feito por IA.

## Acabamento "feito por gente" (regras de texto e composição)
- Fatos no lugar de frases de efeito: "Hoje: 2 vendas (R$ 240,00) e 1 conversa nova", não "Separamos o que pede atenção primeiro".
- Nomes antes de números e códigos: "Rafael S. espera resposta", "Short Esportivo P acabou".
- Comparações escritas: "R$ 9.424,70 a mais que nos 30 dias anteriores", não "▲786%".
- Sem subtítulo explicando o óbvio em cada cartão; sem parágrafos de escopo de filtro.
- Uma informação em um lugar só (sem "Para hoje" e "Pede sua atenção" repetindo o mesmo).
- Ícone só onde ajuda a achar a ação principal; plurais corretos, nunca "(s)".
- Menos números por linha (4, não 6), cada um com uma frase de contexto.

## Components
Botões de 40px, cartões de 16px, faixa de boas-vindas de 24px, etiquetas em pílula com ícone de estado, tabelas com cabeçalho cinza. Gráficos sem animação de entrada.

## Movimento (por enquanto só na demonstração, `[data-ui="v2"]`)
- Personalidade corporativa: curva `cubic-bezier(0.2, 0, 0, 1)` (GSAP: `power3.out`), durações 150 / 250 / 400 ms, sem quique, nada em loop.
- Onde há movimento: entrada da faixa de boas-vindas (1x por sessão), números que contam ao trocar período/canal, linha da aba ativa, toque nos botões (escala 0,97), avisos, janelas (folha no celular), menu do celular, mensagens novas no chat (o histórico aparece parado).
- "Reduzir movimento" do sistema: sem deslocamento nem contagem, só esmaecer curto.
- Se o navegador não entregar quadros (aba em segundo plano), a animação termina no estado final. Código em `src/mockup/motion.tsx` e `src/app/globals.css`.

## Versão "unslop" (comparação, só em /mockup-unslop)
Mesmas telas e dados de /mockup, com o acabamento da skill unslop (Damir Sokolovsky, @heydamir, CC BY 4.0), em modo polimento:
cinzas neutros (grafite) no lugar dos lilás, cor da marca só na ação principal, na seleção e no gráfico; pesos 400–600 e títulos sem
aperto de letras; ícone de brilho da IA removido; selos como etiquetas (raio 6); contadores do menu em texto discreto; título do painel
com a data ("Bom dia, Gustavo" vira linha pequena); gráfico "Por dia" com os últimos 7 dias em destaque e o resto em cinza; assinatura:
centavos menores e elevados nos valores do painel, como etiqueta de preço. Tudo fica em `[data-skin="unslop"]` / variante `un:`.

## Versão "impeccable + Emil Kowalski" (comparação, só em /mockup-impeccable)
Mesmas telas e dados de /mockup, mesma identidade (roxo, menu escuro, Manrope), com o polimento das skills impeccable
(impeccable.style, modo polish) e Emil Kowalski (emilkowalski/skills: emil-design-eng, mobile-native). Tudo em
`[data-skin="impeccable"]` (só CSS, em `src/app/globals.css`):
cartões e menus com anel translúcido + sombra curta no lugar da borda sólida (elevação declarada uma vez); menus abrem
a partir do botão (escala 0,96 → 1, 160 ms); curvas mais decididas (`cubic-bezier(0.23, 1, 0.32, 1)`); toque de pressão
(0,98) em itens do menu, abas e botões de abrir; item ativo do menu sem a barrinha lateral; seleção de texto, cursor,
barra de rolagem e sublinhado no tom da marca; títulos com -0,02em; números de tabela alinhados; no celular, campos com
16 px (sem zoom no iPhone) e botões que não selecionam texto ao segurar.

## Identidade "Jett" (todo o site desde 26/11/2026: sistema real e demonstração; `data-skin="jett"` no `<body>`)
Desde 26/11/2026 a demonstração principal /mockup usa este acabamento (igual a /mockup-jett), na paleta de `brand/jett/GUIA.md`, polidas com a skill impeccable (modo polish). A estrutura
aprovada fica (menu escuro, faixa de boas-vindas, Manrope); o roxo vira azul. Tudo fica em `[data-skin="jett"]` / variante `jt:`.
- Cores: azul da marca **#2E9CDE** (escolhido pela usuária em 26/11/2026) em botões, aba ativa, gráficos, logo e ícone
  ativo do menu, sempre com texto marinho `#0E2A47` (4,8:1; com branco daria 3:1). Textos e links em azul usam o tom
  escuro da mesma cor `#18699A` (6:1 no branco). Menu e faixa em marinho; legenda dos gráficos em cinza-escuro.
- Painel: sem a data solta acima do "Bom dia" (ela entra na frase do dia); "Para hoje" vira título; textos pequenos da lista
  sobem para 65% de branco (6:1); botões da faixa logo abaixo da frase e, no celular, empilhados na largura toda;
  números de Atendimento em 2 colunas no celular, como as outras seções.
- Menu: item ativo marcado por fundo e ícone azul-claro, sem barrinha lateral; foco visível em azul-claro sobre o marinho.
- Menu recolhe sozinho no computador (só ícones): abre por cima do conteúdo ao passar o mouse ou com o teclado e só fecha
  quando o mouse (ou o foco) sai; cada módulo tem a lista das suas abas (nome leva à área, setinha abre a lista).
- Logo: o "Jett" enviado pela usuária (26/11/2026), vetorizado em `brand/jett/logo/` e em `src/mockup/JettLogo.tsx`;
  branco no menu marinho, alinhado à coluna dos ícones; só o J com o menu recolhido; marinho no cabeçalho branco das telas
  do cliente; ícone da aba: J branco no quadrado #2E9CDE.
- Campos obrigatórios (demonstração e sistema real, desde 26/11/2026): no lugar do balão do navegador ("Preencha este campo."), mensagem da
  própria interface abaixo do campo, com ícone e borda em vermelho de erro, texto que diz o que falta ("Informe o e-mail.",
  "Digite um e-mail válido, como nome@loja.com.br."); foco no primeiro campo com problema; some ao corrigir. Código em `src/components/ui`.

## Menu e qualidade da IA (sistema real e demonstração, desde 26/11/2026)
- Menu lateral recolhe sozinho (só ícones); abre ao passar o mouse ou com o teclado e empurra a tela (não cobre). Cada setor tem
  a lista das suas abas (nome leva à área, setinha abre a lista); ao recolher, as listas fecham. Animação: a borda do menu
  anda por `width` (elemento fixo, barato) e a tela desliza por `transform` (FLIP), sem recalcular a página a cada quadro;
  gráficos esperam 300 ms para se redesenhar.
- Atendimento: cada resposta da IA tem "Por que esta resposta?" (o que o cliente quer, motivo, dados usados, o que faltou),
  "Está adequada" / "Corrigir" (a correção guarda como deveria ter sido; a mensagem enviada não muda) e selo
  "Tentativa de manipulação ignorada" na mensagem do cliente. No sistema real tudo fica no `meta` da mensagem.
- Perguntas que a IA não soube responder aparecem em Configurações → Base de conhecimento ("Cadastrar resposta" / "Ignorar");
  painel mostra "Respostas da IA aprovadas" (com "dados insuficientes" / "amostra pequena") e o aviso em "Para hoje".
- Painel do sistema real igual ao da demonstração (26/11/2026): faixa escura com o dia de hoje e "Para hoje" (pessoas e
  produtos pelo nome), números soltos por seção (Vendas, Atendimento, Estoque e fornecedores) comparando com o período
  anterior por extenso, "Por dia" + "Mais vendidos" e "Últimas movimentações". A aba "Validação do MVP" só aparece para
  quem registra medições do piloto. O movimento (contagem e entrada) fica em `src/components/motion.tsx`.
