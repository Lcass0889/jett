# Desempenho — cenário de engenharia com 60.000 SKUs

Resultado **medido**, não garantia de produção. SQLite local não representa a escala de um SaaS em produção.

## Ambiente

- Apple M1 (8 CPUs), 16 GB RAM, macOS, Node.js 26.4, Next.js 15, Prisma 6.19, **SQLite** em arquivo (`prisma/stress.db`),
  conexão única (`connection_limit=1`), WAL + `synchronous=NORMAL`.
- Dados: `npm run db:stress` → organização "Estresse 60k" com **60.000 SKUs, 77.732 lotes, 5.386 compras com parcelas e pagamentos,
  30.991 vendas** (alocações, movimentações e recebimentos), incluindo legado sem custo/data (~10%), estoque parado,
  giro alto e recebimentos desconhecidos. Gerador determinístico (semente fixa).
- Medição: `npm run bench` (mediana de 3 execuções, máximo entre parênteses; exportação e recálculo completo: 1 execução).

## Após a atualização para Prisma 7 / Next 16 (25/11/2026)

Mesmo banco e mesmo hardware, adaptador better-sqlite3 do Prisma 7 (segunda execução; a primeira teve um pico isolado de 8 s logo após a
atualização do esquema):

| Operação | Mediana | Máx. |
|---|---:|---:|
| Primeira página por SKU | 7 ms | 16 ms |
| Primeira página por lote | 53 ms | 53 ms |
| Filtro depósito + "pago e parado" | 49 ms | 58 ms |
| Busca textual por SKU | 94 ms | 98 ms |
| Paginação profunda (página 1.000) | 79 ms | 79 ms |
| Cards + envelhecimento + vencimentos | 442 ms | 453 ms |
| Exportação CSV filtrada (30.052 linhas) | 904 ms | — |
| Recálculo incremental de 1 SKU | 13 ms | 54 ms |
| **Recálculo completo** | **15,9 s** | — |

## Resultados (24/11/2026, Prisma 6)

| Operação | Mediana | Máx. |
|---|---:|---:|
| Primeira página por SKU (ordenada por capital) | 10 ms | 35 ms |
| Primeira página por lote (ordenada por capital) | 55 ms | 243 ms |
| Filtro depósito + "pago e parado" (SKU) | 51 ms | 147 ms |
| Filtro idade ≥ 180 dias + categoria (lote) | 41 ms | 46 ms |
| Filtro vencimento até +30 dias (lote, ordenado por vencimento) | 21 ms | 21 ms |
| Busca textual por SKU | 137 ms | 137 ms |
| Paginação profunda (página 1.000) | 89 ms | 93 ms |
| Cards + envelhecimento + vencimentos (visão geral) | 538 ms | 624 ms |
| Fila de prioridades (top 50) | 53 ms | 55 ms |
| Cadastro de produtos (página 1) | 16 ms | 62 ms |
| Contagem de estoque baixo | 20 ms | 45 ms |
| Exportação CSV filtrada (30.007 linhas) | 1.542 ms | — |
| Recálculo incremental de 1 SKU (após venda/compra/pagamento) | 8 ms | 35 ms |
| **Recálculo completo** (mudança de data de referência ou parâmetros) | **25–41 s** | — |

Meta sugerida (≤ 2 s para primeira página e filtros comuns): **atingida** nas consultas acima no ambiente medido.
Uma medição independente feita em paralelo (outra sessão, mesmo hardware) obteve valores da mesma ordem
(ex.: primeira página por lote 110 ms; recálculo completo 28,5 s), antes da otimização da visão geral.

## Como foi obtido

- Snapshots (`LotMetric`, `ProductMetric`) com índices por organização × capital, idade, depósito, produto, prioridade e
  vencimento; filtros, ordenação e paginação **no banco**; nenhum catálogo inteiro vai ao navegador ou à IA.
- Recálculo completo: consultas por organização (sem listas `IN` gigantes), cálculo em memória (~5–9 s) e gravação
  em lote via SQL (`INSERT` de 400 linhas por instrução, ~15–27 s, maior custo). Reconstrução do saldo diário por lote em O(janela + movimentações).
- Parcelas em aberto agregadas por SQL (antes: 1,6 s carregando todas as parcelas com pagamentos).
- O recálculo completo roda **em segundo plano** quando o catálogo tem mais de 5.000 SKUs e já existe snapshot;
  as telas usam o snapshot anterior até concluir. Recálculos incrementais por SKU continuam síncronos.

Histórico: a primeira versão levava 76 s no recálculo completo e 2,9 s na visão geral.

## Limitações e próximos passos

- Gravação dos snapshots em SQLite é o gargalo do recálculo completo; em PostgreSQL usar `COPY`/tabelas temporárias,
  ou recálculo incremental diário apenas das idades (que mudam com a data) — não implementado.
- Filtros por classificação usam `LIKE` em texto de flags (sem índice); com volumes maiores, normalizar flags em tabela própria.
- A busca de produtos da nova venda e do picker do inventário é feita no servidor; listas de seleção de clientes ainda
  carregam a organização inteira (adequado a PMEs, não a milhões de clientes).
- Concorrência medida apenas em testes automatizados (vendas simultâneas); não houve teste de carga multiusuário.
