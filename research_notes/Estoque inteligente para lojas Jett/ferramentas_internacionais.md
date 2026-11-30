# Smart-inventory features in international SMB inventory/retail tools (as of Nov 2026)

Context for the writer: Jett (Brazil, single plan R$ 44,99/month) already computes sales velocity, days of coverage, depletion date, days without sale, stagnant capital and aging. These notes focus on what competitors do on top of that: alerts, reorder suggestions/automatic POs, forecasting, overstock/dead stock, AI. Research budget was limited (~20 tool calls); many pages were reached through search summaries, and several pricing figures come from aggregators that disagree. Where a fact comes from a vendor, it is marked as a vendor claim.

## 1. What each tool offers (alerts, reorder point/safety stock, auto POs, ABC, dead stock/overstock, markdowns, forecasting, lead times, transfers, bundles)

### Takeaway
The market splits into three layers: (a) platforms/POS (Shopify, Square, Lightspeed, Zoho, Sortly) that offer threshold alerts and manual or semi-manual POs; (b) planning add-ons (Prediko, Inventory Planner, Fabrikatör, Cin7 ForesightAI, Netstock) that add SKU-level forecasting (seasonality, trend, promotions), automatic PO suggestions and overstock flags; (c) ERPs (Odoo, Cin7, Katana, Brightpearl) with configurable reorder rules. "Last day to order" (a replenish date per variant) and "suggested quantity = forecast demand minus on-hand minus inbound" are the shared core logic. Jett already has most of the inputs needed for that.

### Cited Findings

**Shopify (native + Flow + Stocky + Sidekick)**
- Stocky (Shopify's free PO/forecast app for POS Pro) has shut down. One source quotes Shopify saying "Stocky is no longer available as of August 31, 2026"; another cites Stocky's notice that access ended Sept 1, 2026, 12:00 UTC. POs, transfers, stock counts and inventory history moved into Shopify admin — [Replenishly](https://replenishly.co.uk/blog/stocky-shutdown-migration-guide); [Planster](https://www.planster.io/blog/shopify-stocky-replacement-guide); [Trussfy](https://www.trussfy.com/stocky) (third-party vendors selling replacements)
- Native Shopify POs (2026) can be created, assigned to a supplier and received in full or in part through a linked transfer. Since June 22, 2026, POs download as PDF and must be sent manually. Native Shopify "will not tell you what to reorder, how much, or when," and historical Stocky POs cannot be imported — [Proviand](https://tryproviand.com/shopify-native-purchase-orders); [Fillshelves](https://fillshelves.com/blog/shopify-purchase-orders-by-vendor); [Supremo](https://www.getsupremo.com/academy/what-replaces-stocky/) (third-party)
- Sidekick is reported to suggest what to reorder after the Stocky shutdown — [Planster](https://www.planster.io/blog/shopify-stocky-replacement-guide) (third-party; not verified on Shopify docs)
- Shopify Flow: Shopify's own blog gives the example of asking Sidekick to "email me when any variant drops below 5 for the first time," and Sidekick builds an inventory-level-changed trigger, a below-5 condition and an email action. Shopify says Sidekick is best at tagging, notifications, inventory alerts and scheduled reports; complex multi-step logic often needs refinement — [Shopify blog, Flow updates 2025](https://www.shopify.com/blog/flow-automation-updates-2025)
- Flow has ready-made low-inventory alert templates; some need a connector app. Sidekick-in-Flow reportedly reached GA around Dec 2025 (Winter '26 Edition); Spring '26 reportedly added Flow test events — [Fudge AI](https://www.fudge.ai/guides/shopify-flow-ai-assistant-prompts/); [Uxify](https://uxify.com/blog/shopify-flow-ai-prompts/) (third-party; dates conflict slightly)
- Common prompt pattern in guides: threshold of 10 units plus an email, a "low-stock" product tag or a Slack message — [Uxify](https://uxify.com/blog/shopify-flow-ai-prompts/); [Letstalkshop](https://www.letstalkshop.com/blog/shopify-sidekick-prompts-that-actually-work-examples)

**Square for Retail**
- Square's US pricing page lists alerts when stock drops below a chosen quantity, and places them under Retail Plus ($49/location/month); inventory counting is Plus-only — [Square Retail pricing](https://squareup.com/us/en/point-of-sale/retail/pricing); [Square AU inventory counting](https://squareup.com/au/en/point-of-sale/retail/features/inventory-counting)
- Sources disagree on whether the Free plan has low-stock alerts: a competitor blog says no, another blog says alerts are on every plan — [Stockria](https://stockria.com/alternatives/square-for-retail) (competitor); [Indibloghub](https://indibloghub.com/best-ai-tools-for-retail)
- Square's SMB guide recommends reorder point = average daily sales × lead time (days) + safety stock, but sources say Square itself uses a manual threshold, not automatic reorder logic. Square marketing mentions "smart reordering forecasts" without details — [Square Bottom Line guide](https://squareup.com/us/en/the-bottom-line/operating-your-business/how-to-do-effective-inventory-management-for-small-business); [Stockria](https://stockria.com/alternatives/square-for-retail); [Square AU inventory reporting](https://squareup.com/au/en/point-of-sale/retail/features/inventory-reporting)
- Forecasting and replenishment are described as where Square's built-in tools fall short — [Stash](https://getstash.io/blog/square-inventory-for-retail) (third-party)

**Lightspeed Retail (Insights / NuORDER / Lightspeed AI)**
- Seasonality Forecasting (Apr 8, 2025, part of Lightspeed Insights, available to all Lightspeed Retail merchants in NA/Europe): order recommendations for seasonal products based on year-over-year trends, accounting for holidays, temperature changes and sporting events — [Lightspeed press release](https://www.lightspeedhq.com/news/lightspeed-unveils-seasonality-forecasting-to-help-retailers-increase-profit-and-reduce-days-out-of-stock/)
- Insights formula: suggested order quantity = forecasted demand − closing inventory − inbound inventory. Retail support docs: "Add items using demand forecasting" uses suggested reorder points generated from demand forecasting — [Lightspeed Analytics help](https://retail-support.lightspeedhq.com/hc/en-us/articles/16090664795035-Inventory-forecasting-with-Lightspeed-Analytics); [X-Series demand forecasting help](https://x-series-support.lightspeedhq.com/hc/en-us/articles/25533686759451-Using-demand-forecasting-with-the-inventory-replenishment-report)
- PO Sync (Apr 2025): build replenishment orders in the POS and send them to NuORDER suppliers in one click — [PR Newswire](https://www.prnewswire.com/news-releases/lightspeed-commerce-revolutionizes-inventory-replenishment-ordering-as-part-of-lightspeed-nuorder-302419146.html)
- Edge Virtual 2026 (post dated Sept 30, 2026), presented as available: Lightspeed AI chat answers stock questions such as "stockout risks"; Min/Max stock levels with bulk edit across the catalog; AI Doc Import (photo of packing slip/invoice → prefilled PO); distributed landed costs; Faire integration importing into draft POs. Announced as coming: agentic AI that drafts POs for one-click approval, and AI that recommends and drafts inter-store transfers. The post does not mention dead-stock features — [Lightspeed blog, Edge Virtual 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)

**Zoho Inventory**
- Reorder point per item and per warehouse, with an alert when stock falls below it; an email-notification setting and a "Low Stock" filter — [Zoho Inventory FAQ](https://www.zoho.com/us/inventory/inventory-faq/); [Zoho help: items](https://www.zoho.com/us/inventory/help/items/item-managing.html)
- Conflicting reports: one comparison says Zoho only notifies and a human must create the PO; another says the reorder level can draft a PO — [Pointerflow](https://pointerflow.com/blog/purchase-order-automation-software/); [Getply](https://www.getply.com/blog/zoho-inventory-management-software/)
- Free plan: 50 orders/month, 1 user, 2 locations; reviewers say it lacks automation such as email alerts — [Zoho FAQ](https://www.zoho.com/us/inventory/inventory-faq/); [Capterra](https://www.capterra.com/p/146241/Zoho-Inventory/)

**Cin7 (Core/Omni + ForesightAI)**
- ForesightAI (formerly Inventoro) is a paid add-on for Cin7 Core and Omni. "Smart reorder" uses its sales forecast to generate reorder suggestions and suggest transfers between locations. It needs at least 6 months of sales history and gives no suggestions for products without a supplier — [Cin7 ForesightAI overview](https://help.omni.cin7.com/hc/en-us/articles/11937641875855-Cin7-ForesightAI-overview); [Cin7 Core: Smart reorder](https://help.core.cin7.com/hc/en-us/articles/10955759303055-Smart-reorder) (page returned 403 to the fetch; content from the search snippet); [Generate reorder suggestions](https://help.core.cin7.com/hc/en-us/articles/10553610466575-Generate-reorder-suggestions)
- Vendor claims: forecasts up to 24 months ahead; evaluates multiple algorithms and recalculates as new data arrives — [Cin7 forecasting page](https://www.cin7.com/features/inventory/forecasting/); [Cin7 blog](https://www.cin7.com/blog/ai-demand-planning/)

**Prediko (Shopify planning app)**
- SKU-level AI forecasting from sales history across channels, seasonality, growth trends and promotions; auto-generated 12-month PO calendar; buying table with restock recommendations; multi-location; bundles and raw materials; 20+ reports — [Prediko blog](https://www.prediko.io/blog/shopify-ai-integration) (vendor); [Gappsy](https://www.gappsy.com/tools/prediko/)
- Shopify listing: 4.9 stars from 269 reviews (96% five-star). Includes unlimited users, SKUs and inventory alerts; low-stock and overstock alerts; one-click automatic POs; Stocky PO import; "AI planning agent with MCP support"; stock takes; bundles and transfers. No dead-stock module is named — [Shopify App Store: Prediko](https://apps.shopify.com/prediko)
- Its AI agent "Pia" sends real-time stockout and overstock alerts through Slack, WhatsApp or email — [Prediko tool page](https://www.prediko.io/forecasting-demand-planning/ai-powered-inventory-forecasting-tools) (vendor)

**Inventory Planner (Sage)**
- Forecasts at SKU and location level, then gives PO and transfer recommendations. Each variant gets a "replenish date" (last day to order before running out) — [Eightx review](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review); [Forstock](https://forstock.io/blog/inventory-planning-tools)
- Overstock identification with suggestions to liquidate slow movers (the closest thing to markdown suggestions found) — [ERP Research](https://www.erpresearch.com/erp-add-ons/demand-planning/inventory-planner-vs-netstock)
- New products with no history use a comparable-item model, borrowing the demand pattern of a similar item matched on style, size, color and material. Also open-to-buy planning against buying budgets, and 30+ channel integrations — [Eightx](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review); [Forstock](https://forstock.io/blog/inventory-planning-tools)
- "Essentials" tier for small single-warehouse Shopify merchants — [Shopify App Store: IP Essentials](https://apps.shopify.com/inventory-planner-essentials)

**Fabrikatör (Shopify)** ("Thousand Mile" returned no results; Fabrikatör is the matching product found)
- SKU-level forecasting, PO automation, automated safety-stock levels and restock warnings, low-stock and out-of-stock alerts, dead-stock reports (filterable exports), component-level bundle planning, multi-location, backorder and pre-order handling (its most-praised feature). About 4.8–4.9 stars from about 106–111 reviews. Price reported from $99/month with a 14-day trial — [Shopify App Store: Fabrikatör](https://apps.shopify.com/fabrikator); [Fabrikatör forecasting](https://www.fabrikator.io/forecasting) (vendor); [Skailama roundup](https://www.skailama.com/blog/best-shopify-inventory-management-apps); [Charle UK](https://www.charle.co.uk/articles/best-shopify-inventory-management-apps/)

**Netstock**
- "AI Opportunities" (Opportunity Engine) surfaces prioritized inventory recommendations with a dollar value. Aug 2025 press release: more than 1 million recommendations delivered to 2,400+ customers, one every 90 seconds — [Netstock help: AI Opportunities](https://help.netstock.com/en/articles/12457119-ai-opportunities-feature); [Yahoo Finance press release](https://finance.yahoo.com/news/netstock-ai-driven-opportunity-engine-130000318.html)

**Odoo (ERP)**
- Reordering rules (min/max) with Auto or Manual triggers. The replenishment report uses "horizon days": it triggers rules when the forecasted quantity drops below the minimum within the window, with forecasted date = today + vendor lead time + horizon days. An info pop-up shows the lead times. Purchase/manufacturing lead time and a security lead time are included in the forecast — [Odoo 18 replenishment report](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html); [Odoo 18 reordering rules](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/reordering_rules.html)
- Snooze: a rule or manual replenishment line can be deactivated for a set period, which hides it from the replenishment dashboard (documented in v14/v17; no 18-specific page found) — [Odoo 17 replenishment report](https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html)
- A third-party Odoo 18 module adds a "Why this replenishment?" explanation dialog — [Deltatech module](https://apps.odoo.com/apps/modules/18.0/deltatech_replenishment_explain)

**Sortly, inFlow, Katana, Brightpearl, Linnworks** (secondary sources only; weak evidence)
- Sortly: low-stock alerts but no automatic PO generation ("alert only") — [Ustechautomations](https://ustechautomations.com/resources/blog/small-business-inventory-reorder-automation-comparison-2026); [Nul.global](https://nul.global/blog/inventory-replenishment-software)
- inFlow: PO suggestions from reorder points, sales velocity and supplier lead times; auto-PO "with approval required"; multi-warehouse views — same two sources (they conflict slightly)
- Katana: alert rules tied to reorder workflows based on safety stock and reorder point, for both components and finished goods — same sources
- Brightpearl: purchase recommendations based on demand, seasonality and sales history (generic claim) — [Nul.global](https://nul.global/blog/inventory-replenishment-software)
- Linnworks: stock sync across channels and warehouses. No clear evidence of forecast-driven auto-POs was found — [Gitnux](https://gitnux.org/best/stock-monitoring-software/); [Fishbowl blog](https://www.fishbowlinventory.com/blog/e-commerce-inventory-management-techniques-and-software)

### Inferences
- The common copyable core is: (1) reorder point = daily velocity × lead time + safety stock; (2) a per-SKU "order by" date (depletion date − supplier lead time); (3) suggested quantity = forecast demand over the coverage target − on-hand − inbound. Jett already has velocity, coverage and depletion date, so adding a supplier lead time field and an "inbound" quantity would unlock (2) and (3) cheaply.
- Stocky's shutdown (Aug/Sep 2026) left Shopify with POs but no "what/how much/when to reorder" logic. That gap is being sold as a $49–$120+/month add-on, which suggests demand for this at Jett's price point.
- Overstock and dead-stock handling is weaker than stockout handling across almost all tools. Only Inventory Planner (liquidation suggestions) and Fabrikatör (dead-stock reports) mention it explicitly. Jett's stagnant-capital and aging metrics are already a differentiator; a "what to do with it" action (discount, bundle, transfer) would go beyond most competitors.
- New-product forecasting by analog item (Inventory Planner) and seasonality from year-over-year history (Lightspeed) are the two forecasting upgrades most often cited, and both are simple to explain.

### Gaps
- ABC analysis: no source found confirming ABC classification in any of these tools within this research (it is commonly associated with Netstock, Cin7 and Inventory Planner, but that was not verified).
- Explicit markdown/clearance price suggestions: no tool found that suggests a specific discount. Only "liquidate slow movers" (Inventory Planner).
- Variant-level (size/color) handling details: only Inventory Planner's analog matching on size/color was found. Prediko lists "variant syncing" without detail.
- Thousand Mile: no information found.
- Brightpearl, Linnworks, Katana, inFlow, Sortly: no first-party docs were read. Findings come from affiliate-style comparison blogs.
- Square's actual forecasting capability and the "Squaremates" AI assistant were not confirmed on Square's own pages.

## 2. How alerts are presented and how alert fatigue is avoided

### Takeaway
Delivery channels are email, Slack, WhatsApp and in-app lists/dashboards. Fatigue control is mostly basic: per-SKU thresholds, "first time only" triggers, daily or weekly digests and snooze (Odoo). Prioritizing by dollar value (Netstock "opportunities") is the most advanced pattern found.

### Cited Findings
- Shopify Flow alerts fire on inventory-level change. Shopify's example uses "drops below 5 for the first time" to avoid repeat emails. Outputs include email, product tags and Slack — [Shopify blog](https://www.shopify.com/blog/flow-automation-updates-2025); [Uxify](https://uxify.com/blog/shopify-flow-ai-prompts/)
- Guides stress setting what "low" means per product rather than one global threshold — [Fudge AI](https://www.fudge.ai/guides/shopify-flow-ai-assistant-prompts/)
- Prediko's agent Pia sends stockout and overstock alerts via Slack, WhatsApp or email — [Prediko](https://www.prediko.io/forecasting-demand-planning/ai-powered-inventory-forecasting-tools) (vendor)
- Zoho: email notification at reorder point plus a "Low Stock" list filter — [Zoho help](https://www.zoho.com/us/inventory/help/items/item-managing.html)
- Odoo: a replenishment dashboard listing items under the minimum within a horizon; snooze per rule for a set period hides it from the dashboard — [Odoo 18 docs](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html); [Odoo 17 docs](https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html)
- Netstock presents recommendations as "opportunities" with a dollar value. Netstock claims 75% of customers were served at least one opportunity worth more than $50,000 — [Netstock help](https://help.netstock.com/en/articles/12457119-ai-opportunities-feature); [Lokad review](https://www.lokad.com/review-of-netstock-com/) (vendor claim, questioned by Lokad)
- Alert-fatigue guidance: overly frequent alerts and poorly set thresholds cause fatigue; the suggested fix is daily or weekly digests — [Medium, Shopify inventory alerts](https://medium.com/@ohermans1/what-goes-wrong-with-inventory-alerts-on-shopify-and-how-to-fix-it-2fae31c917cd)
- Lightspeed uses Min/Max levels with bulk edit across the catalog instead of setting each SKU by hand — [Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)

### Inferences
- A good pattern for Jett: one daily digest (email/WhatsApp) grouped by priority, for example "order today", "order this week" and "stuck capital". Items would be ranked by revenue at risk or capital tied up, with "first time below" triggers and a per-SKU snooze. Each of these pieces exists in some tool; none of the tools found combines them all.
- Bulk-setting thresholds (Lightspeed) or deriving them automatically from velocity × lead time (Fabrikatör's automated safety stock) avoids the setup burden of manual per-SKU thresholds.

### Gaps
- No screenshots or docs were found describing push-notification UX, grouping rules or priority scoring in detail, apart from Odoo snooze and Netstock dollar ranking.
- No data was found on how many alerts per day users tolerate.

## 3. Which AI features are real and shipped vs marketing; accuracy/outcome numbers

### Takeaway
Shipped AI is mostly (a) natural-language chat over inventory data (Lightspeed AI, Shopify Sidekick), (b) natural language → automation builder (Sidekick → Flow), (c) document OCR into POs (Lightspeed AI Doc Import), and (d) statistical/ML forecasting labeled "AI" (Cin7, Prediko, Fabrikatör). Agentic PO drafting is announced, not shipped (Lightspeed). All outcome numbers found are vendor claims. The only independent-ish evidence (Netstock's own benchmark, Lokad's review) undercuts the AI accuracy story.

### Cited Findings
- Shipped: Sidekick builds Flow workflows from plain English, including inventory alerts (GA around Dec 2025) — [Shopify blog](https://www.shopify.com/blog/flow-automation-updates-2025); [Fudge AI](https://www.fudge.ai/guides/shopify-flow-ai-assistant-prompts/)
- Shipped, per the Sept 2026 post: Lightspeed AI answers questions such as stockout risks and flags replenishment risks; AI Doc Import turns paper invoices into POs. Coming soon: agentic PO drafting with one-click approval, and AI-drafted transfers — [Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)
- Shipped: Prediko lists an "AI planning agent with MCP support" — [Shopify App Store: Prediko](https://apps.shopify.com/prediko)
- Vendor claim: Lightspeed says Order Recommendations/Insights users see 26% fewer days out of stock for top sellers. The footnote shows this is the top 5% of SKUs by revenue, Oct–Dec 2024, with a median of 20% of days out of stock for Insights users vs 27% for a comparison group. That is a 7-point absolute gap, an observational comparison and not a controlled test — [Lightspeed press release](https://www.lightspeedhq.com/news/lightspeed-unveils-seasonality-forecasting-to-help-retailers-increase-profit-and-reduce-days-out-of-stock/)
- Vendor claim: about $13,000 more gross profit ($13,373) for Insights replenishment users, estimated from median GMROI × median inventory value. Elsewhere Lightspeed says Insights users make more than $4,000 extra monthly profit on average — [Lightspeed press release](https://www.lightspeedhq.com/news/lightspeed-unveils-seasonality-forecasting-to-help-retailers-increase-profit-and-reduce-days-out-of-stock/); [Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)
- Vendor claim: 80% less PO data-entry time for one customer using AI Doc Import (a single case) — [Lightspeed Edge 2026](https://www.lightspeedhq.com/blog/edge-virtual-2026-product-showcase-recap/)
- Survey (Lightspeed/Medallia, July 2024, 2,000+ POS users): about 39% want better insight into order quantities; respondents reported 22 h/week on inventory tasks and 20 h/week on ordering/restocking — [Lightspeed press release](https://www.lightspeedhq.com/news/lightspeed-unveils-seasonality-forecasting-to-help-retailers-increase-profit-and-reduce-days-out-of-stock/) (flag: dated 2024; methodology for the averages not given)
- Independent critique: Lokad says Netstock repeats an externally attributed "90% ML forecasting accuracy at a three-month lag" without giving the metric, dataset or item-level performance — [Lokad review of Netstock](https://www.lokad.com/review-of-netstock-com/) (Lokad is itself a competing vendor)
- Netstock's own 2026 Benchmark Report found that companies using or testing AI had service levels and dead-stock rates statistically indistinguishable from non-users — [Lokad review citing Netstock benchmark](https://www.lokad.com/review-of-netstock-com/)
- Vendor claim: Prediko advertises a "75x ROI," unverified — [Ai-cmo review](https://ai-cmo.net/tools/prediko)
- Independent caveat on Cin7 ForesightAI: it sees only Cin7 data, not cash flow, strategy or upcoming plans — [Waypoint](https://www.wearewaypoint.com/blog/cin7-core-foresightai-supply-chain-strategy)

### Inferences
- For Jett at R$ 44,99, a natural-language Q&A over the metrics it already computes ("what will run out this month?", "where is my money stuck?") matches what the big players actually ship. Agentic PO drafting is still roadmap at Lightspeed, so a "suggested order, approve in one click" flow would be on par with or ahead of the market.
- Marketing should avoid accuracy percentages. The industry's own benchmark shows no measurable AI advantage, and the published numbers are observational vendor comparisons.

### Gaps
- No independent study (academic or analyst) of forecast accuracy for SMB tools was found.
- Shopify Sidekick's exact inventory/reorder capabilities were not confirmed in Shopify Help Center docs.

## 4. Pricing: which tier unlocks forecasting/reorder automation

### Takeaway
Basic low-stock alerts are often free or entry-tier. Forecast-driven reorder suggestions cost a paid add-on or a dedicated app, typically about $49–$120+/month, and often scale with store GMV. Several tools require months of history before forecasts work.

### Cited Findings
- Square: low-stock alerts listed under Retail Plus at $49/location/month (Free-plan coverage disputed) — [Square pricing](https://squareup.com/us/en/point-of-sale/retail/pricing)
- Shopify: Flow alerts and native POs are included in Shopify. Forecasting/reorder logic needs a third-party app since Stocky closed — [Proviand](https://tryproviand.com/shopify-native-purchase-orders)
- Prediko: priced by trailing 12-month GMV, from about $49/month under $100k GMV (one review says $42). Unlimited SKUs, POs and users; 14-day trial — [Gappsy](https://www.gappsy.com/tools/prediko/); [Ecommerceguide](https://ecommerceguide.com/apps/prediko-inventory-management/); [Shopify App Store](https://apps.shopify.com/prediko)
- Inventory Planner (Sage): sources conflict. Eightx reports $119.99/month base, custom GMV-based quotes above Essentials (at least tripled for some legacy customers) and Premium around $600+/month. Revenuegeeks reports a $244.99/month floor; paid onboarding for some plans — [Eightx](https://eightx.co/blog/compare/reviews/inventory-planner-for-ecommerce-review); [Revenuegeeks](https://revenuegeeks.com/inventory-planner-pricing/); [Forstock](https://forstock.io/blog/inventory-planning-tools)
- Fabrikatör: from about $99/month, with a price calculator on the vendor site — [Skailama](https://www.skailama.com/blog/best-shopify-inventory-management-apps)
- Cin7 ForesightAI: paid add-on on top of Cin7 Core/Omni; needs 6+ months of history — [Cin7 help](https://help.omni.cin7.com/hc/en-us/articles/11937641875855-Cin7-ForesightAI-overview)
- Lightspeed Insights seasonality: no price or tier stated in the press release — [Lightspeed PR](https://www.lightspeedhq.com/news/lightspeed-unveils-seasonality-forecasting-to-help-retailers-increase-profit-and-reduce-days-out-of-stock/)
- Zoho Inventory: paid tiers reported at $39/$99–$299 (Capterra) or $29/$79/$129/$249 billed annually (ITQlick). Free plan lacks automation such as email alerts — [Capterra](https://www.capterra.com/p/146241/Zoho-Inventory/); [ITQlick](https://www.itqlick.com/zoho-inventory)
- Sortly from about $25/month; inFlow about $89–$110/month with no free plan; Katana figures conflict ($99, $179 or $359 starting) — [Spotsaas](https://www.spotsaas.com/compare/sortly-vs-inflow-inventory); [Capterra inFlow vs Katana](https://www.capterra.com/compare/78431-172888/inFlow-Inventory-vs-Katana-MRP); [Toolradar](https://toolradar.com/compare/katana-mrp-vs-inflow-inventory); [xpay](https://www.xpay.sh/saas-pricing/katana-manufacturing-erp)

### Inferences
- At R$ 44,99 (about US$8–9), Jett is well below every forecasting add-on found. Including reorder suggestions and overstock alerts in the single plan would be a strong value position compared with $49–$120+/month apps.

### Gaps
- No vendor pricing page was directly verified except Square's. Katana, inFlow, Sortly and Zoho figures conflict across aggregators.
- Which Sortly tier includes low-stock alerts was not confirmed.

## 5. UX patterns reviewers praise or complain about

### Takeaway
Praise focuses on support and onboarding, intuitive interfaces, time saved on ordering and pre-order/backorder handling. Complaints focus on setup complexity, wrong or inflated reorder suggestions early on, forecasts that need human judgment, data-quality problems (bundles double-counting, unrecorded stockouts) and alert noise.

### Cited Findings
- Prediko reviews praise support (named staff) and call it "intuitive and user friendly." The days-of-stock ordering approach is praised for stores with thousands of SKUs. The 6 reviews at 3 stars or below have no visible text — [Shopify App Store: Prediko](https://apps.shopify.com/prediko)
- Fabrikatör reviewers report cutting ordering time from hours to minutes and praise backorder/pre-order handling — [Fabrikatör reviews](https://apps.shopify.com/fabrikator/reviews?page=2); [Fabrikatör site](https://www.fabrikator.io/reviews) (vendor-curated)
- Inventory Planner: some merchants report inflated or incorrect reorder suggestions, especially early in setup. One reviewer said it "isn't 100%" and needs judgment; another said setup took a while and needed support — [ATTN Agency review](https://www.attnagency.com/blog/inventory-planner-shopify-review); [Shopify App Store: Inventory Planner reviews](https://apps.shopify.com/inventory-planner/reviews?page=11&ratings%5B%5D=5)
- Data quality drives forecast drift: canceled orders, channel mix-ups and unrecorded stockouts. Bundle/kit logic needs careful setup to avoid double-counting demand — [AI Ecommerce Store guide](https://www.aiecommerce.store/blog/best-ai-inventory-forecasting-tools-shopify/)
- Shopify community thread (2026) lists setup complexity needing ongoing developer involvement as a complaint about inventory apps — [Shopify Community](https://community.shopify.com/t/which-inventory-management-app-is-actually-worth-it-in-2026-whats-working-for-your-store/637559)
- Stockbot review: only 12 months of sales history are fetched, which is a limitation for seasonal products — [Stockbot reviews](https://apps.shopify.com/inventory-alerts/reviews?page=2)
- Alert fatigue from too-frequent alerts and bad thresholds — [Medium](https://medium.com/@ohermans1/what-goes-wrong-with-inventory-alerts-on-shopify-and-how-to-fix-it-2fae31c917cd)
- Cin7 Smart reorder gives no suggestions for products without a supplier and needs 6 months of history (a cold-start limitation) — [Cin7 help](https://help.omni.cin7.com/hc/en-us/articles/11937641875855-Cin7-ForesightAI-overview)
- Third-party Odoo module "Why this replenishment?" exists to explain suggestions, implying users need transparency on why a quantity was suggested — [Deltatech](https://apps.odoo.com/apps/modules/18.0/deltatech_replenishment_explain)

### Inferences
- Explainability ("suggested 24 units because you sell 0.8/day, the supplier takes 15 days, and you have 6 on hand") addresses the most common complaint, distrust of inflated suggestions. Jett's existing metrics make this easy to show.
- Zero-setup defaults (thresholds derived automatically from velocity, a default lead time) address the setup-complexity complaint. Correcting velocity for days the item was out of stock addresses the "unrecorded stockouts" drift problem.

### Gaps
- No systematic count of G2/Capterra complaint themes was done. Review evidence is anecdotal and drawn from small samples.
- No reviews found specifically complaining about "too many alerts" in a named product. The fatigue evidence is a general guide.
