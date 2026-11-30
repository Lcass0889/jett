# Inventory methods for small retailers with short sales history: formulas, defaults and evidence

Scope: what a small-shop SaaS (Jett: few SKUs up to a few thousand, short history, already computes 30-day velocity, days of coverage, depletion date, days-without-sale = 30, lot age stagnant = 90 days, excess coverage = 180 days, per-product minimum stock) should use to (a) warn BEFORE a product runs out and (b) flag stuck stock ("parado/encalhado").

Evidence-strength tags used below: **[ACADEMIC]** peer-reviewed / textbook; **[INDEPENDENT-INDUSTRY]** trade association or neutral panel; **[VENDOR]** study run or sponsored by a company selling a solution; **[RULE-OF-THUMB]** practitioner blogs and glossaries, not audited.

Research note: two key PDFs (GMA/ECR 2002 worldwide OOS study; M5 accuracy paper full text) were downloaded but could not be text-extracted in this environment, so their detailed tables are not quoted. Where I rely on secondary citations of them, it is stated.

---

## 1. Reorder point and safety stock (formulas, simplified versions, lead time, service level)

### Takeaway
The standard alert rule is: warn when `stock on hand + on order <= reorder point (ROP)`, with `ROP = average daily demand x lead time + safety stock` and `SS = z x sqrt(LT x sigma_d^2 + d^2 x sigma_LT^2)`. For shops with few sales, the textbook normal-distribution version is fragile; a simpler "days of cover" buffer (ROP expressed in days: lead time + safety days) is easier to explain and more robust, with z around 1.28-1.65 (90-95% cycle service level) as a default.

### Cited Findings
- Safety stock for demand variability only: `SS = Z x sigma_d x sqrt(L)`; for lead-time variability only: `SS = Z x sigma_L x D_avg`; the combined form should be used "only ... when you have trustworthy data for both demand and lead-time variability" [RULE-OF-THUMB, practitioner] — [SPS Commerce](https://www.spscommerce.com/community/articles/how-to-calculate-safety-stock-formulas-and-methods-that-fit-your-data)
- When demand and lead-time variability are independent and roughly normal they can be combined statistically (square-root of summed variances), giving a lower total than adding the two buffers; if they are correlated this independent-sum form is not valid [ACADEMIC-practitioner, NC State SCM Initiative] — [NC State Supply Chain Resource Cooperative](https://scm.ncsu.edu/scm-articles/article/safety-stock)
- The standard combined formula is `SS = z x sqrt(LT x sigma_d^2 + d^2 x sigma_LT^2)` (d = average demand per period, LT = average lead time in the same period unit, sigma = standard deviations); units of d, sigma_d, LT and sigma_LT must use the same time base — [NC State SCRC](https://scm.ncsu.edu/scm-articles/article/safety-stock); [SPS Commerce](https://www.spscommerce.com/community/articles/how-to-calculate-safety-stock-formulas-and-methods-that-fit-your-data)
- z-factors for cycle service level: 84% = 1.00; 85% = 1.04; 90% = 1.28; 95% = 1.65; 97% = 1.88; 98% = 2.05; 99% = 2.33; 99.9% = 3.09. The relationship is non-linear: going from 95% to 99% raises z (and safety stock) by about 41% — [SPS Commerce](https://www.spscommerce.com/community/articles/how-to-calculate-safety-stock-formulas-and-methods-that-fit-your-data); [IBM Think: safety stock](https://www.ibm.com/think/topics/safety-stock)
- Cycle service level (CSL) = probability that a replenishment cycle has no stockout, regardless of shortage size; fill rate = share of demand volume served from stock. Fill rate for a product is higher than its CSL, and fill rate is often the better customer-facing measure because CSL ignores the size of the shortage — [NC State SCRC](https://scm.ncsu.edu/scm-articles/article/safety-stock); [SPS Commerce](https://www.spscommerce.com/community/articles/how-to-calculate-safety-stock-formulas-and-methods-that-fit-your-data)
- ASCM (APICS) frames safety stock as a contingency buffer against demand and supply uncertainty — [ASCM Insights](https://www.ascm.org/ascm-insights/safety-stock-a-contingency-plan-to-keep-supply-chains-flying-high)

### Inferences
- **Jett "warn before running out" rule (recommended):** compute `days_of_cover = stock / daily_velocity`; alert "Comprar agora" when `days_of_cover <= lead_time_days + safety_days`, and a softer "Vai acabar em breve" when `days_of_cover <= lead_time_days + safety_days + review_period_days` (review period = how often the owner actually buys, e.g. 7 days). This is the reorder-point formula expressed in days, which owners understand better than units.
- **Safety days, simple version (few sales):** `safety_days = z x sqrt(lead_time_days) x (sigma_daily / mean_daily)` collapses to unstable values when most days are zero. A more robust small-shop default is `safety_days = max(3, 0.5 x lead_time_days)` (i.e. 50% of lead time, at least 3 days), switching to the statistical formula only when the product has, e.g., >= 20 sale-days in the last 90 days. (Inference; no study found that validates the 50% heuristic specifically.)
- **Statistical version when data allows:** use weekly buckets rather than daily (fewer zeros, more stable sigma), `SS = z x sigma_week x sqrt(LT_weeks)`, plus `d x sigma_LT` term only if the shop records actual receipt dates.
- **Lead time when unknown:** default 7 days for local/national distributors, let the owner override per supplier; once Jett records purchase-order date vs. receipt date ("entrada de estoque"), replace the default with the median of the last 3-5 receipts and use their spread as sigma_LT. (Inference; no source found for a default lead time for Brazilian small retail.)
- **Default service level:** 90-95% CSL (z = 1.28-1.65). Above 95% the buffer grows steeply (non-linear z) and ties up cash, which small shops lack. Suggest 95% for ABC class "A" items, 90% for "B", 80-85% for "C" (z ~ 0.84-1.04). This differentiation by class is standard practice but the exact split is a judgment call.
- **Minimum stock interplay:** Jett's existing per-product minimum stock should act as a floor: `ROP_final = max(ROP_calculated, minimum_stock_set_by_owner)`, so manual knowledge (e.g. "always keep 2 of each size") is not overridden.

### Gaps
- No independent study found on what lead times Brazilian small retailers face (by category) or on a recommended default; 7 days is an assumption.
- Could not find an independent source validating "% of lead time" safety-stock heuristics for very low-volume items; academic literature for slow movers instead recommends Poisson / negative-binomial or bootstrap-based reorder points (not verified in this session).
- APICS dictionary attribution for any specific default service level was not found.

---

## 2. Forecasting for small retailers: moving average vs exponential smoothing vs Croston/SBA/TSB; history needed; seasonality, promotions, new products, variants; is ML worth it?

### Takeaway
For SKU-level small-shop data (mostly intermittent), simple methods are hard to beat: in M5 (Walmart, 42,840 series) only about 7.5% of teams beat a simple bottom-up exponential-smoothing benchmark. Classify each product by intermittency (ADI) and variability (CV^2): smooth items -> simple exponential smoothing / moving average; intermittent or lumpy items -> SBA or TSB (TSB also handles products dying out). ML (LightGBM-type models) wins at Walmart scale with rich covariates and cross-learning, but that advantage does not transfer cheaply to a shop with a few hundred SKUs and months of history.

### Cited Findings
- **M5 scope:** forecast 42,840 hierarchical unit-sales series from Walmart; 30,490 bottom-level (product-store) point forecasts; about 5,507 teams in the Accuracy track — [Makridakis, Spiliotis & Assimakopoulos, IJF 2022, abstract (IDEAS/RePEc)](https://ideas.repec.org/a/eee/intfor/v38y2022i4p1346-1364.html) [ACADEMIC]
- M5 data show "a high degree of intermittence for the majority of the time series"; only 7.5% of teams outperformed a simple bottom-up exponential smoothing benchmark, which Kolassa reads as a prior: a given sophisticated approach has roughly a 7.5% chance of beating simple ES; commentary also argues simple methods are underrated and calls for benchmarks designed for intermittent demand — [IJF commentary on M5 (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9232271) [ACADEMIC]
- Same commentary: Theodorou et al. found only small differences between M5 data and two other retailers' data (results may transfer between retailers); Wellens et al. propose transfer learning to cut tree-based models' compute by about a quarter (i.e. ML winners are computationally heavy) — [PMC9232271](https://pmc.ncbi.nlm.nih.gov/articles/PMC9232271) [ACADEMIC]
- In M5, combinations of methods performed better or equally well as the individual methods they combine — [secondary citation of the M5 paper in Aalborg Univ. paper](https://vbn.aau.dk/ws/files/483966133/Kaggle_3_.pdf) [ACADEMIC, secondary]
- M5, Walmart and Favorita datasets lack stockout indicators, so they cannot separate true zero demand from stockouts (relevant: even the M5 "zeros" are partly censored) — [FreshRetailNet-50K, arXiv 2025](https://arxiv.org/html/2505.16319v1) [ACADEMIC, preprint]
- **Demand classification (Syntetos, Boylan & Croston 2005, JORS 56(5):495-503):** ADI (average inter-demand interval) cut-off 1.32 and CV^2 of non-zero demand sizes cut-off 0.49 -> smooth (ADI < 1.32, CV^2 < 0.49), erratic (ADI < 1.32, CV^2 >= 0.49), intermittent (ADI >= 1.32, CV^2 < 0.49), lumpy (ADI >= 1.32, CV^2 >= 0.49) — [Salford repository: On the categorization of demand patterns](https://salford-repository.worktribe.com/output/1474812/on-the-categorization-of-demand-patterns); cut-offs as reported in [Ramaekers, JAOR](https://documentserver.uhasselt.be/bitstream/1942/17729/1/JAOR_v6_n2_Ramaekers.pdf) [ACADEMIC]
- Croston's method (separately smooths non-zero demand size and interval) is biased; Syntetos & Boylan proposed the approximately unbiased SBA correction; SBA is recommended for the intermittent and lumpy cells with diminishing benefit on smooth data — [search summary of Syntetos & Boylan literature; Ramaekers JAOR](https://documentserver.uhasselt.be/bitstream/1942/17729/1/JAOR_v6_n2_Ramaekers.pdf); [MetricGate (secondary)](https://metricgate.com/docs/intermittent-demand-syntetos/) [ACADEMIC + secondary]
- **TSB (Teunter, Syntetos & Babai, EJOR 2011):** smooths the demand probability every period (instead of the interval), so the forecast decays after zero-demand periods, making it suitable for obsolescence (items that stop selling); original evaluation was by simulation — [EJOR 2011, doi 10.1016/j.ejor.2011.05.018](https://dx.doi.org/10.1016/j.ejor.2011.05.018) [ACADEMIC]
- Babai, Syntetos & Teunter (2014, IJPE) empirically compared Croston, SBA, SY and TSB on real data with attention to obsolescence risk — [Cardiff ORCA record](https://orca.cardiff.ac.uk/id/eprint/73482/) [ACADEMIC] (results not retrieved; see Gaps)
- Brazilian calendar peaks: CNC classifies Dia das Mães as the second most important retail date after Natal; CNC projected R$ 14.47 bn of Dia das Mães sales in 2026 — [Diário do Comércio](https://diariodocomercio.com.br/economia/dia-maes-deve-movimentar-r-144-bilhoes-2026/) [INDEPENDENT-INDUSTRY, trade confederation]

### Inferences
- **Method selection for Jett (per product, recalculated weekly):**
  - < 4 sale events ever or < 8 weeks of life -> "produto novo": no statistical forecast; use owner-entered expected weekly sales or the average of sibling products in the same category/price band, and show a "sem histórico" badge instead of a depletion date.
  - smooth/erratic (ADI < 1.32) -> simple exponential smoothing on weekly sales (alpha ~ 0.1-0.3) or the existing 30-day moving average; both are acceptable, ES reacts better to trend.
  - intermittent/lumpy (ADI >= 1.32), which will be the majority of SKUs in a small shop -> SBA (alpha 0.05-0.2) for demand rate; TSB if the product may be dying out (it naturally lowers the forecast during long zero runs, aligning with "encalhado" detection).
  - The 30-day velocity Jett already computes is a reasonable baseline for smooth items, but for intermittent items a 30-day window is noisy; a 90-day window or SBA is more stable.
- **History needed:** classification needs at least a handful of demand occurrences (ADI/CV^2 computed on < 5 non-zero periods is unreliable); seasonal models need at least 1-2 full years per season, which small shops rarely have. Hence: no per-SKU seasonal model; instead apply category-level or shop-level seasonal uplift factors.
- **Seasonality (Brazil):** apply a multiplier to velocity in the N weeks before known dates (Dia das Mães in May, Dia dos Namorados in June, Dia dos Pais in August, Dia das Crianças in October, Black Friday in late November, Natal in December, volta às aulas in January-February). Derive the multiplier from the shop's own last-year same-period ratio when available; otherwise ask the owner ("esta categoria vende mais no Natal?") and default to no uplift rather than inventing one. Alert lead time before the date should be lead time + 2-3 weeks.
- **Promotions:** flag promo-period sales and exclude or down-weight them when computing baseline velocity; otherwise post-promo forecasts are inflated.
- **Variants (size/color):** forecast at product (parent) level, where there is enough data, then split to variants by their historical share (or a default size curve), and alert on variant stockout as "grade quebrada" (broken size run). Standard top-down practice; not verified with a specific source here.
- **ML/AI:** not worth it as a per-shop forecasting engine at Jett's scale; the M5 gains came from cross-learning across tens of thousands of series with price/calendar/event covariates. A realistic AI role is explanation (why the alert fired), anomaly flags, and possibly pooled cross-shop models later. Simple ES/SBA with good rules is the defensible default.

### Gaps
- The M5 full text could not be read, so the commonly cited figures (winning LightGBM solutions roughly 20%+ better than the best statistical benchmark on WRMSSE; Croston/SBA/TSB benchmark rankings; gains smallest at product-store level) are NOT verified here. Treat as recalled, not sourced.
- Babai et al. (2014) findings on which of SBA vs TSB is more accurate on real data were not retrieved (page returned 403).
- No academic source found specific to small/micro retailers' forecasting accuracy; evidence is extrapolated from Walmart (M5) and spare-parts intermittent-demand literature.
- No source found for typical seasonal uplift by category in Brazilian small retail (e.g. how much cosmetics rise before Dia das Mães).
- No sourced guidance on new-product (cold-start) forecasting for small shops; recommendation above is an inference.

---

## 3. Stockout ("ruptura"): frequency and cost; overstock and dead-stock costs

### Takeaway
Out-of-stocks run at roughly 8% of items worldwide (ECR/GMA 2002, still widely cited) and about 11-14% in Brazilian supermarkets (Neogrid index, 2024-2025). When the product is missing, a large share of shoppers buy elsewhere or switch brand (Brazilian surveys: about 24-43% go to another store, 20-37% switch brand, ~21% give up), so the retailer, not the brand, bears most of the loss. Global "inventory distortion" (OOS + overstock) is estimated by IHL at about USD 1.7-1.8 trillion/year, roughly two-thirds from out-of-stocks.

### Cited Findings
- **Global OOS rate:** Corsten & Gruen (2003), based on the 2002 GMA/FMI/ECR worldwide study, report retail out-of-stock rates "stubbornly lodged at about 8%" — [Corsten & Gruen, IJRDM 2003 (Emerald)](https://www.emeraldinsight.com/doi/abs/10.1108/09590550310507731) [ACADEMIC / INDEPENDENT-INDUSTRY]; original report: [Gruen, Corsten & Bharadwaj 2002, GMA](https://www.supplychain247.com/images/pdfs/GMA_2002_Worldwide_OOS_Study.pdf)
- Sales lost due to OOS in that study: 3.9% globally, 3.8% US, 3.7% Europe (as cited by a 2017 Brazilian paper) — [Redalyc paper citing Gruen et al.](https://www.redalyc.org/pdf/947/94756009002.pdf) [ACADEMIC, secondary citation]
- **Brazil - Neogrid Índice de Ruptura (supermarkets):** January 2025 13.7%; April 2025 12.0%; September 2025 11.9%; October 2025 11.0% (lowest of the year); December 2025 11.4%; average about 11.2% through November 2025 vs 12.6% a year earlier — [Giro News: menor patamar de 2025](https://gironews.com/supermercado/indice-de-ruptura-da-neogrid-atinge-o-menor-patamar-de-2025/); [Mercado & Consumo, Oct 2025](https://mercadoeconsumo.com.br/28/10/2025/supermercados/falta-de-produtos-nos-supermercados-cai-para-119-e-atinge-menor-nivel-desde-abril/); [Giro News: ruptura sobe em dezembro](https://gironews.com/supermercado/ruptura-sobe-em-dezembro-aponta-neogrid/); [O Povo interview with Neogrid](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html) [VENDOR - Neogrid sells supply-chain software, but the index is a long-running panel]. A 2024 average of 13.9% is also reported — [Mercado & Consumo, Apr 2024](https://mercadoeconsumo.com.br/08/04/2024/noticias-varejo/tres-em-cada-10-consumidores-procuram-em-outra-loja-quando-nao-encontram-os-produtos-desejados/). Neogrid's executive says the usual average is ~13% and a single-digit rate is "healthy" — [O Povo](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html)
- **Brazilian shopper reaction (Neogrid + Opinion Box, Dec 2023):** 33% look for the item in another store, 37% buy another brand — [Mercado & Consumo](https://mercadoeconsumo.com.br/08/04/2024/noticias-varejo/tres-em-cada-10-consumidores-procuram-em-outra-loja-quando-nao-encontram-os-produtos-desejados/) [VENDOR survey]
- **"O Novo Carrinho do Brasileiro" (Neogrid + Opinion Box, published 2026):** 72% at least sometimes don't find the brand they intended; of those, 43% look for it elsewhere, 34% immediately buy another option; for advertised promotions found out of stock (80% experienced it): 24% go to another store/channel, 20% buy a competing brand, 21% give up the purchase. Sample size not reported — [Giro News](https://gironews.com/negocios/falta-de-produtos-faz-consumidores-mudarem-para-concorrentes-aponta-neogrid/) [VENDOR survey]
- **IHL Group inventory distortion:** 2023 projection USD 1.77 trillion (out-of-stocks ~USD 1.2 tn, overstocks USD 562 bn) — [Retail TouchPoints](https://www.retailtouchpoints.com/features/industry-insights/ihl-study-inventory-distortion-will-cost-retailers-1-77-trillion-in-2023); 2024 about USD 1.7 tn (OOS USD 1.2 tn, overstock USD 554 bn) — [IHL Services](https://ihlservices.com/?p=38143); later study USD 1.73 tn/year = 6.5% of global retail sales — [BRC associate insight](https://brc.org.uk/news-and-events/news/associate-insight/2025/fixing-inventory-distortion-who-s-winning-who-s-failing-what-s-working/) [VENDOR-SPONSORED analyst estimates; IHL studies are typically co-published with solution vendors, e.g. Blue Yonder, Board, Zebra]
- **Overstock / tied capital in Brazil:** about R$ 6 bn (6% of supermarket stock) tied up in low-turnover items at start of 2026; average coverage 36 days vs a 23-day benchmark; fast movers could work with ~12 days but often hold more than double; Neogrid claims 81% of retail ROI is explained by stock turn speed and each extra turn raises return ~10% — [O Povo / Neogrid](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html) [VENDOR claim]
- **Holding (carrying) cost:** the common rule of thumb is 20-30% of average inventory value per year, but Wikipedia flags it "citation needed"; ranges of 15-30% (QuickBooks) and 12-35% (MRPeasy) are quoted; Finale warns that applying a flat percentage "can be dangerously inaccurate" — [Wikipedia: Carrying cost](https://www.wikipedia.org/wiki/Holding_Cost); [QuickBooks](https://quickbooks.intuit.com/r/midsize-business/carrying-costs); [MRPeasy](https://www.mrpeasy.com/blog/carrying-cost); [Finale Inventory](https://www.finaleinventory.com/?p=13076) [RULE-OF-THUMB]

### Inferences
- For a Brazilian small shop, the cost of carrying is likely at the high end of the range because the opportunity cost of cash (Selic-linked credit, working capital loans) is high; a default of ~25-30%/year (i.e. ~2-2.5% per month) is a defensible display value for "custo de manter parado", editable by the owner.
- Messaging to the owner: a stockout is mostly a retailer loss (shopper goes to another store about a third of the time) and a promo stockout is worse (one in five gives up). Overstock is a slower but compounding loss (cash + ~2%/month + markdown risk).
- Supermarket figures (11-14% ruptura) are the only Brazilian benchmark found; small specialty shops (fashion, pet, cosmetics) likely differ, so present it as "referência de supermercados".

### Gaps
- The exact consumer-response split of the 2002 worldwide study (commonly quoted as roughly 31% buy at another store, 26% substitute another brand, 19% substitute same brand, 15% delay, 9% don't buy) could not be verified from the PDF in this session.
- An ECR Brasil / ABRAS / Nielsen study reporting about 8 in 100 items unavailable was mentioned in Brazilian trade press, but the source page and year were not confirmed.
- No Brazil-specific ruptura data found for small, non-food retail (fashion, pet, cosmetics, electronics).
- No independent (non-vendor) Brazilian estimate of carrying cost %.

---

## 4. Dead / slow-moving stock: definitions and thresholds by category

### Takeaway
There is no standard threshold: practitioner sources put "slow-moving" at about 90-180 days unsold and "dead" at 180+ days (or 90+ in some vendors), with shorter windows for fashion (~60 days) and grocery (~30 days) and longer for furniture/industrial (180 days to 12 months). Jett's defaults (30 days without sale, 90-day lot age, 180-day coverage) are within these ranges but should vary by category.

### Cited Findings
- Slow-moving stock is typically unsold for 90-180+ days depending on industry; fashion retailers may flag items after 60 days, grocery after ~30 days, furniture after 180+ days, industrial suppliers use 12-month windows; dead stock cut-offs vary (180 days in one source, 90+ in a vendor blog); slow-moving items still have demand at a low pace, while dead stock no longer has market value; slow movers typically show turnover below 4-6x per year — [Red Stag Fulfillment](https://redstagfulfillment.com/the-slow-moving-inventory-dilemma/); [Shopify: slow-moving inventory](https://www.shopify.com/blog/slow-moving-inventory); [NetSuite](https://www.netsuite.com/portal/resource/articles/inventory-management/slow-moving-inventory.shtml); [Mecalux](https://mecalux.com/blog/slow-moving-inventory); [Tally glossary](https://tallysolutions.com/glossary/slow-moving-inventory/) [RULE-OF-THUMB / VENDOR]
- Electronics example: wired earphones with no sales for 90 days classed as slow-moving when demand shifted to wireless (obsolescence driver); cosmetics example: expired skincare that cannot legally be sold (expiry is a separate trigger from velocity) — same vendor sources above [RULE-OF-THUMB]
- TSB forecasting explicitly targets obsolescence: forecast decays after periods of zero demand — [Teunter, Syntetos & Babai, EJOR 2011](https://dx.doi.org/10.1016/j.ejor.2011.05.018) [ACADEMIC]

### Inferences
- **Use three complementary signals (Jett already has the first three):**
  1. Days since last sale (recency) relative to the product's own normal interval: flag when `days_without_sale > max(category_default, 3 x ADI_days)`. A fixed 30 days wrongly flags naturally slow items (e.g. a premium item that sells once a month) and misses fast items that suddenly stopped (a 3-day item at 15 days without sale is already a problem).
  2. Lot / stock age (aging): oldest unit in stock > threshold (Jett: 90 days).
  3. Excess coverage: `stock / velocity > threshold` (Jett: 180 days) -> "excesso", even if it still sells.
  4. Sell-through for seasonal/fashion lots: `units sold / units received` since receipt; e.g. < 40-50% after 8 weeks -> markdown candidate (threshold is an inference; no benchmark found).
- **Suggested category defaults (inference from the ranges above, editable):**
  | Category | "Parado" (days w/o sale) | "Encalhado" (age / coverage) | Notes |
  |---|---|---|---|
  | Fashion / shoes | 30 | 60-90 days age, or sell-through < 50% at 8 weeks | season-driven, markdown fast |
  | Cosmetics / perfumery | 45 | 120 days age; expiry trigger dominates | FEFO, validade |
  | Pet (food/accessories) | 30 food / 60 accessories | 90 / 180 | food has expiry |
  | Electronics / accessories | 45 | 90-120 days (obsolescence) | model changes |
  | Food / grocery | 14-30 | expiry-based | FEFO first |
  | Home / furniture / gifts | 60-90 | 180 days | slow by nature |
- Show the shopkeeper money, not just days: "R$ X parado há Y dias, custa ~R$ Z/mês" (using the carrying-cost % above).

### Gaps
- No independent, audited sell-through or aging benchmarks by retail category were found; all thresholds are vendor or practitioner rules of thumb.
- No Brazil-specific definitions of "encalhado" by category found (Neogrid's "baixo giro" has no day threshold).

---

## 5. ABC / ABC-XYZ, turnover, GMROI, sell-through: which metrics are understandable for small owners

### Takeaway
ABC (by revenue or margin contribution) plus a simple XYZ/intermittency label maps directly onto service levels and alert priority; turnover (or its inverse, days of cover) and sell-through are the most intuitive for small owners; GMROI is useful but harder to explain. Neogrid's claim that stock-turn speed explains most retail ROI is a vendor claim.

### Cited Findings
- Slow movers typically show turnover below 4-6x per year (rule of thumb, varies by industry); higher days-of-inventory means slower velocity — [Shopify/NetSuite/Red Stag vendor sources](https://www.netsuite.com/portal/resource/articles/inventory-management/slow-moving-inventory.shtml) [RULE-OF-THUMB]
- Neogrid: 81% of retail ROI explained by speed of stock turning into sales; each additional turn could raise return by ~10%; supermarket average coverage 36 days vs 23-day benchmark — [O Povo / Neogrid](https://www.opovo.com.br/noticias/economia/2026/01/12/christiane-cruz-da-neogrid-supermercados-tem-rs-6-bilhoes-imobilizados-em-itens-de-baixo-giro.html) [VENDOR]
- The ADI/CV^2 demand classification (smooth/erratic/intermittent/lumpy) is the academically grounded equivalent of an XYZ variability axis — [Syntetos, Boylan & Croston 2005](https://salford-repository.worktribe.com/output/1474812/on-the-categorization-of-demand-patterns) [ACADEMIC]

### Inferences
- **Metrics to show (plain-language):** "dias de estoque" (coverage), "vai acabar em" (depletion date), "giro" per year (`COGS 12m / average stock at cost`), "% vendido do lote" (sell-through), and "Curva ABC" (A = products making ~80% of revenue/gross margin, B next ~15%, C last ~5%; standard Pareto split).
- Use ABC to rank alerts (an A-item stockout first) and set service level (A 95%, B 90%, C 85%); use the ADI class to choose the forecast method and to avoid "parado" false alarms on naturally intermittent items.
- GMROI (`gross margin / average inventory at cost`) can be shown as "cada R$ 1 em estoque gerou R$ X de lucro bruto" for advanced users; keep it secondary.

### Gaps
- No study found testing which inventory metrics small-shop owners understand or act on; recommendations above are design inferences.
- No independent GMROI benchmarks by category found in this session.

---

## 6. Lost-sales bias (zero stock -> zero sales -> underestimated velocity)

### Takeaway
Sales recorded while stock was zero are censored demand, not true demand; forecasts trained on them systematically underestimate demand and create a vicious cycle of under-ordering. The practical fix for a small-shop system is to exclude (or impute) stockout days when computing velocity; academic methods (Tobit models, distribution-based estimation, matrix completion) exist but need more data.

### Cited Findings
- Stockouts censor demand (example: strawberries out at 11 AM record 100 units sold vs 200 demanded); models trained on such data keep underestimating demand; FreshRetailNet-50K replaces sales with estimated demand during stockout periods — [FreshRetailNet-50K, arXiv 2025](https://arxiv.org/html/2505.16319v1) [ACADEMIC, preprint]
- The lost-sales literature treats sales as demand constrained by stock and proposes Tobit exponential smoothing / Tobit Kalman filters to forecast under lost sales — [Tobit exponential smoothing with temporal aggregation, arXiv 2024](https://arxiv.org/html/2409.05412v1) [ACADEMIC, preprint]
- Classic approaches (Nahmias 1994; Conrad 1976) estimate demand distributions from censored sales and work well only if the right distribution is chosen — [Lancaster STOR-i summary](https://lancaster.ac.uk/stor-i-student-sites/tessa-wilkie/?p=183) [ACADEMIC, secondary]
- Matrix-completion approach estimating true demand across stores/periods from censored sales (SIGMETRICS 2017) — [Amjad et al., MIT IDSS](https://idssretail2018.mit.edu/wp-content/uploads/sites/22/2017/04/Muhammad_Amjad.pdf) [ACADEMIC]
- Managers themselves show a "censorship bias": their demand beliefs skew low when lost sales are unrecorded — [Duke Scholars](https://scholars.duke.edu/publication/1175830) [ACADEMIC]
- Stockouts push customers to substitutes, inflating substitutes' observed sales; unconstrained demand estimation may need to model substitution — [Subramanian & Harsha (IBM)](https://www.mit.edu/people/pavithra/papers/DemandEstimation_SubramanianHarsha_2019.pdf); [Bai, IJISSCM 2019](https://ideas.repec.org/a/igg/jisscm/v12y2019i1p51-65.html) [ACADEMIC]

### Inferences
- **Jett correction (simple, recommended):** `velocity = units_sold_on_in_stock_days / number_of_in_stock_days` over the window (e.g. last 30 or 90 days), where an "in-stock day" is a day that started with stock > 0. Require a minimum (e.g. >= 7 in-stock days) or fall back to a longer window. This needs a daily stock snapshot or reconstruction from movements (entries/sales), which Jett can derive from its stock ledger.
- Also treat days with very low stock (e.g. only 1 unit of a multi-size item, or broken size run) as partially censored; at minimum flag them.
- Show the owner an estimated "venda perdida" (`velocity x stockout days x price`), which makes stockouts tangible.
- Optionally capture explicit lost demand: a "cliente pediu e não tinha" button at POS / site chat, which directly measures censored demand (cheap and highly informative for small shops).
- Substitution: if variant A is out and variant B's sales spike, do not raise B's baseline permanently; use pre-stockout velocity for B.

### Gaps
- No source quantifying how much the simple "in-stock days only" correction improves forecast accuracy vs. Tobit-type methods on small-retail data.
- No published practice of Brazilian small-retail ERPs (Bling, Tiny, etc.) on this correction was researched.

---

## 7. Perishables: lot/expiry (validade) and FEFO alerts

### Takeaway
Expiry is a separate trigger from velocity: an item can be selling fine and still expire. The standard rule is FEFO (first-expired, first-out) picking plus an alert when projected sales before expiry are lower than stock on hand. Source coverage in this session was thin; recommendations below are mainly inference.

### Cited Findings
- Expired products (e.g. skincare) cannot legally be sold, making expiry a distinct cause of unsaleable stock separate from slow movement — [Shopify: dead stock](https://www.shopify.com/blog/slow-moving-inventory) [RULE-OF-THUMB]
- Fresh retail is a key case of censored demand (stockouts within the day) — [FreshRetailNet-50K](https://arxiv.org/html/2505.16319v1) [ACADEMIC, preprint]

### Inferences
- **FEFO alert rule (per lot):** `projected_sales_until_expiry = velocity x days_to_expiry`; if `lot_quantity > projected_sales_until_expiry`, alert "risco de vencer: ~N unidades" with days remaining; escalate at 30/15/7 days (or category-specific windows, e.g. food shorter, cosmetics longer).
- Sell older-expiry lots first (FEFO), and when ordering perishables cap order quantity at `velocity x (shelf_life_remaining_on_receipt - safety margin)`, overriding the reorder-point quantity.
- Combine with dead-stock logic: a perishable lot that is both "parado" and near expiry is the top-priority markdown/promotion candidate.

### Gaps
- No academic or regulatory (ANVISA) sources on FEFO practice or minimum remaining shelf-life for Brazilian small retail were retrieved in this session.
- No data found on expiry-loss rates (perdas por validade) for small Brazilian shops; ABRAS "Avaliação de Perdas" studies would be the reference but were not accessed.
