# Planos de animação (improve-animations, esforço rápido) — 25/11/2026

Escopo: interface nova do mockup ([data-ui="v2"]). Produto de gestão: movimento discreto, só para comunicar estado.

| # | Plano | Gravidade | Estado |
|---|---|---|---|
| 001 | Recolher menu sem animar width/padding | ALTA | aplicado |
| 002 | Gaveta do assistente e menu do celular com curva de gaveta | MÉDIA | aplicado |
| 003 | Menus suspensos crescem a partir do gatilho | MÉDIA | aplicado |
| 004 | Reduzir movimento mantém fades | MÉDIA | aplicado |
| 005 | Retorno de toque nos botões | BAIXA | aplicado |

Ordem: 001 → 004 → 003 → 002 → 005. Sem dependências entre si.
Tokens: --ease-out: cubic-bezier(0.23, 1, 0.32, 1); --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1).
Verificação (feel-check): DevTools > Animations a 10% de velocidade; abrir/fechar menus 10x seguidas; testar com "Reduzir movimento" ligado no sistema.
