# Implantação: Jett no ar para vender por assinatura

Guia para colocar o Jett no ar como **produto**: várias lojas se cadastram pelo site e pagam uma
assinatura. **Não há conta grátis:** a loja só usa o sistema depois do primeiro pagamento confirmado. Cada loja tem a própria equipe, os próprios clientes e os próprios dados.
Arquitetura: **banco PostgreSQL no Supabase** + **site na Vercel** (ou qualquer hospedagem com Docker).

## 1. O que você precisa providenciar (contas e custos são seus)

| Item | Para quê | Onde | Custo aproximado |
|---|---|---|---|
| Banco PostgreSQL | guardar os dados de todas as lojas | **Supabase** (região São Paulo, `sa-east-1`) | grátis para começar; Pro ~US$ 25/mês (backups diários e o projeto não pausa) |
| Hospedagem do site | rodar o sistema e as rotinas diárias | **Vercel** (conecta no GitHub) — ou Railway/Render/VPS com o `Dockerfile` | grátis para começar; Pro ~US$ 20/mês para uso comercial |
| Domínio | endereço do sistema, da página de planos e do chat das lojas | registro.br e o DNS na Vercel | ~R$ 40/ano no .com.br |
| Chave da API da Anthropic | IA real (Claude) | console.anthropic.com → API Keys | por uso; limite por loja/dia (`AI_DAILY_LIMIT`) |
| Provedor de e-mail com SMTP | código do cadastro, "esqueci minha senha", avisos de cobrança, MailX | Resend, Amazon SES, Brevo | grátis/baixo no começo |
| Chave Pix (de preferência de um CNPJ) | receber as assinaturas | sua conta bancária | — |

> **Atenção ao plano grátis do Supabase:** o projeto **pausa** depois de alguns dias sem uso e não tem backup diário.
> Para clientes pagando, use o plano Pro ou rode o backup do passo 6 todos os dias.

## 2. Variáveis de ambiente (painel da Vercel → Settings → Environment Variables)

> Desde 01/12/2026 quase tudo pode ser configurado no painel **/admin → Configurações** (aba **Prontidão** mostra o que falta): endereço do site, e-mail (SMTP), chave da IA, Pix, aplicativos das lojas virtuais (Shopify, Nuvemshop, Tray, Loja Integrada), limite da IA, e-mails de aviso e o agendador das automações. O que for salvo lá vale antes da variável da Vercel; a variável continua como reserva. **Só ficam obrigatoriamente na Vercel:** `DATABASE_URL`/`DIRECT_URL`, `SESSION_SECRET` e, para a tarefa diária da Vercel, `CRON_SECRET`. `STORE_CREDENTIALS_KEY` é opcional (sem ela, as credenciais das lojas usam uma chave derivada do `SESSION_SECRET`; pôr depois não tranca o que já foi salvo). Variável nova ou trocada na Vercel só vale depois de **Deployments → Redeploy**.

Todas estão explicadas em [`.env.example`](../.env.example). Para produção:

```text
DATABASE_URL=<Supabase → Connect → Transaction pooler, porta 6543>?pgbouncer=true
DIRECT_URL=<Supabase → Connect → Session pooler, porta 5432>
DATABASE_POOL_MAX=2
SESSION_SECRET=<openssl rand -base64 48>
APP_URL=https://app.seudominio.com.br
# IA: o jeito simples é colar a chave no painel /admin → Configurações → "Chave da IA"
# (fica cifrada no banco e vale para todas as lojas). As variáveis abaixo são opcionais:
# AI_MODE=provider   AI_PROVIDER=anthropic   AI_API_KEY=<sua chave>
MAIL_MODE=smtp
SMTP_HOST=<do provedor>   SMTP_PORT=587   SMTP_USER=<...>   SMTP_PASS=<...>
MAIL_FROM=Jett <nao-responda@seudominio.com.br>
CRON_SECRET=<openssl rand -hex 32>
BILLING_MODE=manual
BILLING_PIX_KEY=<sua chave Pix>
BILLING_PIX_HOLDER=<nome do titular>
BILLING_CONTACT=<WhatsApp ou e-mail de cobrança>
```

- A senha do banco vai **só** nessas variáveis (nunca no código).
- **Sem `MAIL_MODE=smtp` o cadastro pelo site fica fechado em produção** (o código de confirmação precisa chegar por e-mail).
- Chave Pix, titular e contato de cobrança são configurados no painel `/admin` (Configurações); as variáveis `BILLING_PIX_*` só servem de valor inicial.

## 3. Publicar

**Criar as tabelas no Supabase (uma vez, e a cada versão que mudar o esquema):** com os endereços do Supabase no
arquivo `.env.supabase` (fora do controle de versão), rode `npm run db:push:supabase`. O comando só adiciona tabelas e
colunas, **recusa sozinho** qualquer mudança que apagaria dados e, em seguida, **fecha a API pública automática do
Supabase** para as tabelas do Jett (RLS ligado sem permissões e acesso retirado dos papéis `anon`/`authenticated`).
O Jett conecta direto no banco e não usa essa API; aberta, ela deixaria qualquer pessoa com a chave pública ler os dados.

> Na rede sem IPv6, use os endereços do **pooler** (`aws-0-<região>.pooler.supabase.com`, usuário `postgres.<id-do-projeto>`):
> a "Direct connection" (`db.<id>.supabase.co`) só funciona por IPv6.

**Vercel:**
1. Suba o código para um repositório no GitHub (privado) e importe na Vercel ("Add New → Project").
2. Cadastre as variáveis do passo 2 (Production).
3. Deploy. O `vercel.json` já agenda as rotinas diárias (cobrança às 8h e e-mails agendados às 9h, horário de Brasília);
   a Vercel envia o `CRON_SECRET` sozinha.
4. Em Settings → Domains, adicione `app.seudominio.com.br` e siga as instruções de DNS.

**Alternativa com Docker** (Railway, Render, VPS): use o `Dockerfile`; ele aplica o esquema pela `DIRECT_URL` ao iniciar.
Não precisa de disco persistente (os dados ficam no Supabase).

## 4. Painel de administração (/admin) e as lojas do beta

O painel do dono do Jett fica em **`/admin`**, com login próprio (separado das lojas):
visão geral (receita, lojas, pagamentos), lojas, pagamentos e configurações.

1. **Primeiro acesso (uma vez):** `npm run admin:create -- --nome "Seu Nome" --email voce@exemplo.com`
   com o `.env.supabase` carregado (`set -a; . ./.env.supabase; set +a`). Mostra uma senha temporária uma vez;
   no primeiro acesso a `/admin/entrar` o painel pede uma senha nova. Outras pessoas: **Configurações → Adicionar pessoa**.
2. **Chave Pix:** em **Configurações → Recebimento por Pix** (vale na hora para as faturas; não precisa mexer na Vercel).
3. **Lojas do beta (já pagaram):** **Lojas → Nova loja**, situação "Já pagou", plano e valor recebido.
   O sistema cria a loja, o acesso do responsável (senha temporária mostrada uma vez) e a fatura paga.
4. **Lojas novas:** entram por `/planos` → "Assinar" → código no e-mail → a conta nasce **aguardando pagamento**,
   com a fatura e a sua chave Pix. Você recebe um aviso, confere o Pix e clica em **Confirmar pagamento**
   (Visão geral ou Pagamentos): a loja é liberada na hora.
5. **Sua própria loja (se usar o Jett na sua empresa):** **Lojas → Nova loja**, situação "Cortesia".

Nunca rode `npm run db:seed`/`db:reset` em produção (o seed de demonstração é bloqueado em produção).

## 5. Como a cobrança funciona

| Momento | O que acontece |
|---|---|
| Cadastro | a conta nasce **aguardando pagamento** com a 1ª fatura (vence em 3 dias). Nada funciona até o pagamento. |
| Loja paga o Pix (1ª fatura ou renovação) | você confere no banco e clica **Confirmar pagamento** em `/admin`. A loja recebe aviso. |
| Exceção | em `/admin` você pode dar **acesso temporário** (alguns dias) ou **cortesia** (sem cobrança) a uma loja. |
| Fatura vence sem pagamento | "pagamento atrasado" com 7 dias de tolerância; depois, só consulta até o pagamento. |
| Renovação | no fim de cada período o sistema gera a fatura seguinte (vence em 3 dias). |
| Subir de plano | vale na hora; fatura só da diferença proporcional. |
| Descer de plano ou trocar mensal/anual | vale na renovação. Descer é bloqueado se a equipe passar do limite do plano. |
| Cancelamento | vale no fim do período pago; depois, só consulta. Dados guardados por 30 dias (a exclusão final é manual). |

Limites por plano ficam em [`src/lib/plans.ts`](../src/lib/plans.ts) (preços, pessoas, conversas com IA, e-mails).
O número de pessoas é bloqueado no limite; conversas com IA e e-mails só aparecem como uso (sem bloqueio).
No plano **Essencial** um assistente único responde tudo; agentes separados e o laboratório ficam no Profissional e no Completo.

**Provedor de pagamento (depois):** para boleto, cartão recorrente e confirmação automática do Pix, contrate um
provedor (Asaas, Mercado Pago, Pagar.me, Stripe). A troca fica em `src/server/billing/` sem mexer no resto.

## 6. Rotinas de operação

| Rotina | Como |
|---|---|
| **Prazos da cobrança (diário)** | já agendado na Vercel (`vercel.json`). Em outra hospedagem: `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://SEU-ENDERECO/api/cron/billing` às 8h. Os prazos também são aplicados quando a loja usa o sistema. |
| **E-mails agendados das lojas** | na Vercel grátis, uma vez por dia (o plano grátis só permite rotinas diárias); no Pro ou em outra hospedagem, a cada 5 min: `.../api/cron/mail`. Os agendados também saem quando alguém abre o MailX. |
| **Automações + e-mails agendados + lojas virtuais (a cada 10 min, grátis)** | o próprio Supabase chama `.../api/cron/automacoes` a cada 10 minutos (pg_cron + pg_net, com a senha guardada no cofre do Supabase). Ligue em **/admin → Configurações → Agendador** (um clique; o painel gera a senha). Alternativa pelo terminal: `CRON_SECRET=... APP_URL=https://SEU-ENDERECO npm run agendador:supabase`. A Vercel também chama uma vez por dia, como reserva. Mensagens para clientes só saem das 8h às 21h no horário da loja. |
| **Backup diário** | Supabase Pro faz sozinho. Além disso (ou no plano grátis): `DIRECT_URL=... sh scripts/backup-db.sh ./backups 14` e guarde a pasta fora do computador. Teste restaurar de vez em quando. |
| **Pagamentos** | abra `/admin` todo dia útil: "Pagamentos a confirmar". |
| **Atualizar o sistema** | nova versão do código → a hospedagem reconstrói a imagem; o esquema é aplicado na subida. Faça um backup antes. |
| **Custo da IA** | acompanhe no console da Anthropic; ajuste `AI_DAILY_LIMIT`. |

## 7. O que já está protegido

- Login com senha forte, bloqueio após tentativas erradas, sessões de 12 h em cookie `HttpOnly`/`Secure`.
- "Esqueci minha senha" por link de uso único (1 hora); a resposta não revela se o e-mail tem conta; ao trocar, as sessões abertas são encerradas.
- Cadastro pelo site com código de 6 números por e-mail (15 min, 5 tentativas), armadilha para robôs e limite por rede e por e-mail.
- Permissões por papel verificadas no servidor; cada loja só vê os próprios dados. Só o administrador da loja mexe no plano e na cobrança.
- Conta suspensa ou cancelada: o servidor recusa qualquer alteração (só consulta) e o chat do site da loja fica fechado.
- O painel `/admin` tem login, senha e sessão próprios (8 h, cookie `SameSite=Strict`), limite de tentativas e troca obrigatória da senha temporária; não mostra dados dos clientes das lojas.
- Requisições que alteram dados vindas de outros sites são recusadas; HTTPS obrigatório (HSTS) em produção; mockup e contas de demonstração escondidos em produção.
- Chat público, IA e e-mail: mesmas proteções do piloto (aviso de IA, consentimento, verificação por código, nada sai sem aprovação).

## 8. Limites (leia antes de divulgar)

- **Limites de tentativas (login, cadastro, chat) ficam na memória de cada instância.** Na Vercel isso é mais fraco que num servidor único; para escala, guardar os contadores no banco ou num Redis.
- **Cobrança manual por Pix:** você confirma cada pagamento. Boleto, cartão e confirmação automática exigem um provedor de pagamento.
- **Nota fiscal** do serviço não é emitida pelo sistema (faça pelo seu contador ou pela prefeitura).
- **Termos de uso** (`/termos`) são um texto-base: inclua razão social e CNPJ e passe por um advogado antes de vender em escala.
- **Canais:** chat do site e e-mail. WhatsApp, Instagram e marketplaces não estão integrados.
- **Exclusão de dados após cancelamento** é manual (30 dias): não há rotina automática.
- Não há monitoramento/alertas automáticos; consulte os registros (logs) da hospedagem.
