# Fórmulas e premissas do Inventário Inteligente

Todos os indicadores são calculados no **backend** pelo motor determinístico `src/lib/stock-engine.ts`
(função pura, sem I/O, testada em `tests/unit/stock-engine.test.ts`). O serviço `src/server/services/intelligence.ts`
carrega os dados, executa o motor e grava snapshots (`LotMetric`, `ProductMetric`) usados pelas telas com filtros,
ordenação e paginação no banco. A IA **não calcula** nada: apenas explica os números já calculados.

## Parâmetros (Configurações → Parâmetros)

| Parâmetro | Padrão | Uso |
|---|---|---|
| Data de referência | hoje no fuso da organização (America/Sao_Paulo) | base de idades, janelas e vencimentos; configurável para testes |
| Janela de vendas | 30 dias (30/60/90) | velocidade, dias sem vender, CMV do giro |
| Idade de estoque parado | 90 dias | lote parado por idade quando **idade > limite** |
| Dias sem venda | 30 dias | SKU parado quando **dias sem vender ≥ limite** |
| Excesso de cobertura | 180 dias | cobertura acumulada (FIFO) acima do limite |
| Lote de alto valor | R$ 2.000,00 | capital a custo do lote antigo |
| Vencimento próximo | 15 dias | prioridade "sem giro e parcela próxima/vencida" |

A janela de vendas é **inclusiva**: `[referência − (janela − 1), referência]`. Consideram-se apenas vendas confirmadas,
líquidas de cancelamentos (alocações revertidas) e devoluções (quantidade/receita devolvidas). Ajustes, reservas e
transferências **não** contam como venda.

## Premissas operacionais

- **FIFO por depósito** é a hipótese operacional do MVP: saldo legado sem data primeiro, depois lote mais antigo.
  A alocação persiste lote, quantidade e custo (`SaleLotAllocation`). **Não** confirma o fluxo físico sem rastreio real.
- Cancelamento reverte as alocações originais (uma única vez); devolução vendável autorizada retorna ao **lote original**
  (preserva idade e custo); devolução avariada não retorna ao estoque vendável.
- Transferência cria lote de destino com mesma data, custo e vínculo de compra (rastreabilidade); o lote de origem
  registra `quantityTransferredOut` para não duplicar custo original.
- Parcelas não vinculadas a itens são **rateadas proporcionalmente ao custo dos itens** pelo método do maior resto
  (conserva centavos, desempate pelo índice). Parcelas vinculadas a um item são atribuídas só a ele.
- Se a soma das parcelas ≠ custo da compra, a compra fica **DIVERGENTE** e não é analisada financeiramente até conciliar.
- Recebimentos de clientes são rateados por alocação proporcionalmente à receita líquida (`recebido ÷ total líquido do pedido`, limitado a 100%).
  Pedido com recebimento marcado como **desconhecido** torna a recuperação financeira do lote **"não mensurada"**.
- Saldos sem lote/custo/data entram como **legado não identificado**: idade, capital, margem, pagamento e previsão = N/D.

## Indicadores

| Indicador | Fórmula implementada |
|---|---|
| Idade do lote | `dias(recebimento → referência)`; N/D sem data |
| Idade média do estoque | `Σ(idade × saldo) ÷ Σ saldo` (só unidades com idade conhecida); mostra também o lote mais antigo |
| Dias sem vender | `dias(última venda válida → referência)`; sem vendas: dias desde o 1º recebimento conhecido ("sem vendas registradas"); sem datas: N/D |
| Estoque parado | lote com saldo e `idade > limite` **ou** SKU com `dias sem vender ≥ limite` — motivos exibidos separadamente |
| Velocidade | `unidades líquidas vendidas na janela ÷ dias da janela`; alerta de histórico incompleto (1º registro após o início da janela ou lotes legados) e de ruptura (saldo 0 com demanda) |
| Cobertura (dias) | `saldo ÷ velocidade`; saldo 0 → 0; velocidade 0 → **"sem previsão"** (nunca 0 nem data inventada) |
| Dias para esgotar o lote | `⌈(saldo dos lotes anteriores no FIFO + saldo do lote) × janela ÷ unidades vendidas⌉` (aritmética inteira) |
| Data estimada de esgotamento | `referência + dias para esgotar` |
| Giro | `CMV da janela ÷ estoque médio a custo`, com estoque médio = média dos **saldos diários reconstruídos** a partir das movimentações de cada lote; N/D com custo ausente ou denominador zero |
| Capital em estoque | `Σ saldo do lote × custo unitário de aquisição` (nunca preço de venda); lotes sem custo contados à parte |
| Situação do fornecedor | Pago / Parcial / A vencer / Vencido / Sem dados / Divergente, com pagamentos até a referência; saldo em aberto e próximo vencimento separados |
| Capital pago ainda em estoque | `saldo × custo × fração paga` (0–100%) — **estimativa de atribuição** por rateio |
| Recuperação comercial | `receita líquida das unidades vendidas do lote ÷ custo original do lote` (pode passar de 100%); valor recuperado e restante (≥ 0) |
| Recuperação financeira | `recebimentos efetivos atribuídos ÷ custo original`: recuperado / parcial / não recuperado; "não mensurado" se houver recebimento desconhecido |
| Prazo × giro | compara a data estimada de esgotamento com o próximo vencimento em aberto: giro antes do vencimento / **giro posterior ao vencimento** / sem previsão / parcela vencida |
| Risco de caixa até o vencimento | para cada parcela em aberto (cota do lote): `recebimentos efetivos + min(saldo, ⌊velocidade × dias até o vencimento⌋) × preço médio líquido ≥ parcelas acumuladas?` → coberto/déficit **projetado**; sem dados → indeterminado. Hipóteses exibidas na tela (preço médio, ritmo, recebimento à vista); **não** considera caixa da empresa nem outras obrigações |

### Exemplo de referência (seção 5.5.2.4 — testes T21/T22)

100 un. a R$ 80,00 recebidas há 90 dias; parcelas de R$ 4.000 (paga) e R$ 4.000 (vence em 7 dias);
40 vendas de R$ 120,00 nos últimos 30 dias, todas recebidas:

- saldo 60 un.; capital `60 × 80 = R$ 4.800,00`; fração paga 50% → capital pago atribuído **R$ 2.400,00**;
- recuperação comercial e financeira `4.800 ÷ 8.000 = 60%`; custo não recuperado **R$ 3.200,00**;
- velocidade `40 ÷ 30`; esgotamento `⌈60 × 30 ÷ 40⌉ = 45 dias` > prazo de 7 dias → **giro posterior ao vencimento**; fornecedor **parcial**.

SKU pago com 120 dias sem venda → "pago e parado" (prioridade 1) e **"sem previsão"** de esgotamento (sem divisão por zero).

## Classificações e fila de prioridades

Classificações **não exclusivas** por lote: parado por idade, sem venda, pago e parado, lote antigo de alto valor,
giro após vencimento/sem previsão, parcela vencida, excesso de cobertura, dados faltantes (+ por SKU: estoque baixo,
reposição, ruptura, histórico incompleto). Os cards somam capital **deduplicado por lote** — um lote em várias
categorias é contado uma vez em cada card, nunca somado entre cards.

Fila (primeiro critério atendido define o grupo; motivo em texto com números):
1. Mercadoria paga e parada; 2. Lote antigo com alto valor; 3. Sem giro e parcela próxima/vencida;
4. Excesso de cobertura; 5. Dados faltantes; 6. Reposição dos mais vendidos (saldo ≤ mínimo ou cobertura < 15 dias com vendas).

## Recalculo

- Após cada mutação (venda, cancelamento, devolução, compra, pagamento, ajuste, transferência, importação):
  recálculo **incremental** só dos SKUs afetados.
- Mudança de data de referência ou de parâmetros: recálculo **completo** — síncrono até 5.000 SKUs; acima disso,
  roda em segundo plano e as telas usam o snapshot anterior até concluir (ver docs/PERFORMANCE.md).
