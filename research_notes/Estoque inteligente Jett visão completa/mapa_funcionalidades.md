# Smart inventory ("estoque inteligente") for small shops: full capability map for Jett

Research date: 2026-11-28. About 25 tool calls, plus reuse of four sibling notes in `research_notes/Estoque inteligente para lojas Jett/` (concorrentes_brasil.md, ferramentas_internacionais.md, metodos_evidencias.md, acoes_alertas_brasil.md). Facts taken from those notes keep their original source links. Several vendor pages (Global Payments, FitSmallBusiness, Reclame Aqui) returned HTTP 403, so some facts come from search-result summaries and are marked as such.

Evidence tags: **[IND]** independent (academic, trade body, official statistics); **[VEN]** vendor claim or vendor-run study; **[PRAC]** practitioner or consultant guide or rule of thumb; **[SNIPPET]** seen only in a search summary, page not opened.

Scope rule from the brief: anything that contacts, drafts messages to, annotates for or negotiates with suppliers is out of scope. Where a competitor feature does that (sending POs to suppliers, agentic PO drafting), it is noted only as context and flagged **OUT OF SCOPE**.

Jett's current base (from the brief): products with variants, lots with cost and date, sales, 30-day velocity, days of coverage, days without sale, stagnant capital, ABC by revenue, daily summary email, approval queue, AI agents, sync with Nuvemshop/Shopify/Tray/Loja Integrada/WooCommerce/VTEX.

---

## 1. What capability families can a small-shop smart inventory have, and what does each need and deliver?

### Takeaway
There are about 8 families and roughly 35 capabilities. The ones that pay off for small shops with the least discipline are the ones that run on data the shop already produces: sales and stock movements (coverage and run-out, stuck capital, sell-through, broken size runs, expiry by lot, one shared stock across channels, back-in-stock lists, plain-language Q&A). The ones that most often fail are the ones that need a routine (cycle counts, loss records with reasons, shelf locations) or data the shop doesn't record (lead times, lost demand, a seasonal plan). Those can still work if the app turns them into 5-minute prompts.

### Cited Findings

#### Family A: Knowing what you have (accuracy)
- **Why it matters (base evidence):** in 370,000 inventory records from 37 stores of one retailer, **65% were inaccurate**. Audit practices reduced inaccuracy; store complexity increased it. The data comes from one large chain, not small shops [IND] — [DeHoratius & Raman 2008, Management Science (ResearchGate)](https://www.researchgate.net/publication/220535173_Inventory_Record_Inaccuracy_An_Empirical_Analysis)
- **Count prioritization (what to count):** using audits at dm-drogerie markt, "high-activity" rules (count items with high sales, high stock or past errors) found **more than twice as many record errors as random counts**. A "low-activity" rule (count items whose recorded stock is low) found **more than eight times as many unknown stockouts as random** [IND] — [DeHoratius et al., M&SOM 2023 (IDEAS/RePEc)](https://ideas.repec.org/a/inm/ormsom/v25y2023i1p288-306.html)
- **Cycle-count cadence:** the common practitioner reference is A items weekly or monthly, B quarterly, C yearly. Combine it with expiry risk and past divergence, and count in quiet hours [PRAC] — [Tractian glossary](https://tractian.com/glossario/cycle-count); [Cleverence](https://www.cleverence.com/articles/blogs-de-negocios/how-to-cycle-count-in-retail-methods-templates-tools-4829/); [Omie blog: inventário rotativo](https://www.omie.com.br/blog/inventario-rotativo/)
- **Counting by phone, who offers it:**
  - **Bling**: "Conferência de estoque" in the Bling mobile app uses the phone camera as a scanner (Estoque > Conferência de estoque). It needs SKU or barcode registered, works best at up to 500 products per session, and generates a stock balance (ajuste) [VEN, help center] — [Bling ajuda](https://ajuda.bling.com.br/hc/pt-br/articles/360050781314-Confer%C3%AAncia-de-estoque-por-leitura-de-c%C3%B3digo)
  - Brazilian standalone count apps include Contare (NVi), Inventário à Mão (blind count), beep.ninja, Validlite (offline), Estoque Certo (Linx, offline) [VEN, SNIPPET] — [Contare](https://nvi.com.br/prod/aplicativo-para-inventario-contagem-de-produtos/); [beep.ninja](https://beep.ninja/); [Validlite](https://validcode-lite.com/); [Estoque Certo](https://apps.apple.com/us/app/-/id1544760719)
  - **Shopify**: Stock counts (Inventory > Stock counts). Choose a location and products, count with a scanner or manually, and a manager approves before stock changes. Each difference is logged in adjustment history. Counting inside the POS app requires **POS Pro** at that location [VEN, help center] — [Shopify Help: stock counts](https://help.shopify.com/manual/products/inventory/inventory-counts)
  - **Square**: inventory counting is a Retail **Plus** feature ($49/location/month in the US) [VEN] — [Square Retail pricing](https://squareup.com/us/en/point-of-sale/retail/pricing); [Square AU inventory counting](https://squareup.com/au/en/point-of-sale/retail/features/inventory-counting)
  - **Sortly**: in-app barcode/QR scanning and low-stock alerts on Advanced ($49/month, 500 items). A competitor (inFlow) says Advanced excludes stock counts and POs [VEN/competitor] — [Capterra: Sortly pricing](https://www.capterra.com/p/169199/Sortly-Pro/pricing/); [inFlow vs Sortly](https://www.inflowinventory.com/inflow-vs-sortly)
  - **inFlow**: cycle counts and ongoing audits "on every plan" (vendor). Capterra lists Entrepreneur at $186/month with 1 location and no sublocations [VEN] — [inFlow vs Sortly](https://www.inflowinventory.com/inflow-vs-sortly); [Capterra: inFlow pricing](https://www.capterra.com/p/78431/inFlow-Inventory/pricing/)
  - **GestãoClick**: "Balanço de estoque" and an inventory report (opening stock, entries, exits and closing balance per period) [VEN] — [GestãoClick balanço](https://gestaoclick.com.br/balanco-de-estoque/); [GestãoClick estoque](https://gestaoclick.com.br/controle-de-estoque/)
- **Adjustments with reason, damage and shrinkage:**
  - Shopify's native reasons include "Count" (after a physical count) and "Damaged" (moves units to Unavailable), plus automatic entries such as "Data correction" and "Reservation created". Third-party Stockie maps custom reasons (e.g. "Shrinkage or loss") to Shopify's fixed list. ShopifyQL (2026 API versions) can group adjustments by change reason to see whether shrinkage, restocks or corrections are driving changes [VEN] — [Shopify Help: adjustment history](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/adjustment-history); [ShopifyQL inventory_adjustment_history 2026-07](https://shopify.dev/docs/api/shopifyql/2026-07/schemas/inventory/inventory_adjustment_history); [Stockie docs](https://stockie.helpscoutdocs.com/article/184-making-inventory-adjustments)
  - Shopify inventory states: On hand = Committed + Unavailable + Available. **Unavailable** covers damage, quality control and **safety stock** (set aside manually). **Committed** covers unfulfilled orders and draft-order reservations. **Incoming** covers transfers and POs [VEN, help center] — [Shopify Help: inventory states](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/inventory-states)
  - Lightspeed (O-Series/K-Series, hospitality) has wastage tracking with a "Lost Sales" revenue column. Here that means revenue lost to waste, not unmet demand [VEN] — [Lightspeed O-Series: tracking wastage](https://o-series-support.lightspeedhq.com/hc/en-us/articles/201521214-Tracking-Wastage)
  - **Brazil, size of losses:** ABRAPPE says losses averaged **1.51% of revenue in 2024 (R$ 36.5 bi)**, with **operational breakage the largest cause at 33.28%**. The 2025-data edition reports **1.65% (R$ 42.1 bi)**. The sample is dominated by large chains [IND-ish trade body] — sources in sibling note acoes_alertas_brasil.md (ABRAPPE/KPMG via press)
  - **Brazil, fiscal side:** a loss, theft or deterioration write-off uses an NF-e with **CFOP 5.927**. Simples Nacional ME/EPP that pay ICMS must keep a **Livro Registro de Inventário** at year end (Resolução CGSN 140/2018 art. 63) [IND, legislation] — see sibling note acoes_alertas_brasil.md
- **Returns back to stock:** no specific source was found in this session on how small-shop tools handle exchanges and returns to stock (troca), or on Brazilian fashion exchange rates. See Gaps.

#### Family B: Seeing what's happening (analytics)
- **Run-out forecast, coverage, reorder point:** standard logic is `ROP = average daily demand × lead time + safety stock`. A simpler "days of cover" buffer is more robust for low-volume shops [PRAC/IND]. Lightspeed and Inventory Planner give a "replenish date" (last day to order) per variant [VEN] — sibling notes metodos_evidencias.md and ferramentas_internacionais.md ([Eightx on Inventory Planner](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review))
- **Slow, stuck and overstock:** Neogrid says Brazilian supermarkets hold **~6% of inventory (R$ 6 bi) in low-turnover items**, with average cover of **36 days vs a 23-day benchmark** [VEN data, supermarkets only] — [O Povo / Neogrid, Jan 2026](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html)
- **Global cost of out-of-stocks plus overstock (inventory distortion):** IHL estimates **$1.73 trillion a year, 6.5% of global retail sales (2025)**, about two-thirds from out-of-stocks and one-third from overstock. Sources disagree on the dollar split ($690.9 bn vs $1.157 tn for out-of-stocks, $572 bn overstock). The study is partly sponsored by vendors (Board, Zebra) [industry analyst, VEN-sponsored] — [IHL analyst corner, Sep 2025](https://www.ihlservices.com/news/analyst-corner/2025/09/retail-inventory-crisis-persists-despite-172-billion-in-improvements); [Board infographic](https://www.board.com/wp-content/uploads/2025/10/Board-Infographic_IHL-Distortion-Study.pdf); [Chain Store Age](https://chainstoreage.com/ihl-group-inventory-issues-cause-17t-annual-losses)
- **Sell-through by collection/season (fashion):** formula = net sales (gross minus exchanges) ÷ total available × 100. A Brazilian small-shop guide gives reference bands: >80% strong (consider restocking; very high can mean late restock and lost sales), 50–80% good, 20–50% weak (review display, promotion, transfer), <20–30% possible dead stock. It says these are references, not rules, and recommends analysing by SKU, size, colour and store [PRAC, vendor blog, 2026] — [IBLoja blog](https://ibloja.com.br/blog/sell-through-loja-roupas-produtos-parados.html)
- Linx (fashion ERP) produces sell-through and ABC curve **by collection** to guide when and how much to mark down, and suggests purchases and transfers from each size/colour's actual sales curve [VEN, reseller page] — [Linx Vila Velha: ERP para moda](https://linxvilavelha.com.br/erp-para-moda/)
- **Size/colour grid ("grade"):**
  - Linx Microvix: "Produtos de Grade Vendidos" report (reference, grade, quantities, totals per grade), "Giro Médio" grouped by grade (reference + colour), and a purchase order with grade view. Linx warns that bad grade registration (inconsistent "descrição básica") distorts these reports. No report literally named "grade quebrada" was found [VEN, help center] — [Linx Share: Produtos de Grade Vendidos](https://share.linx.com.br/display/SHOPLINXMICRPUB/Produtos+de+Grade+Vendidos); [Linx Share: Giro Médio](https://share.linx.com.br/pages/viewpage.action?pageId=168822241); [Linx Share: cadastro incorreto de grades](https://share.linx.com.br/pages/viewpage.action?pageId=201063875)
  - Seta Digital (footwear) is described by a Linx reseller as having grade control by size number and **reallocation based on each size's turnover curve** [VEN, competitor's reseller] — [Linx Vila Velha: Microvix ou Seta](https://linxvilavelha.com.br/microvix-ou-seta-digital-qual-escolher/)
  - GestãoClick: each size/colour combination has its own balance, with min/max **per variation and per store** [VEN] — [GestãoClick loja de roupas](https://gestaoclick.com.br/sistema-para-lojas-roupas/controle-de-estoque-para-loja-de-roupas/)
- **ABC (and XYZ):** curva ABC is standard at Bling (dashboard "Curva ABC e planejamento de compras" on Titânio, Diamante and Elite, not Cobalto), Omie, GestãoClick and Olist [VEN] — [Bling planos](https://www.bling.com.br/planos-e-precos); [Omie](https://www.omie.com.br/funcionalidades/gerenciamento-de-estoque/index.md); [GestãoClick funcionalidades](https://gestaoclick.com.br/funcionalidades/). No small-shop tool advertising **XYZ** (demand variability) was found.
- **Margin by product:** Lightspeed estimates profit from median GMROI × inventory value [VEN]. GMROI and margin-by-SKU reports are standard in larger tools. No independent small-shop evidence was found — sibling note ferramentas_internacionais.md (Lightspeed press release on Insights)
- **Expiry by lot (cosmetics, food, pet):** the FEFO alert rule is `projected sales until expiry = velocity × days to expiry`. Alert when lot quantity is above that, escalating at 30/15/7 days [PRAC] — sibling note metodos_evidencias.md. Lots and expiry are offered by Bling, Olist ("Gerenciamento de lotes e validades") and GestãoClick [VEN] — [Bling planos](https://www.bling.com.br/planos-e-precos); [GestãoClick](https://gestaoclick.com.br/controle-de-estoque/). Selling expired goods breaks **CDC art. 18 §6º I** and draws Procon fines (e.g. Atacadão R$ 1.09 mi, 2022) [IND] — sibling note acoes_alertas_brasil.md
- **Seasonality and retail calendar:** Lightspeed Seasonality Forecasting (Apr 2025) recommends orders for seasonal items from year-over-year trends, holidays and weather [VEN] — sibling note ferramentas_internacionais.md. In Brazil, **Natal** is the main sales date. Black Friday is cited as second by one regional analysis, while CNC calls **Dia das Mães** the second most relevant date (R$ 14.47 bi projected for 2026). Black Friday 2025 e-commerce reached **R$ 4.76 bi on 28 Nov (+11.2%)** (Confi Neotrust) [IND/press] — [Diário do Comércio MG](https://diariodocomercio.com.br/economia/sazonalidade-impulsiona-vendas-varejo-mineiro/); [Central do Varejo / CNC](https://centraldovarejo.com.br/?p=46793); [Correios calendário comercial 2026](https://www.correios.com.br/aproxime/arquivos/calendario-comercial-2026_2.pdf); [Sebrae 52 datas 2025](https://agenciasebrae.com.br/cultura-empreendedora/marque-na-agenda-52-datas-especiais-para-vender-mais-em-2025)

#### Family C: Multichannel (store + site + marketplaces + WhatsApp/Instagram)
- **One stock across channels:** Nuvemshop advertises stock shared instantly between the online store, social channels and the physical PDV. Tray advertises "Estoque integrado" and Tray PDV sync. Multi-CD is capped by plan (Nuvemshop "endereços de saída" 1/1/2/3/8; Tray none/2/3/unlimited) [VEN] — sibling note concorrentes_brasil.md ([Tray lojista físico](https://tray.com.br/lps/lojista-fisico))
- **Reservations and pending orders:** Shopify counts draft-order reservations as Committed [VEN] — [Shopify inventory states](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/inventory-states). Nuvemshop: no official doc was found stating whether stock is held at order creation or at payment. A Nuvemshop app ("Monitor Pagamentos Pendentes") exists to auto-cancel overdue pending orders and **release stock** after a tolerance window, which implies pending orders do hold stock [VEN, SNIPPET] — [Nuvemshop app store](https://www.nuvemshop.com.br/loja-aplicativos-nuvem/monitor-pagos-pendientes); [Nuvemshop ajuda: status de vendas](https://atendimento.nuvemshop.com.br/pt_BR/minhas-vendas/como-verificar-os-status-das-vendas-da-minha-nuvemshop). Native reserva de estoque was not confirmed at Bling, Olist, Omie or Tray (sibling note concorrentes_brasil.md).
- **Overselling and channel buffers:** practitioner guides recommend holding a buffer (e.g. 5–10 units) on channels where a cancellation costs most, and syncing within 30 s–2 min. Marketplaces track cancellation rates and repeated overselling can get listings suppressed. A vendor puts the cost per oversell at $65–120 [PRAC/VEN, SNIPPET]. No Mercado Livre policy page was retrieved — [StoreFeeder](https://storefeeder.com/blogs/multichannel-inventory-management-challenges-considerations-and-solutions); [Binlogic](https://binlogic.io/blog/how-to-prevent-overselling-across-multiple-channels); [Robnu](https://robnu.com/guides/inventory-sync-overselling)
- Reclame Aqui complaint titles show sync failures are a real pain point: Nuvemshop "Vendem estoque zerado" and Olist "Sistema não dá baixa no estoque" / "Problemas com multiempresas e sincronia de estoque – 3 meses sem solução" [complaints, SNIPPET] — [Reclame Aqui Nuvemshop](https://www.reclameaqui.com.br/nuvem-shop/vendem-estoque-zerado_ejUE0gbvhfUNO8UJ/); [Reclame Aqui Olist](https://www.reclameaqui.com.br/olist-oficial/problemas-com-multiempresas-e-sincronia-de-estoque-3-meses-sem-solucao_PV87_OHfdOw1EEWE/)
- **"Avise-me quando chegar" (back-in-stock waitlist):** this family has the best outcome data. Omnisend reports back-in-stock emails had the **highest conversion of any automated email (7.3%)**. Notify Me! (11.2M requests) reports **11.8% buy within 90 days**, and conversion drops below 10% when restock takes more than ~2 weeks [VEN benchmarks] — sibling note acoes_alertas_brasil.md ([ECDB/Omnisend](https://ecommercedb.com/insights/email-marketing-back-in-stock-and-welcome-emails-have-the-best-conversion-rates/4569)). Nuvemshop has a native "Avise-me" and several apps (Alert Stock, Cheguei with WhatsApp, Restock, Avisos de Estoque), with mixed reviews [VEN] — sibling note concorrentes_brasil.md
- **Unmet demand ("cliente pediu e não tinha"):** iVend Retail has a POS **Lost Sales** log. Staff tick "Record as lost sales" at the register for items the customer wanted but were out of stock, and a report lists them [VEN] — [iVend help](https://help.ivend.com/portal/en/kb/articles/lost-sales-report-is-not-showing-the-expected-data); [iVend extensibility guide](https://ivend.com/wp-content/uploads/2013/01/iVend-Retail-Extensibility-Guide/lost-sale-item_pos_event.html). DawaTech POS also has a Lost Sales report [VEN] — [DawaTech](https://dawatech.freshdesk.com/en/support/solutions/articles/151000225600--pos-enhancement-add-delete-actions-to-lost-sales-report). No Brazilian small-shop tool with a native "demanda não atendida" log was found. Academic work shows unrecorded lost sales bias forecasts low ("censorship bias") [IND] — sibling note metodos_evidencias.md ([Duke Scholars](https://scholars.duke.edu/publication/1175830))

#### Family D: Helping decide (owner-only, no supplier contact)
- **Private buy suggestion:** "suggested qty = forecast demand − on hand − inbound" (Lightspeed Insights). Real purchase suggestions in Brazil are documented at UpSeller, Olist ("Necessidade de compras", from the Impulsione tier per Wix listing) and Bling ("Curva ABC e planejamento de compras", Titânio+) [VEN] — sibling note concorrentes_brasil.md; [Wix App Market: Olist ERP](https://pt.wix.com/app-market/tiny-erp). Olist's "LIS IA" is described by third-party blogs as forecasting demand and suggesting reorder quantities [SNIPPET, third-party] — [Negócio no Automático](https://www.negocionoautomaticobr.com.br/blog/ferramentas/ferramentas-gestao-estoque-ia-pme-bling-tiny-olist-nuvemshop-2026). **OUT OF SCOPE parts:** Lightspeed PO Sync sends replenishment orders to NuORDER suppliers in one click, and announced "agentic AI that drafts POs" (sibling note ferramentas_internacionais.md).
- **Open-to-buy budget:** see section 5.
- **What to promote / markdown:** practitioner consensus is that early and shallow beats late and deep, a first markdown of ~25% is a common rule of thumb, and stepped moves should follow sell-through milestones [PRAC] — sibling note acoes_alertas_brasil.md. Inventory Planner flags overstock and suggests liquidating slow movers [VEN] — [ERP Research](https://www.erpresearch.com/erp-add-ons/demand-planning/inventory-planner-vs-netstock)
- **Bundles/kits:** kits/composição exist in Bling, Olist and others [VEN]. The evidence that bundling clears slow stock is weak. Shopify suggests building bundles around the slowest category. The only numbers found are a single brand case (HiSmile: bundles >80% of orders, cart 4x), and no controlled test was found [VEN] — [Shopify: bundling for retail](https://www.shopify.com/blog/bundling-for-retail); [Sumtracker](https://sumtracker.com/blog/solved-how-do-bundles-help-in-increasing-sales/)
- **What to show in the shop window/site:** no tool with a documented "vitrine suggestion" feature was found. See Gaps.

#### Family E: Plain-language Q&A, AI assistant, weekly insights
- **Square AI** (open beta May 2025, later called Managerbot/Squaremates): answers business questions in natural language in the Dashboard, helps spot slow-moving inventory, and "forecast[s] your inventory and help[s] you restock". A six-location retailer (Comfortably Chic) says it replaced slow CSV/Excel exports and estimated it saved **20–30 hours**. A community user asked for it to become proactive about low stock, which suggests it was mostly reactive at the time [VEN, single testimonial] — [Square AI open beta press](https://squareup.com/us/en/press/square-ai-open-beta); [Square: Comfortably Chic](https://squareup.com/us/en/the-bottom-line/videos/square-ai-bolder-business-decisions/comfortably-chic-square-ai); [Square Community](https://community.squareup.com/t5/AI-Tools/Ask-the-Squaremates-team-How-can-Square-s-AI-help-your-business/m-p/852249); [TechnologyAdvice 2026 guide](https://technologyadvice.com/retail/square-ai-guide/)
- **Lightspeed AI** (Sept 2026): chat answers stock questions such as stockout risks. **Shopify Sidekick** builds Flow inventory alerts from plain English [VEN] — sibling note ferramentas_internacionais.md ([Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/))
- **Brazil:** Omie has "Agentes de IA", "MCP Omie" (ask about stock from your own AI model) and WhatsApp minimum-stock alerts (03/2026). Linx launched an AI agent on Microvix (Aug 2025) that alerts on likely shortages. Bling is described by a third-party comparison (June 2026) as having a chat assistant with stockout forecasting and AI credits per plan [VEN; Bling claim is SNIPPET, third-party] — sibling note concorrentes_brasil.md ([Omie novidades](https://www.omie.com.br/novidades/); [TI Inside on Linx](https://tiinside.com.br/07/08/2025/novo-agente-de-ia-da-linx-transforma-dados-do-varejo-em-decisoes-praticas/)); [GEST AI comparison](https://gestai.shop/blog/comparativo-erp-com-ia-bling-omie-conta-azul-tiny); [Kondado: MCP para ERPs](https://kondado.com.br/blog/a/mcp-para-erps-brasileiros-bling-omie-tiny-conta-azul)
- Recommended safe pattern for AI over ERP data: read access open, writes approved by a person [PRAC] — [Juan Carlo blog](https://www.juancarlo.com.br/pt/blog/integrar-ia-bling-omie-tiny-api)

#### Family F: Physical organization (locations, transfers)
- GestãoClick: stock per store with its own min/max, transfers that keep original cost and go out with an **NF-e de transferência**, and the number of stores depends on plan. Its own jewellery article admits location is free text per store/variation, "sem saldo por local" (no bin-level balance) [VEN] — [GestãoClick varejo](https://gestaoclick.com.br/sistema-para-loja-atacado-e-varejo/); [GestãoClick joalheria](https://gestaoclick.com.br/blog/estoque-pdv-nota-fiscal-joalheria/)
- Sortly handles locations with folders, subfolders and tags rather than formal multi-location. inFlow's cheapest plan has 1 location and no sublocations [VEN/aggregator] — [Capterra: Sortly](https://www.capterra.com/p/169199/Sortly-Pro/pricing/); [Capterra: inFlow](https://www.capterra.com/p/78431/inFlow-Inventory/pricing/)
- A GreyOrange survey cited by Shopify says **77% admit they've lost sales because they couldn't locate items fast enough**. The sample is not stated in the snippet [VEN, SNIPPET] — [Shopify: inventory management software](https://www.shopify.com/blog/inventory-management-software)
- Transfer suggestions between stores: Cin7 ForesightAI (needs ≥6 months of history), Linx fashion ERP (redistribution by turnover), Seta Digital (by size curve) [VEN] — sibling note ferramentas_internacionais.md; [Linx Vila Velha](https://linxvilavelha.com.br/erp-para-moda/)

#### Families to add (missing from the brief)
- **Fiscal/accountant outputs:** year-end inventory (Livro Registro de Inventário) and loss NF-e CFOP 5.927 prompts (legal obligation, see Family A).
- **Receiving/check-in of goods:** Bling "Check-in de recebimentos". Lightspeed AI Doc Import turns a photo of a packing slip or invoice into a prefilled PO (80% less data entry in one customer case) [VEN] — sibling notes. Reading an invoice the owner already received does not contact the supplier, so this is in scope.
- **Cost and landed cost per lot:** Lightspeed "distributed landed costs" (Sept 2026) [VEN] — [Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)
- **Audit trail / adjustment history by person:** Shopify adjustment history per variant, visible in the mobile app [VEN] — [Shopify Help](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/adjustment-history)
- **New-product forecasting by similar item:** Inventory Planner borrows demand from a similar style, size, colour or material [VEN] — sibling note ferramentas_internacionais.md

### Inferences
- Jett already covers most of Family B (coverage, days without sale, stagnant capital, ABC, lots with dates) and part of E (agents, daily email). The biggest uncovered, high-value pieces are: **(1) grade quebrada** detection for fashion and shoes, **(2) expiry by lot** alerts using the FEFO projection, **(3) sell-through by collection or entry date**, **(4) back-in-stock demand captured from site and WhatsApp/Instagram**, **(5) a "cliente pediu e não tinha" one-tap log**, **(6) quick phone counts with smart prioritization** (DeHoratius rules), and **(7) loss/damage records with reason**.
- Prioritized counts are a cheap differentiator. Instead of asking for a full inventory, Jett can suggest "conte hoje estes 10 itens": high sellers, items with past divergence, and items whose recorded stock is low but which haven't sold (likely hidden stockouts). That turns the 2× and 8× efficiency findings into a 5-minute task.
- Since no Brazilian small-shop tool documents XYZ, a "grade quebrada" report, a lost-demand log, or shop-window suggestions, these are open positioning gaps, not table stakes.

### Gaps
- No source on how returns and exchanges (troca, very common in Brazilian fashion) are put back into stock in small-shop tools, or on exchange rates.
- No tool found with a "what to put in the shop window/site" feature, and no evidence for it.
- No evidence found on XYZ analysis value for small shops.
- Loja Integrada's native stock features beyond sync remain thin (it points to Pluga + Sheets for alerts, per sibling note).
- Mercado Livre / Shopee oversell penalty rules were not retrieved.

---

## 2. Which tools offer which capabilities, and in which plan?

### Takeaway
Brazilian ERPs (Bling, Olist, Omie, GestãoClick) cover the basics (min stock, ABC, lots and expiry, kits, multi-warehouse, counts) but gate "planejamento/necessidade de compras" behind mid or upper plans. Fashion-specialist ERPs (Linx Microvix, Seta) own grade and collection analytics. E-commerce platforms (Nuvemshop, Tray, Loja Integrada) do sync and shopper back-in-stock but little owner-side analysis. Internationally, plain-language AI (Square, Lightspeed, Shopify) and prioritized counts are where the market is heading.

### Cited Findings
| Capability | Who offers it (plan where known) | Source |
|---|---|---|
| Phone-camera count | Bling app "Conferência de estoque" (plan not stated); Shopify Stock counts (POS app needs POS Pro); Square counting (Retail Plus, $49/loc/mo); Sortly scanning (Advanced $49/mo) | [Bling](https://ajuda.bling.com.br/hc/pt-br/articles/360050781314-Confer%C3%AAncia-de-estoque-por-leitura-de-c%C3%B3digo); [Shopify](https://help.shopify.com/manual/products/inventory/inventory-counts); [Square](https://squareup.com/us/en/point-of-sale/retail/pricing); [Capterra Sortly](https://www.capterra.com/p/169199/Sortly-Pro/pricing/) |
| Cycle counts | inFlow (all plans, vendor claim); Omie blog describes inventário rotativo | [inFlow](https://www.inflowinventory.com/inflow-vs-sortly); [Omie](https://www.omie.com.br/blog/inventario-rotativo/) |
| Adjustment reasons / damaged state | Shopify (Count, Damaged, Unavailable states); Stockie app adds Shrinkage | [Shopify](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/adjustment-history); [Stockie](https://stockie.helpscoutdocs.com/article/184-making-inventory-adjustments) |
| Curva ABC | Bling (Titânio/Diamante/Elite dashboard); Omie; GestãoClick; Olist | [Bling](https://www.bling.com.br/planos-e-precos); [GestãoClick](https://gestaoclick.com.br/funcionalidades/) |
| Lots and expiry | Bling, Olist, GestãoClick (per-plan unclear) | [Bling](https://www.bling.com.br/planos-e-precos); [GestãoClick](https://gestaoclick.com.br/controle-de-estoque/) |
| Grade (size/colour) analytics | Linx Microvix (Produtos de Grade Vendidos, Giro por grade, purchase order with grade view); GestãoClick (min/max per variation per store); Seta (size-curve reallocation) | [Linx Share](https://share.linx.com.br/display/SHOPLINXMICRPUB/Produtos+de+Grade+Vendidos); [GestãoClick](https://gestaoclick.com.br/sistema-para-lojas-roupas/controle-de-estoque-para-loja-de-roupas/) |
| Sell-through by collection | Linx fashion ERP | [Linx Vila Velha](https://linxvilavelha.com.br/erp-para-moda/) |
| Purchase suggestion (private) | Olist "Necessidade de compras" (Impulsione+); Bling "planejamento de compras" (Titânio+); Lightspeed Insights; Inventory Planner; Prediko | sibling note concorrentes_brasil.md; [Wix: Olist](https://pt.wix.com/app-market/tiny-erp) |
| Open-to-buy | Inventory Planner (OTB against buying budgets); SAP Varejo Inteligente respects OTB rules | [Eightx](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review); [Alfa ERP: SAP Varejo Inteligente](https://alfaerp.com.br/solucao/sap-varejo-inteligente/) |
| Shared stock across channels | Nuvemshop, Tray, Bling, Olist, Microvix+VTEX | sibling note concorrentes_brasil.md; [Plugar: Microvix VTEX](https://plugar.me/integracao-microvix-com-vtex/) |
| Reserved/committed stock | Shopify (Committed incl. draft orders; Unavailable safety stock) | [Shopify](https://help.shopify.com/en/manual/products/inventory/managing-inventory-quantities/inventory-states) |
| Back-in-stock for shoppers | Nuvemshop native + apps; Shopify apps (Notify Me!, etc.) | sibling note concorrentes_brasil.md |
| Lost-sale log at POS | iVend Retail; DawaTech | [iVend](https://help.ivend.com/portal/en/kb/articles/lost-sales-report-is-not-showing-the-expected-data) |
| Transfers between stores | GestãoClick (with NF-e); Nuvemshop between CDs; Shopify; Cin7 ForesightAI transfer suggestions | [GestãoClick](https://gestaoclick.com.br/sistema-para-loja-atacado-e-varejo/) |
| Plain-language AI over stock | Square AI (no extra cost for most eligible US sellers); Lightspeed AI; Shopify Sidekick; Omie agents + MCP; Linx Microvix agent; Bling assistant (third-party claim) | [Square](https://squareup.com/us/en/press/square-ai-open-beta); [Omie](https://www.omie.com.br/novidades/) |
| Seasonality forecasting | Lightspeed Insights (NA/Europe, Apr 2025) | sibling note ferramentas_internacionais.md |

- Pricing context: Olist Avance R$ 66, Construa R$ 123.90, Impulsione R$ 234 (Nov 2026 promo); Tray Lançamento R$ 39–59. GestãoClick is reported at R$ 119/month annual (third-party, may be outdated) [VEN/aggregator] — sibling note concorrentes_brasil.md; [Nação Digital](https://nacao.digital/blog/sistema-de-controle-de-estoque/)
- Varejonline (TOTVS since Nov 2024): no feature documentation found in this session either [gap] — sibling note concorrentes_brasil.md

### Inferences
- At R$ 44.99, Jett would be priced below every Brazilian ERP tier that includes purchase planning (Bling Titânio, Olist Impulsione at R$ 234). Shipping a private buy suggestion and simple OTB in the base plan would be a real price-to-feature gap.
- Grade and collection analytics are locked inside fashion-specialist ERPs (Linx, Seta) aimed at chains. A light version for a single fashion shop is likely underserved.

### Gaps
- Exact plan for Bling's phone count, and whether Bling/Olist lots and expiry are in entry plans, were not confirmed.
- No documentation for Varejonline features or Zoho/Odoo count workflows was retrieved in this session.
- Square AI availability outside the US and on which retail plan was not confirmed.

---

## 3. Which capabilities have evidence of value for small shops (vendor vs independent)?

### Takeaway
Independent evidence is strong for the *problem* (record inaccuracy 65%, inventory distortion 6.5% of sales, losses 1.5–1.65% of revenue in Brazil, lost-sales censorship bias) and for *smart count prioritization* (2× to 8× better than random). Evidence of *outcomes* for small shops is almost all vendor-reported (Lightspeed 26% fewer out-of-stock days, Square 20–30 h saved, back-in-stock conversion 7–12%). Bundling and shop-window suggestions have essentially no evidence.

### Cited Findings
- **[IND] Inaccuracy is the norm:** 65% of records wrong in one chain; audits reduce it — [DeHoratius & Raman 2008](https://www.researchgate.net/publication/220535173_Inventory_Record_Inaccuracy_An_Empirical_Analysis)
- **[IND] Prioritized counts:** best high-activity rule found >2× more discrepancies than random; best low-activity rule found >8× more hidden stockouts — [DeHoratius et al. 2023](https://ideas.repec.org/a/inm/ormsom/v25y2023i1p288-306.html)
- **[Industry analyst, vendor-sponsored] Distortion:** $1.73 tn/yr, 6.5% of retail sales, about two-thirds from out-of-stocks — [IHL 2025](https://www.ihlservices.com/news/analyst-corner/2025/09/retail-inventory-crisis-persists-despite-172-billion-in-improvements)
- **[IND trade body] Brazil losses:** 1.51% → 1.65% of revenue; breakage the top cause — sibling note acoes_alertas_brasil.md (ABRAPPE)
- **[VEN data] Brazil low-turnover capital:** ~6% of supermarket inventory; cover 36 days vs 23 benchmark — [O Povo / Neogrid](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html)
- **[VEN] Order recommendations:** Lightspeed says Insights users had 26% fewer days out of stock on top-5% SKUs (Oct–Dec 2024, observational, median 20% vs 27%) — sibling note ferramentas_internacionais.md
- **[VEN] Time saved by AI Q&A:** Square retailer estimated 20–30 h saved by asking questions instead of exporting CSVs (single testimonial) — [Square](https://squareup.com/us/en/the-bottom-line/videos/square-ai-bolder-business-decisions/comfortably-chic-square-ai)
- **[VEN survey] Time spent:** Lightspeed/Medallia (2024, 2,000+ POS users) found 22 h/week on inventory tasks and 20 h/week on ordering/restocking — sibling note ferramentas_internacionais.md
- **[VEN] Back-in-stock:** 7.3% conversion (Omnisend); 11.8% within 90 days (Notify Me!) — sibling note acoes_alertas_brasil.md
- **[VEN] Bundles:** single case (HiSmile), no controlled evidence — [Shopify](https://www.shopify.com/blog/bundling-for-retail)
- **[VEN survey, SNIPPET] Locating items:** 77% lost sales because they couldn't find items fast enough (GreyOrange via Shopify) — [Shopify](https://www.shopify.com/blog/inventory-management-software)
- **[VEN claim, IHL] AI adopters:** retailers using AI/ML reportedly grow sales 2.3× and profit 2.5× faster than peers. This is correlational and comes from large retailers — [Board/IHL](https://www.board.com/resources/fixing-inventory-distortion)
- No Gartner or Capterra figure quantifying SMB time saved or stockouts avoided was found. Capterra reports only buyer priorities (84% prioritize reporting/analytics) [VEN, SNIPPET] — [Capterra buyer insight](https://www.capterra.com/resources/inventory-management-software-buyer-insight/)
- A widely repeated "8–12% of revenue lost to poor inventory management" (Workday) has no named source [unverified] — [Workday blog](https://blog.workday.com/en-us/2023/how-inventory-management-software-drives-small-business-growth.html)

### Inferences
- In client-facing copy, Jett can safely state the *problem* numbers (65% records wrong in research; R$ 1 lost per ~R$ 61 sold in Brazilian retail) and present outcome numbers as vendor benchmarks, not promises.
- The strongest evidence-to-effort ratio for Jett is: back-in-stock capture, prioritized micro-counts, and plain-language Q&A over data it already computes.

### Gaps
- No independent study measuring outcomes (stockouts avoided, capital freed) of inventory software in micro or small retailers, in Brazil or elsewhere.
- No independent evidence on OTB adoption outcomes in small fashion shops.

---

## 4. Which capabilities need data or discipline small shops usually lack, and so fail?

### Takeaway
Most Brazilian small businesses still manage with spreadsheets (30%) or paper (25%), and only 20% use apps or systems (Sebrae, Dec 2025, financial control). So any capability that depends on a routine (regular counts, loss logging, location upkeep, lead-time entry) or on clean master data (barcodes, consistent grade registration, supplier lead times, 6+ months of history) is at high risk. The workaround is to derive what can be derived (lead time from lot entry dates, demand from sales) and turn routines into small, prioritized prompts with approval.

### Cited Findings
- Sebrae Hábitos Financeiros 2025 (Dec 2025): 30% spreadsheets, 25% notebook, 20% apps or systems, 10% no control. This covers financial control in general, not stock [IND] — [Sebrae PR](https://sebraepr.com.br/impulsiona/habitosfinanceiro2025/)
- Sebrae guidance says a spreadsheet only works with standard, history, a responsible person and a checking routine, and the balance should be periodically checked against physical stock [IND, SNIPPET] — [Sebrae Atende: gestão de estoque](https://sebraeatende.com.br/planilha/gestao-de-estoque/)
- Academic (REASE): lack of integration between sales, purchases and stock causes errors, especially with manual spreadsheets [IND, low-tier journal] — [REASE](https://periodicorease.pro.br/rease/article/download/22126/13736/63844)
- **Barcode/SKU dependency:** Bling's phone count requires SKU or barcode correctly registered [VEN] — [Bling ajuda](https://ajuda.bling.com.br/hc/pt-br/articles/360050781314-Confer%C3%AAncia-de-estoque-por-leitura-de-c%C3%B3digo)
- **Grade registration dependency:** Linx warns that wrongly registered grades distort grade reports and grade-view purchase orders [VEN] — [Linx Share](https://share.linx.com.br/pages/viewpage.action?pageId=201063875)
- **History dependency:** Cin7 ForesightAI needs at least 6 months of sales history and makes no suggestions for products without a supplier [VEN] — sibling note ferramentas_internacionais.md
- **Manual per-SKU thresholds:** Lightspeed moved to bulk Min/Max edits across the catalog, which indicates per-SKU setup is a burden [VEN] — sibling note ferramentas_internacionais.md
- **Unrecorded lost sales** bias managers' demand beliefs low [IND] — sibling note metodos_evidencias.md
- **Locations:** even GestãoClick keeps location as free text with no per-location balance [VEN] — [GestãoClick joalheria](https://gestaoclick.com.br/blog/estoque-pdv-nota-fiscal-joalheria/)
- **AI answers need checking:** Square's guide recommends a checklist to verify results before acting [VEN] — [Square University](https://squareup.com/us/en/square-university/pos-checkout/how-to-use-square-ai-for-business-insights-a-step-by-step-guide)

Discipline/data risk per capability (inference, based on the findings above):

| Capability | Data needed | Owner effort to keep working | Risk of failing in a small shop |
|---|---|---|---|
| Coverage / run-out / stuck capital / ABC | sales + stock (automatic) | none | Low (Jett has it) |
| Sell-through by collection | entry date or collection tag per product | tag once at entry | Low–medium |
| Grade quebrada | variants with size/colour consistently registered | consistent registration | Medium |
| Expiry by lot | lot + expiry date at entry | type date at receipt | Medium |
| Multichannel single stock | integrations (automatic) | none, but sync failures | Low (but trust-critical) |
| Reserve for WhatsApp/Instagram orders | manual order or reservation in app | one tap per order | Medium |
| Back-in-stock waitlist | shopper opt-in (site), staff entry (WhatsApp) | low | Low |
| "Cliente pediu e não tinha" log | staff entry at the moment | one tap, but needs habit | High |
| Cycle counts by phone | barcodes or search; staff time | 5–15 min per prompt | Medium–high (better with prioritized prompts) |
| Loss/damage with reason | staff entry | per event | High |
| Private buy suggestion | velocity + lead time (can be estimated from lot dates) | review and approve | Medium |
| Open-to-buy | last season sales, margin, stock at cost | 1–2 reviews per season | Medium |
| Shelf locations | location per item | high, ongoing | High |
| Transfers between stores | multi-store | per transfer | Low (only for multi-store) |
| Seasonality forecast | ≥1 year of history | none | High for new shops (not enough history) |

### Inferences
- Capabilities that need habit (lost-demand log, loss records) should be put where the action already happens: in the sales/attendance flow (WhatsApp chat, POS), in the AI agent ("cliente perguntou por X tamanho 38 e não tinha, quer registrar?"), and in the daily email ("3 produtos sumiram sem venda, foi perda?").
- Lead time can be inferred from Jett's existing lot entry dates (time between "estoque zerou" and the next lot entry), so the owner doesn't have to type it. This is an inference and was not verified in any source.

### Gaps
- No stock-specific Sebrae figure on how micro shops control inventory.
- No study measuring abandonment or failure rates of specific inventory features (e.g. % of shops that keep doing cycle counts).

---

## 5. How do small fashion retailers do open-to-buy and purchase budgeting simply?

### Takeaway
The simple OTB is one line computed at cost, per season or per month: **OTB = planned sales (at cost) + planned markdowns + target closing stock − opening stock − orders already placed**. Split it by category using last season's sales weights, hold back 10–15% for in-season reorders of what sells, and revisit it mid-season using sell-through. A small shop can do it twice per season. Jett already has most inputs (sales history, stock at cost from lots, velocity).

### Cited Findings
- Formula (Portuguese source): OTB = (planned sales + target closing stock) − (stock on hand + stock already on order), **at cost (what you pay), excluding tax**. Worked example (boutique, autumn-winter): last season €60k, +5% gives €63k; with a 55% margin, cost is 45%, giving €28,350. Add €6k target closing stock for €34,350, subtract €8k on hand and €4k on order, and OTB = **€22,350 at cost**. Reserve 10% (€2,235) for replenishment and split the rest by category weight (knitwear 25%, trousers/denim 20%, dresses 18%...). Recalculate once per season and review mid-season. Chains do it monthly, a small shop can do it twice per season. Rule of thumb: reserve 10–15% for in-season replenishment. Article date unclear (possibly June 2026, inferred from an image filename) [PRAC, retailer blog, Portugal] — [Albano's](https://albanosonline.com/pt/blog/quanto-stock-comprar-b96.html)
- Fuller formula including planned markdowns: OTB = planned sales + planned markdowns + planned closing stock − opening stock − on order. If the result is ≤0, don't place new orders. Convert from retail to cost with initial markup: OTB at cost = OTB at retail × (1 − IMU%). Review monthly or weekly when sales deviate [PRAC/VEN, SNIPPET] — [Shopify BR: planos open to buy](https://www.shopify.com/br/blog/planos-open-to-buy); [Island Pacific](https://www.islandpacific.com/news/open-to-buy-planning-fashion-retail); [Retail Doc](https://www.retaildoc.com/blog/retail-consultant-tip-merchandise-doesnt-get-better-with-age); [Retailytics](https://retailytics.co/blog/open-to-buy-planning-apparel/); [Apshan](https://apshan.com/blog/open-to-buy)
- Sell-through is the in-season control: high and early sell-through means reorder (from the reserve), low by mid-season means markdown risk [PRAC] — [Albano's](https://albanosonline.com/pt/blog/quanto-stock-comprar-b96.html); [IBLoja](https://ibloja.com.br/blog/sell-through-loja-roupas-produtos-parados.html)
- Tools: Inventory Planner offers OTB against buying budgets, and SAP Varejo Inteligente's purchase suggestions respect OTB rules. No Brazilian small-shop ERP advertising OTB was found [VEN] — [Eightx](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review); [Alfa ERP](https://alfaerp.com.br/solucao/sap-varejo-inteligente/)
- Sources note that values must be adapted to Brazilian margins and supplier terms [PRAC] — [Shopify BR](https://www.shopify.com/br/blog/planos-open-to-buy)

### Inferences
- A Jett-native "Orçamento de compras" could be computed without supplier contact: (1) planned sales for the next season or month = same period last year (or the last 90 days × days) × the owner's growth slider; (2) convert to cost with the shop's actual average margin from lots; (3) target closing stock = N days of coverage (the owner picks a value, e.g. 30–45); (4) subtract stock at cost (lots) and "already ordered" (a manual number the owner types, since Jett doesn't track supplier orders); (5) split by category or collection by last season's share, with a 10–15% reserve labelled "para repor o que vender bem"; (6) mid-season the daily email shows "gasto vs orçamento" and sell-through per category. The output is private to the owner. Jett never sends anything to suppliers.
- For brand-new shops without last-year data, use the last 90 days and widen the reserve. Seasonality isn't knowable yet, which should be stated in the UI.
- For fashion, add size curve guidance inside the OTB: when the owner plans to buy N units of a model, suggest a size split from the shop's own sales by size, which ties into grade quebrada (top-down split noted in sibling note metodos_evidencias.md).

### Gaps
- No Brazilian (BR-Portuguese) primary source with a worked OTB example for a micro fashion shop was found. The worked example is Portuguese (Portugal) and in euros.
- No evidence on how many small fashion shops actually use OTB, or on its outcomes.
- The FitSmallBusiness independent-retailer OTB guide returned 403 and was not read.
