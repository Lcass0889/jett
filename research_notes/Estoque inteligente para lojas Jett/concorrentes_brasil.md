# Estoque inteligente: o que concorrentes brasileiros oferecem a pequenos varejistas (2026)

Research date: 2026-11-28. Method: web search plus fetches of vendor pricing pages, help centers, Reclame Aqui and Shopify app listings. Many vendor pricing pages render their per-plan checkmarks in JavaScript, so the fetched text often lists a feature without showing which plan has it. Those cases are marked "per-plan inclusion unclear". Reclame Aqui complaint pages returned HTTP 403, so complaint details come from search-result snippets only.

## 1. Which smart-inventory features does each vendor offer?

### Takeaway
The standard "estoque inteligente" offer for small shops is the same everywhere: estoque mínimo set per product, an alert or "relatório de estoque mínimo/necessidade de compra", curva ABC, multidepósito/CDs, lotes e validade, kits/composição, and channel sync. Days of coverage, depletion date, stagnant capital and stock aging buckets were not documented as native features at any vendor found (Bling, Olist Tiny, Omie, Conta Azul, Nuvemshop, Tray). Real purchase suggestion (sugestão de compra calculated from sales history, stock in transit and reorder point) is documented only at UpSeller (a marketplace ERP) and is advertised in mid or upper plans of Olist ("Planejamento de compras", "Necessidade de compras") and Bling ("Curva ABC e planejamento de compras").

### Cited Findings

**Bling (owned by LWSA)**
- Estoque mínimo per product: "O usuário define um nível mínimo de estoque para cada produto", and when stock reaches it "um alerta automático é enviado no painel do sistema" (vendor blog, not help center). Source: [Bling blog: 5 funcionalidades](https://blog.bling.com.br/funcionalidades-bling-que-voce-precisa-conhecer/)
- "Relatório de necessidade de compra (itens que precisam de reposição)", with product code, sales per period, current stock and last purchase price. Source: [Bling blog: relatório de estoque](https://blog.bling.com.br/relatorio-de-estoque/)
- The pricing page lists "Curva ABC e planejamento de compras" under the "Meu Negócio" dashboards, available on Titânio, Diamante and Elite (not Cobalto). It also lists "Relatórios de estoque, incluindo de curva ABC", "Cadastro de múltiplos depósitos", "Controle de lotes e validades", "Cadastro de produtos com variações e composições", "Criação de pedidos de compra" and "Check-in de recebimentos" (per-plan inclusion unclear). Multiempresas: Titânio up to 3 accounts, Diamante up to 5, Elite up to 10. Source: [Bling planos e preços](https://www.bling.com.br/planos-e-precos)
- The fetched pricing page did not mention estoque máximo, giro, reserva de estoque or transferência. Source: [Bling planos e preços](https://www.bling.com.br/planos-e-precos)
- Bling's blog publishes the safety-stock formula (vendas diárias máximas × prazo máximo − vendas médias × prazo médio), so it teaches the concept. No native estoque de segurança calculation was found. Source: [Bling blog: estoque de segurança](https://blog.bling.com.br/estoque-de-seguranca/)

**Olist ERP (formerly Tiny)**
- The comparison table lists "Controle de estoque", "Planejamento de compras" and "Gerenciamento de lotes e validades" under "Suprimentos" (per-plan inclusion unclear). "Gestão de estoque" is a highlight of Avance, and "Multiempresa" is added from Construa. Stock syncs per month: Avance 150 mil, Construa 300 mil, Impulsione 600 mil, Domine 900 mil. Source: [Olist planos](https://olist.com/planos/)
- On the Wix App Market listing, "DRE e Necessidade de compras" first appears in the Impulsione tier and "Controle de estoque sincronizado" in Avance. Source: [Wix App Market: Olist ERP](https://pt.wix.com/app-market/tiny-erp)
- I found no official help-center description of how Tiny's "necessidade de compras" calculates quantities.

**Omie**
- Estoque mínimo is set per product in the product record ("No Omie é possível informar o estoque mínimo no cadastro dos seus produtos"). The "Estoque Mínimo" report lives under Compras, Estoque e Produção > Relatórios. Source: [Omie ajuda: estoque mínimo](https://ajuda.omie.com.br/pt-BR/articles/6843463-relatorios-compras-estoque-e-producao-estoque-minimo)
- Omie's feature page claims curva ABC and giro de estoque integrated with sales, purchases and finance. Source: [Omie: gerenciamento de estoque](https://www.omie.com.br/funcionalidades/gerenciamento-de-estoque/index.md)
- Omie has "Agentes de IA" ("mais de 20 especialistas em finanças, vendas, serviços, compras, estoque e CRM") and "MCP Omie" ("Consulte DRE, fluxo de caixa e estoque no seu modelo de IA preferido"). Source: [Omie novidades](https://www.omie.com.br/novidades/)
- Omie's blog says its purchase suggestions are moving from fixed records ("análise de estoque preditiva em vez de histórica") to demand algorithms. This is vendor marketing, not documentation. Source: [Omie blog: ERP com IA em compras e estoque](https://www.omie.com.br/blog/erp-com-ia-o-que-muda-na-gestao-de-compras-e-estoque/)

**Conta Azul**
- Advertised features: "Alertas e bloqueio de estoque inteligentes" (alerts at the minimum and blocks sales without balance), "Alertas para reposição", "Alerta de atualização de preço de venda na compra", "Relatórios de estoque claros e atualizados" (giro, availability, product performance), "Controle de produtos com variações e kits", "Cadastro de kit de produtos", "Inventário prático com histórico de ajustes" (date, reason, responsible person), "Múltiplos locais de estoque" (comparison row, Conta Azul's checkmark unclear) and "Pedido de compra". Curva ABC, sugestão de compras and lotes are not mentioned. Source: [Conta Azul: giro de estoque](https://contaazul.com/funcionalidades/giro-estoque)
- Conta Azul also claims "Você acompanha saldos em tempo real, define alertas de mínimo". Source: [Conta Azul: controle de estoque](https://contaazul.com/funcionalidades/controle-estoque/)

**GestãoClick, Varejonline, Hiper, Marketup, eGestor**
- GestãoClick targets "MEI, Micro, Pequenas e Médias empresas". Its official pricing URL returned 404, so no feature list per plan was found. Source: [Capterra: GestãoClick](https://www.capterra.com/p/207022/GestaoClick/)
- Varejonline was acquired by TOTVS in November 2024 and focuses on multichannel retail and franchise networks. No feature documentation was found. Source: [CB Insights: MarketUP vs VarejOnline](https://www.cbinsights.com/compare/marketup-vs-varejonline)
- Hiper is described as "Sistema online de gestão... controle seu estoque e crie relatórios". No curva ABC or purchase-suggestion documentation was found. Source: [B2B Stack: Hiper](https://www.b2bstack.com.br/product/hiper)
- MarketUP's ERP module (stock control, purchase orders to suppliers, inventory) is free, and the PDV is paid. Source: [B2B Stack: MarketUP](https://www.b2bstack.com.br/product/marketup)
- eGestor is aimed at micro and small companies. No inventory feature detail was found. Source: [B2B Stack: eGestor vs UpGestão](https://www.b2bstack.com.br/compare/egestor-vs-upgestao)

**Linx Microvix**
- Linx launched an AI agent integrated with Microvix (TI Inside, 2025-08-07) for "gestão de estoque, vendas, compras e finanças". It can "alertar sobre possíveis faltas de materiais e sugerir ajustes" and forecast demand from historical and behavioural data. Linx calls it "acessível e útil para qualquer varejista, independentemente do porte", including small shops, franchisees and neighbourhood stores. The article gives no price, channel or automatic reorder flow. Source: [TI Inside](https://tiinside.com.br/07/08/2025/novo-agente-de-ia-da-linx-transforma-dados-do-varejo-em-decisoes-praticas/)
- The Microvix web-service API exposes sales, products, stock and invoices for each store. Source: [Linx Web Service docs](https://share.linx.com.br/download/attachments/168641333/Documenta%C3%A7%C3%A3o%20Web%20Service%20Padr%C3%A3o.pdf?api=v2)

**Nuvemshop**
- The native feature page claims "alertas automáticos" against stockouts, stock per variation and SKU, CSV import and bulk edits, stock shared between the online store, social channels and the physical PDV ("instant"), real-time updates per sale, "Avise-me quando chegar" for shoppers, and ERP apps. Estoque mínimo, inventory counts, kits and reservations are not mentioned. Source: [Nuvemshop: gestão de estoque](https://www.nuvemshop.com.br/funcionalidades/gestao-de-estoque)
- Multiple distribution centres (multi-CD) are capped by plan as "endereços de saída": Começo and Essencial 1, Impulso 2, Escala 3, Next 8. A Nuvemshop case blog instead says Next has unlimited CDs, so the sources conflict. Products must be assigned to CDs one by one ("Não é possível atribuir os produtos aos centros de distribuição de forma massiva"). Stock can be transferred between CDs. Sources: [Nuvemshop ajuda: múltiplos CDs](https://atendimento.nuvemshop.com.br/pt_BR/centro-de-distribuicao/como-cadastrar-multiplos-centros-de-distribuicao-na-minha-loja); [Nuvemshop ajuda: transferir estoque](https://atendimento.nuvemshop.com.br/pt_BR/gestao-inventario/como-transferir-o-estoque-dos-produtos-entre-os-centros-de-distribuicao-cadastrados); [Nuvemshop blog: Printme](https://www.nuvemshop.com.br/blog/lojas-nuvemshop/printme/)
- If an ERP is incompatible with multi-CD, a CD change made in Nuvemshop "é revertida na próxima sincronização". Source: [Nuvemshop FAQ multi-CD](https://atendimento.nuvemshop.com.br/pt_BR/perguntas-frequentes-sobre-multiplos-centros-de-distribuicao)
- Stock apps in the Nuvemshop store are mostly shopper back-in-stock notices: Alert Stock (USD 5/month), Cheguei (Empreender, e-mail or WhatsApp), the official Avise-me quando chegar, Restock, and Avisos de Estoque (Rakun, free plan). Sources: [Alert Stock](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/alertstock); [Cheguei](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/cheguei-avise-me); [Restock](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/restock-avisos-de-reposicion); [Avisos de Stock](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/avisos-de-stock)

**Tray (LWSA)**
- "Estoque integrado": a sale at the counter, online store or marketplace updates every channel. "Tray PDV" has "Sincronização de estoque". "Multi Estoque / CDs": none on Lançamento, 2 on Crescimento, 3 on Avançado, unlimited on Ultra. The page does not mention alerts or reservations. Source: [Tray: lojista físico](https://tray.com.br/lps/lojista-fisico)

**Loja Integrada**
- No native low-stock alert for the shopkeeper was found. Loja Integrada's own content points to automation via Pluga with Google Sheets. Source: [Loja Integrada hub: gerenciamento de estoque](https://lojaintegrada.com.br/hub/gerenciamento-de-estoque/)
- For comparison, Locaweb's store notifies by e-mail "quando seu estoque está com nível abaixo do determinado". Source: [Locaweb ajuda](https://www.locaweb.com.br/ajuda/?p=14243)

**Mercado Livre (Full)**
- Sellers choose products in "Gestão de estoque Full" and create shipments to the distribution centre. No official "estoque sugerido" or "sugestão de envio" tool was found. Source: [Mercado Livre: Envios Full](https://www.mercadolivre.com.br/l/envios-full)
- Third-party sources say ML recommends steady sellers, charges storage that grows with time in the CD, and that items with no sales for 90 days get an extra 30-day window to sell or withdraw. These are not official ML statements. Source: [Base.com blog: quais produtos enviar ao Full](https://base.com/pt-BR/blog/mercado-livre-full-quais-produtos-enviar/)
- Consultants recommend sending 30 to 45 days of coverage for fast sellers and subtracting transit days from days of stock. Sources: [GoSmarter](https://gosmarter.com.br/?p=14382); [JaguarSheet: planilha de estoque ML](https://jaguarsheet.com/pt/blog/template-stock-mercado-livre)

**UpSeller (marketplace ERP aimed at Brazilian sellers)**
- "Sugestão de Compras": "Qtd. Sugerida = Qtd. Máx. + Pedidos em Falta − (Em Trânsito + Disponível)". It uses sales history, current stock, stock in transit, replenishment rules and supplier purchasing norms. It runs once a day from midnight, can be recalculated by hand, and fires only when the reorder point is reached and replenishment rules are on. Items can be moved to "Descartar Sugestões". The purchase price uses average cost first. Source: [UpSeller ajuda: Sugestão de Compras](https://upseller.com/pt/help-doc-article-3028)
- UpSeller also has a low-stock settings guide. Source: [UpSeller: estoque baixo](https://www.upseller.com/pt/help-doc-article-1529)

### Inferences
- None of the vendors found presents days of coverage, depletion date, days without sale, stagnant capital or aging buckets as headline features. Jett's current metrics go beyond what the e-commerce platforms (Nuvemshop, Tray, Loja Integrada) offer natively and match or exceed the entry plans of Bling, Olist and Conta Azul.
- The clearest gap Jett could fill is "quanto comprar" (a suggested quantity per product). Competitors either stop at a minimum-stock list or put purchase planning behind plans that cost R$ 120 to R$ 390 or more per month.
- Nuvemshop's ecosystem focuses on telling the shopper "chegou". A shopkeeper-facing alert, such as "vai acabar em X dias", is mostly missing in that app store.

### Gaps
- Per-plan checkmarks for Bling and Olist inventory rows (JavaScript tables were not readable).
- How Tiny's "necessidade de compras" calculates quantities (no help-center page found).
- Official feature lists for GestãoClick, Varejonline, Hiper, eGestor and Linx Big.
- Native reserva de estoque was not confirmed at any vendor.

## 2. How are alerts delivered, how often, and are thresholds per product?

### Takeaway
Thresholds are set per product (estoque mínimo in the product record) wherever it is documented. Delivery is mostly an in-app panel or report plus a once-a-day e-mail. Omie is the only vendor found that added WhatsApp minimum-stock alerts (March 2026). No vendor documented push alerts or forecast-based alerts like "acaba em X dias".

### Cited Findings
- Omie: e-mail sent "diariamente às 17h, sempre que o sistema identificar produtos cujo estoque atual está igual ou abaixo da quantidade mínima". It goes only to users who enabled the notification "Estoque Mínimo: Produtos que podem precisar de reposição". The minimum is per product, with no per-stock-location minimum mentioned. Sources: [Omie ajuda: estoque mínimo](https://ajuda.omie.com.br/pt-BR/articles/6843463-relatorios-compras-estoque-e-producao-estoque-minimo); [Omie ajuda: habilitar notificação](https://ajuda.omie.com.br/pt-BR/articles/11163476-habilitando-a-notificacao-de-estoque-minimo)
- Omie: "Consulte a disponibilidade de mercadorias e receba alertas de estoque mínimo via WhatsApp", "Lançado em 03/2026". No plan restriction stated. Source: [Omie novidades](https://www.omie.com.br/novidades/)
- Bling: alert "no painel do sistema" when the per-product minimum is reached (blog description). Source: [Bling blog](https://blog.bling.com.br/funcionalidades-bling-que-voce-precisa-conhecer/)
- Conta Azul: alerts at the minimum plus an option to block sales without balance. Channel not stated. Source: [Conta Azul](https://contaazul.com/funcionalidades/giro-estoque)
- Locaweb store: e-mail when stock falls below the set level. Source: [Locaweb ajuda](https://www.locaweb.com.br/ajuda/?p=14243)
- UpSeller: suggestions regenerate daily at midnight and are not real-time ("Recalcular" button). Source: [UpSeller](https://upseller.com/pt/help-doc-article-3028)
- Linx Microvix AI agent: alerts about likely shortages. The channel is not stated. Source: [TI Inside](https://tiinside.com.br/07/08/2025/novo-agente-de-ia-da-linx-transforma-dados-do-varejo-em-decisoes-praticas/)

### Inferences
- WhatsApp alerts are new in this market (Omie, March 2026), and Jett could match them early. A daily digest ("hoje: 3 produtos acabam esta semana") would fit both the market norm (daily e-mail) and the shopkeeper's habits.
- Every alert found compares stock with a fixed minimum. Alerts based on sales velocity, such as depletion date or days of coverage, would set Jett apart.

### Gaps
- Bling, Olist and Nuvemshop alert channels and frequency were not confirmed in their help centers. "Alertas automáticos" on Nuvemshop's page is not explained further.
- No source reported user complaints about "too many alerts".

## 3. Which plan or price unlocks each feature?

### Takeaway
Entry plans cost about R$ 39 to R$ 66 per month and cover basic stock control and sync. Curva ABC, purchase planning, multiempresa and more CDs or depots sit in plans from about R$ 120 to R$ 390 per month. Conta Azul starts at R$ 349.90. Jett's R$ 44,99 is at the entry level but includes the analytics that others put in higher plans.

### Cited Findings
- Bling: Cobalto R$ 60/month (R$ 720/year), Titânio from R$ 120/month, Diamante R$ 650/month, Elite from R$ 1.250/month. Curva ABC and planejamento de compras start at Titânio. Source: [Bling planos](https://www.bling.com.br/planos-e-precos). A Bling blog post instead names the plans Cobalto, Mercúrio, Titânio and Platina "a partir de R$ 45 mensais no plano anual", so the names and prices may be outdated or conflicting. Source: [Bling blog: ERP gratuito](https://blog.bling.com.br/erp-gratuito/)
- Olist ERP (Black Friday prices seen November 2026): Avance R$ 66/month; Construa R$ 123,90 (list R$ 177); Impulsione R$ 234 (list R$ 390); Domine R$ 474 (list R$ 948); Protagonize on request. Source: [Olist planos](https://olist.com/planos/). "Necessidade de compras" appears from Impulsione on Wix (prices in USD there). Source: [Wix App Market](https://pt.wix.com/app-market/tiny-erp)
- Conta Azul: Controle R$ 349,90 to R$ 499,90 (ME, 2 users); Avançado R$ 439,90 to R$ 579,90 (EPP, 5 users); Performance R$ 799,90 to R$ 929,90 (15 users). Annual vs monthly labels were unclear. Source: [Conta Azul](https://contaazul.com/funcionalidades/giro-estoque)
- Tray: Lançamento R$ 39 or R$ 59, Crescimento R$ 129 or R$ 159, Avançado R$ 359 or R$ 449, Ultra from R$ 999 or R$ 1.399 (annual vs monthly unlabelled). Multi-CD starts at Crescimento (2 CDs). Source: [Tray](https://tray.com.br/lps/lojista-fisico)
- Nuvemshop multi-CD: 1 address on Começo and Essencial, 2 on Impulso, 3 on Escala, 8 on Next. Plan prices were not captured. Source: [Nuvemshop ajuda](https://atendimento.nuvemshop.com.br/pt_BR/centro-de-distribuicao/como-cadastrar-multiplos-centros-de-distribuicao-na-minha-loja)
- GestãoClick starts at R$ 59,90 in one listing and R$ 119 in another (Capterra updated June 2026). Source: [Capterra](https://www.capterra.com/p/207022/GestaoClick/)
- MarketUP: ERP free, PDV paid. A Claro bundle lists R$ 19,90/month. Sources: [B2B Stack](https://www.b2bstack.com.br/product/marketup); [Claro empresas](https://www.claro.com.br/empresas/servicos/gestao-de-negocios)
- Omie prices: not found.

### Inferences
- A shop that wants curva ABC plus purchase planning in Bling or Olist pays about R$ 120 to R$ 390 per month. Jett can position "análise de estoque completa no plano único" as a value argument.

### Gaps
- Omie, Hiper, eGestor, Varejonline, Linx Microvix and Nuvemshop plan prices (2026).
- Confirmation of which Bling and Olist plan includes lotes e validade and multidepósito.

## 4. What do users complain about?

### Takeaway
Complaints are mostly about sync errors (stock not deducted, stock wrong across channels or between companies, slow sync while the physical store keeps selling) and slow support. No complaints were found about too many alerts or alerts not arriving.

### Cited Findings
- Olist (Reclame Aqui): "Sistema não dá baixa no estoque e suporte ao cliente está indisponível". Source: [Reclame Aqui](https://www.reclameaqui.com.br/olist-oficial/sistema-nao-da-baixa-no-estoque-e-suporte-ao-cliente-esta-indisponivel_UDJjHzdOkaX5IjbC/)
- Olist: "Problemas com multiempresas e sincronia de estoque – 3 meses sem solução". Source: [Reclame Aqui](https://www.reclameaqui.com.br/olist-oficial/problemas-com-multiempresas-e-sincronia-de-estoque-3-meses-sem-solucao_PV87_OHfdOw1EEWE/)
- Olist: "Problemas na integração de estoque e vendas com falha no atendimento telefônico". Source: [Reclame Aqui](https://www.reclameaqui.com.br/olist-oficial/problemas-na-integracao-de-estoque-e-vendas-com-falha-no-atendimento-telefonico_OBQL3lFV-WWe7lLc/)
- GestãoClick: "Sincronização entre ERP e site". The snippet says stock stays wrong until sync finishes while the physical store keeps selling. Source: [Reclame Aqui](https://www.reclameaqui.com.br/gestao-click/sincronizacao-entre-erp-e-site_g0idmq9i8X-HAtzO/)
- Conta Azul: "falhas recorrentes na importação de vendas, lentidão e bugs". Source: [Reclame Aqui](https://www.reclameaqui.com.br/contaazul/conta-azul-apresenta-falhas-recorrentes-na-importacao-de-vendas-lentidao-e-bugs-em-diversas-funcionalidades_wbtOR3VyBr8W-aeV/)
- Linx and Millennium: "Falha grave nos sistemas RP / Linx / Millennium causa problemas de estoque e integração com site". Source: [Reclame Aqui](https://www.reclameaqui.com.br/e-millennium/falha-grave-nos-sistemas-rp-linx-millennium-causa-problemas-de-estoque-e-integracao-com-site_Aohhbo8Z6u1HUUsY/)
- Zucchetti: "inconsistência entre relatório e cadastro do produto". Source: [Reclame Aqui](https://www.reclameaqui.com.br/zucchetti-software-e-sistemas/falha-critica-no-controle-de-estoque-inconsistencia-entre-relatorio-e-cadastro-do-produto-impactando-operacoes-e-gerando-cobranca-indevida_HodBMQ1QyiZ54pi3/)
- Fbits: a seller kept selling items that were out of stock after an integration broke ("integração não funciona... há mais de 3 meses"). Source: [Reclame Aqui](https://www.reclameaqui.com.br/fbits-ecommerce/integracao-nao-funciona-e-nao-tenho-a-solucao-ha-mais-de-3-meses_N6FCZWFomhtyf2FH/)
- Bling's Reclame Aqui profile: listed for 12 years and ranked best company in the SaaS platforms category. Source: [Reclame Aqui: Bling](https://www.reclameaqui.com.br/empresa/bling/)
- Bling Shopify app: 2.4/5 from 5 reviews. 2023-09-05: "O App está desatualizado e está provocando problemas na integração dos estoques". 2025-11-28: "não atualiza preços e dá erro muitas vezes". Source: [Shopify: Bling reviews](https://apps.shopify.com/app76902/reviews)
- Olist ERP Shopify app: 1.9/5 from 10 reviews. Source: [Shopify: Olist ERP](https://apps.shopify.com/tiny-erp)
- Nuvemshop "avise-me" apps have mixed reviews, with some saying the app "fica errado" in the store. Source: [Nuvemshop app store](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/avise-me-quando-chegar-br)
- Nuvemshop multi-CD friction: products can't be assigned to CDs in bulk, and an incompatible ERP reverts changes at the next sync. Sources: [Nuvemshop ajuda](https://atendimento.nuvemshop.com.br/pt_BR/centro-de-distribuicao/como-cadastrar-multiplos-centros-de-distribuicao-na-minha-loja); [FAQ](https://atendimento.nuvemshop.com.br/pt_BR/perguntas-frequentes-sobre-multiplos-centros-de-distribuicao)
- Bling's own blog names the most common causes of stock divergence: counting errors in inventories and wrong data entry. Source: [Bling blog: acuracidade](https://blog.bling.com.br/?p=21631)

### Inferences
- Trust in the stock number is the main pain. A smart alert built on a wrong balance would make things worse. Jett should show sync freshness ("atualizado há 5 min"), flag divergences such as negative stock or a sale with zero balance, and support quick counts.
- Shopify ERP connectors from Brazilian vendors have poor ratings, so a reliable Shopify sync is a real opening for Jett.

### Gaps
- The full text and company replies of the Reclame Aqui complaints (403 on fetch). Complaint dates were not captured.
- Google Play and App Store reviews for Bling, Olist and Omie were not collected.
- No evidence was found either way on "too many alerts" or alert fatigue.

## 5. Brazilian specialist purchasing and replenishment tools

### Takeaway
Specialist forecasting and replenishment tools in Brazil mostly serve supermarkets and fresh food (Aravita, Fresco Labs, Retano SCM) or large retailers. The closest SMB-facing offers are marketplace ERPs (UpSeller) and AI add-ons inside ERPs (Linx Microvix agent, Omie agents). I found no Brazilian tool sold specifically as "reposição automática" for MEI or micro-sized general retailers.

### Cited Findings
- Aravita (founded 2022) helps retail "comprar certo e não menos", with demand planning and less food waste. Source: [NeoFeed](https://neofeed.com.br/fome-de-urgencia/o-algoritmo-antidesperdicio-que-nao-deixa-os-alimentos-estragarem/)
- Fresco Labs uses AI to optimise fresh-produce buying for retail. Source: [NeoFeed](https://neofeed.com.br/fome-de-urgencia/o-algoritmo-antidesperdicio-que-nao-deixa-os-alimentos-estragarem/)
- Retano SCM (sponsored content, 2024-11-20) offers AI demand forecasting and automatic orders for stores and CDs. In a SPAR case (19,000 SKUs), stock days fell from 25.6 to 20.7 and availability rose from 78% to 94.3%, with 5% of items corrected by hand. These are vendor-reported numbers. Source: [SuperVarejo publieditorial](https://supervarejo.com.br/publieditorial/gerenciamento-de-estoque-previsao-de-demanda-e-pedidos-automatico-retano-scm-alimentado-por-ia)
- E-Lean (São Carlos, FAPESP-backed) sizes stock and replenishment lots automatically from demand behaviour and supplier delays. Source: [Agência FAPESP](https://agencia.fapesp.br/sistema-de-gestion-inteligente-dimensiona-y-controla-inventarios-en-tiempo-real/54290)
- Nubimetrics offers market intelligence for Mercado Livre sellers, including Full guidance. Source: [Nubimetrics academia](https://academia.nubimetrics.com/pt/mercado-full)
- Market context (secondary, unverified): Abras reports about 8% average stockout in food retail, and Nielsen attributes about 30% of stockouts to poor stock management. Source: [Mercado & Consumo](https://mercadoeconsumo.com.br/05/09/2023/artigos/ruptura-no-pdv-como-a-ia-pode-ajudar-a-combater-esse-vilao-do-varejo/) (2023)
- Sebrae defines "ponto de pedido" as the moment to reorder so stock is replenished without unplanned surplus. Source: [Sebrae RJ: gestão de estoques no varejo](https://sebrae.com.br/Sebrae/Portal%20Sebrae/UFs/RJ/Click%20Empreendedor/GEST%C3%83O%20DE%20ESTOQUES%20NO%20VAREJO.pdf); also [Sebrae e-book estoque e compras](https://sebrae.com.br/Sebrae/Portal%20Sebrae/Arquivos/ebook_sebrae_aprenda-como-fazer-gestao-de-estoque-e-compras.pdf)
- Common ERP replenishment logic: when stock reaches the minimum, propose a purchase up to the maximum. It can be set by quantity or by days of coverage, but not both. Pending purchase orders are deducted so the system doesn't suggest buying again. Source: [Senior ERP: Análise de Reposição](https://documentacao.senior.com.br/gestaoempresarialerp/5.10.4/manual-processos/suprimentos/gestao-de-estoques/analise-de-reposicao.htm)

### Inferences
- There is room for a simple suggested purchase quantity per product for small general retailers (fashion, gifts, cosmetics): sales velocity × (supplier lead time + target coverage days) − stock − items already on order. It would reuse metrics Jett already computes.
- Nobody in the SMB segment publishes measured results. Jett could show simple before/after numbers to the shopkeeper, such as capital freed from stagnant stock or stockouts avoided.

### Gaps
- No SMB-focused Brazilian replenishment SaaS with public pricing was found. Names to check in a future pass: Neogrid (large retail), Mercos (B2B ordering), EazyStock (Swedish, listed on B2B Stack).
- No independent studies of outcomes for small Brazilian shops.
