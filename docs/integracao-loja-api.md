# Integração da loja virtual com o Jett

O Jett conecta a loja virtual da empresa e passa a trocar dados com ela sozinho:

| Da loja para o Jett | Do Jett para a loja |
|---|---|
| Produtos e variações (ligados pelo SKU; os que só existem na loja são criados no Jett com o preço da loja) | Saldo de estoque (quando "o Jett manda no estoque") |
| Pedidos **pagos** → vendas confirmadas (baixa FIFO, recebimento, e-mail de confirmação) | Status de entrega (enviado / concluído) |
| Pedidos cancelados → venda cancelada e estoque devolvido | Produtos publicados a partir do Jett (como rascunho) |
| Clientes (juntados pelo e-mail; consentimento de marketing da loja) | Botão do chat com a IA nas páginas da loja |
| Carrinhos abandonados → oportunidade (+ e-mail para aprovação se o cliente aceitou novidades) | |

Onde fica: **Configurações → Loja virtual** (`/configuracoes?tab=loja`). No cadastro pelo site, depois de confirmar o e-mail, a pessoa cai nesta aba com o aviso "Último passo".

## Plataformas

| Plataforma | Como conecta | O que precisa no servidor |
|---|---|---|
| Nuvemshop | Autorização (OAuth) | `NUVEMSHOP_APP_ID`, `NUVEMSHOP_CLIENT_SECRET` (app de parceiro) |
| Shopify | Autorização (OAuth) | `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` (app no Partner Dashboard) |
| Tray | Autorização | `TRAY_CONSUMER_KEY`, `TRAY_CONSUMER_SECRET`, `TRAY_WEBHOOK_TOKEN` (app aprovado pela Tray) |
| Loja Integrada | Chave de API da loja | `LOJA_INTEGRADA_APP_KEY` (chave de aplicação do Jett) |
| WooCommerce | Chave REST da loja (ck_/cs_) | nada |
| VTEX | App key + app token da loja | nada |
| Outra plataforma / site próprio | API do Jett (abaixo) | nada |
| Loja de teste | Simulação | só fora de produção, ou `STORE_ALLOW_SIMULATION=1` |

Sem as variáveis de uma plataforma, ela aparece na tela como indisponível, com o motivo.

Obrigatório em produção: `STORE_CREDENTIALS_KEY` (texto aleatório com 32 caracteres ou mais). Os tokens e as chaves das lojas ficam cifrados com AES-256-GCM e nunca voltam para a tela; só os 4 últimos caracteres aparecem. **Se essa chave for trocada, todas as lojas precisam ser conectadas de novo.**

### Endereços para cadastrar nos apps das plataformas

- Retorno da autorização: `https://<APP_URL>/api/lojas/oauth/<nuvemshop|shopify|tray>/retorno`
- Avisos automáticos (webhooks): o Jett cadastra sozinho `https://<APP_URL>/api/lojas/webhook/<id da conexão>`, exceto na Tray, que usa um endereço único por app: `https://<APP_URL>/api/lojas/webhook/tray?t=<TRAY_WEBHOOK_TOKEN>`, cadastrado pelo suporte da Tray.
- Privacidade (exigidos por Shopify e Nuvemshop): `https://<APP_URL>/api/lojas/privacidade/shopify` e `https://<APP_URL>/api/lojas/privacidade/nuvemshop?tipo=<store/redact|customers/redact|customers/data_request>`. Cada pedido vira um pedido de privacidade em Configurações → Privacidade (LGPD).

### Varredura periódica

`/api/cron/lojas` (com `Authorization: Bearer <CRON_SECRET>`) termina importações, busca pedidos cujos avisos se perderam, carrinhos abandonados e reenvia saldos pendentes. Rode a cada 10 a 15 minutos. O `vercel.json` traz uma execução diária, porque o plano Hobby da Vercel só permite isso. Em plano pago, ou com um agendador externo, use `*/15 * * * *`.

### Regras importantes

- **Pedido só entra quando está pago.** Pendente é ignorado até o aviso de pago chegar.
- **Sem estoque no Jett**, o pedido pago entra como **rascunho** e a equipe recebe um aviso. O saldo nunca fica negativo.
- **O frete não entra no total da venda no Jett**: ele fica anotado na venda. O recebimento registrado é o valor dos produtos.
- **Preço**: cada venda entra com o preço cobrado na loja. O Jett não altera os preços da loja.
- **Quem manda no estoque** (opção): "o Jett" (padrão) envia o saldo do Jett para a loja a cada movimento; "a loja" iguala o saldo do Jett ao da loja, com ajuste e motivo registrados.
- **Conta aguardando pagamento ou suspensa**: a conexão fica salva, mas nada é sincronizado até a liberação.
- **Repetição**: o mesmo aviso pode chegar várias vezes (webhook repetido mais a varredura) sem duplicar nada.

---

## API do Jett para sites próprios

Para lojas que não usam uma plataforma pronta. Ao conectar "Outra plataforma ou site próprio", o Jett mostra **uma única vez** um token `jett_...`. Envie-o em todas as chamadas:

```
Authorization: Bearer jett_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### Enviar um pedido

`POST /api/lojas/externa/pedidos` (JSON, até 200 KB, até 600 pedidos por hora)

```json
{
  "id": "A-10231",
  "numero": "10231",
  "status": "pago",
  "criadoEm": "2026-11-27T14:05:00-03:00",
  "cliente": { "id": "77", "nome": "Beatriz Nogueira", "email": "beatriz@exemplo.com", "telefone": "(11) 98888-1020", "aceitaMarketing": true },
  "itens": [
    { "sku": "RUN-PRO-42", "nome": "Tênis Run Pro – 42", "quantidade": 1, "precoUnitario": 299.90 }
  ],
  "desconto": 10.00,
  "frete": 19.90,
  "total": 309.80,
  "pagamento": "pix"
}
```

- `status`: `pago` | `pendente` | `cancelado`. Envie de novo com `cancelado` para cancelar a venda e devolver o estoque.
- `pagamento`: `pix` | `cartao_credito` | `cartao_debito` | `boleto` | `outro`.
- Valores em reais (número ou texto `"299,90"`). Os itens são ligados aos produtos do Jett pelo **SKU**. SKU desconhecido vira produto novo sem estoque, e o pedido fica como rascunho.
- Reenviar o mesmo `id` não duplica nada.

Resposta: `{ "ok": true, "resultado": "CRIADO" | "RASCUNHO" | "CANCELADO" | "JA_EXISTE" | "IGNORADO", "mensagem": "..." }`

### Consultar estoque e preços

`GET /api/lojas/externa/estoque`, até 120 consultas por hora (uma a cada 30 s basta).

```json
{ "produtos": [ { "sku": "RUN-PRO-42", "nome": "Tênis Run Pro – 42", "preco": 299.9, "estoque": 12 } ] }
```

`estoque: null` = item sem controle de estoque (serviço).

Erros: `401` token inválido, `400` dados inválidos (com a explicação), `402` conta Jett suspensa, `409` sincronização pausada, `429` limite de chamadas.
