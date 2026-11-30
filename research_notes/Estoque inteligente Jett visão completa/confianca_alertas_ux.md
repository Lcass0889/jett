# Trust, alerts and UX for Jett's smart inventory (alerts and recommendations a small-shop owner trusts, acts on, and is not annoyed by)

Scope: design principles with evidence for Jett's "estoque inteligente". It warns before products run out ("vai acabar") and flags stuck products ("produto parado/empacado"). Alerts go to the shop team through the dashboard, notifications and a daily summary email; WhatsApp is the main business channel in Brazil. Nothing is sent to customers without approval and Jett never contacts suppliers.

Evidence labels used below: **[STRONG]** = controlled experiment, large field dataset, or systematic review. **[MODERATE]** = single lab study or field study with caveats. **[PRACTITIONER]** = vendor docs, industry guides, opinion. **[VENDOR CLAIM]** = marketing, not independently verified.

---

## 1. Trust in algorithms: algorithm aversion, judgmental adjustment, explanations, automation bias. What it means for "comprar X unidades" / "produto empacado"

### Takeaway
People drop imperfect algorithms after seeing them err, but keep using them, and do better, when they can adjust the output even a little. Real-world forecast adjustments help when large and well-informed and hurt when small or optimistic. Explanations raise acceptance whether or not the advice is right. So Jett should present suggestions as editable starting points with a short numeric "why", and should guard against both blind acceptance and small, noisy tweaks.

### Cited Findings
- **[STRONG]** Algorithm aversion: "although evidence-based algorithms consistently outperform human forecasters, people often fail to use them after learning that they are imperfect". This is the phenomenon Dietvorst et al. named in 2015 and build on in 2018. — [Dietvorst, Simmons & Massey 2018, Management Science 64(3):1155–1170 (abstract via IDEAS/RePEc)](https://ideas.repec.org/a/inm/ormnsc/v64y2018i3p1155-1170.html)
- **[STRONG]** Across three studies, participants were "considerably more likely to choose to use an imperfect algorithm when they could modify its forecasts, and they performed better as a result". Giving people "some control—even a slight amount" reduces aversion. The title says "Even Slightly", so the effect holds when modification is restricted. — [Dietvorst et al. 2018, Wharton PDF](https://marketing.wharton.upenn.edu/wp-content/uploads/2020/07/Dietvorst-Overcoming-Algorithm-Aversion.pdf); [Penn repository](https://repository.upenn.edu/entities/publication/efa4aa48-17e3-4606-a105-2adcec3885ed/full)
- **[STRONG, field data]** Fildes, Goodwin, Lawrence & Nikolopoulos (2009) analysed >60,000 forecasts and outcomes from four supply-chain companies:
  - In three of the four companies, judgmental adjustments improved accuracy on average.
  - **Larger adjustments tended to improve accuracy; smaller adjustments often damaged it.**
  - **Upward (positive) adjustments were much less likely to improve accuracy than downward ones** and were more often made in the wrong direction, which the authors read as optimism bias.
  — [Fildes et al. 2009, IJF 25(1):3–23 (Lancaster eprint)](https://eprints.lancs.ac.uk/id/eprint/45487/); [EconPapers](https://econpapers.repec.org/RePEc:eee:intfor:v:25:y:2009:i:1:p:3-23)
- **[STRONG, CHI experiment]** Bansal et al. (CHI 2021): explanations "increased the chance that humans will accept the AI's recommendation, regardless of its correctness". State-of-the-art explanations did not beat **simply displaying the AI's confidence**. The authors call for explanations that build *appropriate* trust rather than higher acceptance. — [Bansal et al. 2021, arXiv 2006.14779](https://arxiv.org/abs/2006.14779); [UW PDF](https://aiweb.cs.washington.edu/ai/pubs/bansal-chi21.pdf)
- **[MODERATE]** Yeomans, Shah, Mullainathan & Kleinberg (JBDM 2019): people are less willing to accept recommenders when they don't feel they understand how they work, and machine recommendations felt more "inscrutable" than human ones. The practical takeaway HBS draws: briefly explaining where a recommendation comes from ("because you chose X") may build trust. — [Princeton record](https://collaborate.princeton.edu/en/publications/making-sense-of-recommendations/); [HBS Working Knowledge summary](https://hbswk.hbs.edu/item/it-s-no-joke-ai-beats-humans-at-making-you-laugh)
- **[STRONG, review]** Automation bias: with imperfect decision aids, users make both **omission errors** (missing problems the system didn't flag) and **commission errors** (following wrong advice). Complacency and automation bias are overlapping attention-related phenomena. — [Parasuraman & Manzey 2010, Human Factors (PubMed)](https://pubmed.ncbi.nlm.nih.gov/21077562/)
- **[STRONG, systematic review]** In clinical decision support, automation bias shows up as commission and omission errors. A meta-analysis summary reports that *incorrect* decision support raised the risk of commission errors by 26% compared with no support. — [Goddard et al., JAMIA systematic review (PMC3240751)](https://pmc.ncbi.nlm.nih.gov/articles/PMC3240751)
- **[MODERATE]** In a process-control experiment, "automation wrong" hurt accuracy much more than "automation gone". A wrong suggestion does more damage than no suggestion. — [Complacency and Automation Bias in the Use of Imperfect Automation, 2015 (PubMed)](https://pubmed.ncbi.nlm.nih.gov/25886768/)

### Inferences (applied to Jett)
- **Treat "Comprar X unidades" as an editable default.** Pre-fill the quantity and let the owner change it with a stepper or field before it goes onto their own shopping list (Jett never contacts suppliers). Following Dietvorst 2018, even a bounded edit (for example ±50%, or "a bit more / a bit less") should keep people using the suggestion.
- **Discourage tiny tweaks; ask for a reason on big ones.** Fildes 2009 suggests small adjustments add noise and upward adjustments carry optimism bias. Two concrete options:
  - Round quantities to sensible packs, so a 23→25 tweak isn't tempting.
  - For a large upward change, ask an optional one-tap reason: "promoção", "data comemorativa", "cliente encomendou". That captures the information the model lacks, which is what made large adjustments useful in Fildes' data.
- **Show a confidence level, not just a story.** Bansal suggests a confidence display does about as well as fancy explanations and helps calibrate trust. Jett can use a simple label ("previsão firme" / "previsão incerta – poucos dados") next to the number.
- **Be careful with "produto empacado".** A wrong "stuck" flag can lead to a needless discount or a removed listing (a commission error). Frame it as an observation with evidence ("0 vendas em 45 dias; R$ 1.240 parados") plus optional actions, never an automatic action. Jett's rule of no customer contact without approval already acts as a safeguard.
- **Name the limits up front** ("Jett não sabe de promoções que você planejou"). This invites the kind of large, informed adjustment that helps (Fildes) and counters complacency (Parasuraman & Manzey).

### Gaps
- I did not verify the exact Dietvorst 2018 modification limits (I recall ±2/5/10 percentiles, but did not confirm it in a source). Check the PDF before citing numbers.
- I did not fetch Dietvorst, Simmons & Massey 2015 (JEP: General) or Logg et al. 2019 ("algorithm appreciation", OBHDP) directly, so they are not cited here. The 2015 paper is referenced only through the 2018 abstract.
- I found no study specific to small-retail owners (as opposed to lab participants or corporate planners) on algorithm aversion.

---

## 2. Inventory decision support: behavioural operations (newsvendor), human overrides of replenishment suggestions, and whether overrides help

### Takeaway
Humans ordering stock show systematic biases: pull-to-center, and demand chasing after recent sales. Store managers do override automated orders, sometimes usefully, because they know things the system doesn't (handling workload, shelf presentation). After a stockout, though, they tend to cut orders, which causes more stockouts. Jett should capture the useful overrides and push back on the known harmful pattern.

### Cited Findings
- **[STRONG, lab]** Newsvendor "pull-to-center": facing uncertain demand, subjects order between the profit-maximizing quantity and mean demand. They under-order high-margin items and over-order low-margin items relative to optimal. — [Schweitzer & Cachon 2000, Management Science 46(3):404–420 (Wharton PDF)](https://faculty.wharton.upenn.edu/wp-content/uploads/2012/04/Cachon_schweitzer_ms.pdf)
- **[MODERATE]** Bolton & Katok (2008, M&SOM 10(3):519–538) studied learning with experience and feedback; secondary sources report the bias persists under various feedback conditions. — [INFORMS references listing](https://pubsonline.informs.org/doi/references/10.1287/msom.1080.0228)
- **[MODERATE, conflicting]** A later M&SOM study found the pull-to-center effect is "substantially reduced, if not eliminated, with sufficient experience". Repeated feedback on the same decision drives the improvement. This partly conflicts with the Bolton & Katok persistence finding. — [Experience Minimizes the Pull-to-Center Effect, M&SOM (msom.2021.0439)](https://pubsonline.informs.org/doi/full/10.1287/msom.2021.0439)
- **[STRONG, field]** Van Donselaar, Gaur, van Woensel, Broekmeulen & Fransoo (2010) studied 19,417 item-store combinations in 5 stores:
  - Store managers consistently modify automated order advice, advancing orders from peak to non-peak days.
  - Deviations are explained by case-pack size relative to demand, shelf space, variety, demand uncertainty and seasonality.
  - Managers "improve upon the automated replenishment system by incorporating two ignored factors: in-store handling costs and sales improvement potential through better in-stock".
  - A heuristic that mimics this behaviour beat the managers themselves, giving a more balanced workload at similar days of inventory.
  — [Management Science 56(5):766–784 (IDEAS)](https://ideas.repec.org/a/inm/ormnsc/v56y2010i5p766-784.html); [INFORMS](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.1090.1141)
- **[STRONG, field]** Özdemir & Tenhiälä (M&SOM, "Discretion in Automated Supermarket Replenishment: Censorship Bias and Self-Inflicted Stockouts") used perishables data from a supermarket chain:
  - **After a stockout, managers are more likely to deviate downward** (censorship bias: lost sales go unseen, so demand looks lower than it was).
  - Anchoring predicts downward deviations more strongly, but censorship bias is more harmful, because it raises the chance of a new stockout.
  - **Blocking the downward deviations prone to censorship bias reduced self-inflicted stockouts at reasonable inventory cost.**
  — [INFORMS abstract](https://pubsonline.informs.org/doi/10.1287/msom.2023.0426); [supplement (authors)](https://pubsonline.informs.org/doi/suppl/10.1287/msom.2023.0426)
- **[MODERATE, lab]** Tong, Feiler & Larrick (2018, POM): having participants record their own estimate of each demand realization significantly reduced downward bias under censored demand and led to higher orders. — [IDEAS listing, POM 27(4):624–643](https://ideas.repec.org/a/bla/popmgt/v27y2018i4p624-643.html)

### Inferences (applied to Jett)
- **Overrides carry knowledge the model lacks; capture them.** Ask "Por quê?" with 3–4 chips when the owner edits a quantity, and use the answers as features: pack size, shelf space, an upcoming promotion, a single big customer order. This mirrors van Donselaar's finding that managers added handling-cost and in-stock factors the system ignored.
- **Account for censored demand.** When an item hit zero, Jett's demand estimate should treat sales during the stockout as censored, not zero. The UI should say so: "Esgotou por 6 dias; a venda real provavelmente foi maior que a registrada." If the owner lowers the quantity right after a stockout, show a gentle counter-nudge: "Da última vez esgotou — reduzir pode faltar de novo." Don't hard-block, because Jett is advisory.
- **Counter pull-to-center with margin-aware framing.** For high-margin fast movers, show the cost of running out ("cada dia sem estoque ≈ R$ 380 em vendas perdidas"). For low-margin slow items, show the money tied up. This makes the asymmetric trade-off visible.
- **Close the loop on outcomes.** The experience paper says feedback on repeated decisions reduces bias, so show a short retrospective: "Você pediu 30 (sugestão: 40). Esgotou em 18 dias." Use neutral wording, never "você errou".

### Gaps
- I did not retrieve Kremer et al.'s work on demand chasing or forecast/inventory biases. It is not cited.
- The censorship-bias study covers perishables in a supermarket. I found no evidence on non-perishable small-shop SKUs (clothing, cosmetics), which may be the bulk of Jett's users.
- Van Donselaar's full regression details were not verified; I used the abstract only.

---

## 3. Alert fatigue and notification design: frequency, grouping, thresholds

### Takeaway
When most alerts aren't worth acting on, people ignore all of them: clinicians override 46–96% of medication alerts. The fixes with evidence are tiering by risk, tailoring alerts to role, and only alerting on actionable, user-visible "symptoms". For a non-urgent domain like shop stock, batching notifications into a few predictable times a day measurably improves attention and wellbeing.

### Cited Findings
- **[STRONG, systematic review]** Medication alert override rates: a review of 23 articles reports average override rates of **46.2%–96.2%**. — [JMIR Medical Informatics 2020, 8(7):e15653](https://medinform.jmir.org/2020/7/e15653/)
- **[STRONG, review]** Drug safety alerts are overridden in 49%–96% of cases. Of the hospitals that evaluated alert modifications, 5 of 6 reported a reduced alert rate. — [PMC7810441](https://pmc.ncbi.nlm.nih.gov/articles/PMC7810441)
- **[STRONG, systematic review]** Hussain, Reynolds & Zheng (JAMIA 2019) on interactive alert design:
  - The most common alternatives were tiering by risk, shortcuts for common corrections, requiring a reason to override, and tailoring to role (pharmacist vs prescriber).
  - Role tailoring was the most successful method for reducing alert fatigue.
  — [PMC6748819](https://pmc.ncbi.nlm.nih.gov/articles/PMC6748819); [AHRQ PSNet summary](https://psnet.ahrq.gov/node/48124/psn-pdf)
- **[STRONG, review of reviews]** Ray, Wilson & Hughes (2026): alert fatigue measurement is inconsistent across reviews; the most common metrics are quantity, override rate and acceptance rate. A high override rate alone is a weak fatigue signal; it points more clearly to fatigue when override rates are similar regardless of alert type. — [MetroHealth PDF](https://www.metrohealth.org/globalassets/metrohealth-documents/population-health-research-institute/ray-wilson-et-al-2026-alert-fatigue-systematic-review.pdf)
- **[MODERATE, review]** CDSS generate many alerts that are inappropriate for the workflow and interrupt it. — [SAGE Health Informatics J 2021](https://journals.sagepub.com/doi/10.1177/14604582211007536)
- **[PRACTITIONER, highly influential]** Google SRE:
  - Monitoring should separate "what's broken" (symptom) from "why" (cause).
  - Include cause information in symptom-based pages or dashboards, but avoid alerting directly on causes.
  - Pages should be "urgent, important, actionable, and real"; "Every page should be actionable; simply noting 'this paged again' is not an action."
  — [SRE Book ch. 6, Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/); [Google Cloud blog: why focus on symptoms](https://cloud.google.com/blog/topics/developers-practitioners/why-focus-symptoms-not-causes); [SRE Workbook ch. 4](https://sre.google/workbook/monitoring/)
- **[STRONG, randomized field experiment]** Fitz, Kushlev et al. (2019, n=237):
  - Notifications batched **three times a day (9am, 3pm, 9pm)** made people feel more attentive, more productive, less stressed and more in control.
  - **Hourly batching had few benefits.**
  - Batched participants felt more fear of missing out.
  - Effects were mediated by better subjective attention.
  - Caveats: self-report; the app is commercially linked to co-authors.
  — [Computers in Human Behavior 101:84–94 (author PDF)](https://static1.squarespace.com/static/57a40c19414fb54f51f8095f/t/614a55faa7b89e25f4e48ad1/1632261627146/2019+Fitz+Batching.pdf); [Duke Scholars](https://scholars.duke.edu/publication/1402953)
- **[PRACTITIONER]** NN/g distinguishes **action-required** notifications from **passive** (informational) ones and notes most pushes are passive. App push is more intrusive than email, so senders should be judicious. — [NN/g: push notification](https://www.nngroup.com/articles/push-notification/); [NN/g: transactional notifications](https://www.nngroup.com/articles/transactional-notifications/)
- **[PRACTITIONER, weak sourcing]** Industry sources say heavy push volume drives opt-outs: US users get >40 pushes/day, a majority turn them off permanently, and up to 60% of pushes are blocked. Underlying studies are not identified. — [Jotform](https://www.jotform.com/blog/push-notification-best-practices/); [MDN Push API best practices](https://developer.mozilla.org/docs/Web/API/Push_API/Best_Practices)
- **[PRACTITIONER, shipped product]** Square low-stock alerts:
  - Set per item (an alert quantity).
  - Shown as a yellow marker in the stock column.
  - Sent as an email **90 minutes after each location's closing time**, one email per location, so it works as a daily digest.
  - Community complaints: emails go only to the owner, don't always say which location is low, and sometimes stopped arriving.
  — [Square help: Create inventory alerts](https://squareup.com/help/article/8333-create-inventory-alerts); [Square Community: which location](https://community.squareup.com/t5/General-Discussion/Low-Stock-Alert-Email-Notifications-How-do-I-know-which-location/m-p/13204); [Square Community: alerts stopped](https://community.squareup.com/t5/Troubleshooting/Low-Stock-Alters-Emails-Stopped/m-p/782444)

### Inferences (applied to Jett)
- **Three tiers, three channels:**
  1. **Urgente** (will run out before a restock could arrive, i.e. days of cover < lead time, on a top seller): one push/WhatsApp-style notification, at most once per product per stockout episode.
  2. **Atenção** (runs out within ~2 lead times): goes only to the daily summary and the dashboard.
  3. **Informativo** (stuck products, overstock, trends): goes only to the dashboard and a weekly section of the summary.

  Stuck stock is never urgent, so it never pushes.
- **Alert on symptoms the owner cares about** ("vai acabar em ~5 dias", "R$ 2.300 parados há 60 dias"), not on model internals ("demanda subiu 18%"). Keep causes inside the alert detail, per the SRE guidance.
- **Every alert needs a one-tap action:** "Adicionar à lista de compras", "Criar promoção (rascunho)", "Adiar", "Não é relevante". No action means it isn't an alert; it's a dashboard metric.
- **Deduplicate and group.** One notification per batch ("3 produtos vão acabar esta semana"), not three. Don't repeat an unresolved alert every day; re-surface only if it got worse (moved up a tier).
- **Batch at fixed, predictable times** that fit shop rhythms. Fitz found 3×/day beat hourly. For Jett, one morning summary before opening plus an optional end-of-day item looks right; this is an inference, not a tested schedule. Square's "after closing" email is a shipped precedent.
- **Role tailoring was the best-evidenced fatigue fix in healthcare.** Route purchase alerts to whoever buys, and stuck-product and promotion ideas to the owner or marketer. Square's owner-only email is a known pain point to avoid.
- **Measure fatigue the right way.** Track dismiss/ignore rates *per alert type*. If every type is ignored at the same rate, that's fatigue; if one type is ignored, that type is miscalibrated (Ray et al. 2026).

### Gaps
- I did not retrieve Pielot et al.'s notification studies (e.g. the 24-hours-without-notifications study). They are not cited.
- I found no evidence on WhatsApp as an alert channel for business owners (open rates, fatigue, Meta template-message rules or costs). This needs separate research, including whether WhatsApp Business API template messages to the shop's own team are allowed and what they cost in Brazil.
- I found no published study on the optimal digest time for retail owners. The schedule above is an inference.
- I did not retrieve Linear or Stripe notification-settings docs, so they are not cited.

---

## 4. Explanation UX: showing "why" with numbers, uncertainty for non-experts, plain language

### Takeaway
Non-experts make better decisions and trust forecasts more when uncertainty is shown as simple numbers ("30% chance"), even without training in probability. Explanations should be short and numeric, and should help the user judge *when* to trust the suggestion, not just push acceptance.

### Cited Findings
- **[STRONG, experiments]** LeClerc & Joslyn (2015, Risk Analysis): adding a **probabilistic uncertainty estimate** to forecasts improved both compliance with warnings and decision quality. Slightly lowering the false-alarm rate did *not* significantly improve compliance. — [UW ResearchWorks (Joslyn lab)](https://digital.lib.washington.edu/researchworks/handle/1773/26360); [LeClerc paper PDF](https://www.stat.berkeley.edu/users/aldous/157/Papers/leclerk.pdf)
- **[MODERATE]** Numeric uncertainty estimates let users "better differentiate situations that do and do not require precautionary action while also increasing understanding and trust". Education level did not determine who benefited; one "did not have to understand probability theory". — [Joslyn, EMS 2021 abstract](https://meetingorganizer.copernicus.org/EMS2021/EMS2021-498.html); [UW ResearchWorks](https://digital.lib.washington.edu/researchworks/items/5005f5c9-f791-4882-84fd-5ec28581d181/full)
- **[MODERATE]** Forecast inaccuracy hurt trust, but **probabilistic forecasts attenuated the damage**: when an uncertain forecast misses, trust drops less (Burgeno & Joslyn 2020). Higher numeracy was linked to better decisions with numeric uncertainty (Grounds 2016 dissertation). — [UW ResearchWorks / Joslyn lab summary](https://digital.lib.washington.edu/researchworks/items/5005f5c9-f791-4882-84fd-5ec28581d181/full)
- **[STRONG]** Confidence display performed as well as complex AI explanations, and explanations raised acceptance regardless of correctness. — [Bansal et al. CHI 2021](https://arxiv.org/abs/2006.14779)
- **[PRACTITIONER / VENDOR]** Replenishment apps explain suggestions with a small set of drivers:
  - Proviand says "every suggestion explains itself: sales velocity, seasonality, supplier lead time, and safety stock".
  - Reorderly and Stockward show days of cover, demand and reorder point per SKU.
  — [Shopify App Store search results: Proviand](https://apps.shopify.com/proviand); [Reorderly](https://apps.shopify.com/reorderly-5); [Stockward](https://apps.shopify.com/stockward)

### Inferences (applied to Jett)
- **Use "days until it runs out" as the headline unit.** It is concrete and easy for non-experts. Show a range when the data is noisy: "acaba em 4–7 dias", not "acaba em 5,3 dias". The Joslyn evidence supports showing uncertainty; range format specifically is an inference, since their studies used probabilities.
- **Give a three-line "por quê" with numbers:**
  > "Vendeu 12 por semana nas últimas 4 semanas (↑ vs. 8 antes). Restam 9. O fornecedor costuma levar ~7 dias. → Sugestão: comprar 30 (cobre ~3 semanas)."

  Each number should be checkable against the shop's own sales screen, which helps trust without blind acceptance.
- **Use a confidence label tied to data volume** ("Baseado em 8 semanas de vendas" vs "Só 2 vendas até agora — estimativa fraca"). Per Burgeno & Joslyn, honest uncertainty cushions trust when Jett misses.
- **Plain Portuguese, shop vocabulary:** "vai acabar", "parado", "dinheiro parado no estoque", "cobertura". Avoid "safety stock", "WAPE" and "giro" unless explained. "Giro" is common in Brazilian retail but should be checked with users.
- **For stuck products**, state the evidence and the money: "Sem vendas há 52 dias · 14 unidades · R$ 980 parados". Offer actions as *options*: "rascunho de promoção (você aprova antes de enviar)", "mover para vitrine", "ignorar este produto".

### Gaps
- I did not retrieve studies comparing ranges, point estimates and verbal labels specifically for inventory or business forecasts (e.g. Kay et al. quantile dotplots, or "probability of stockout" vs "days of cover" framing).
- I found no evidence on numeracy levels among Brazilian small-shop owners.

---

## 5. Control: snooze, mute, thresholds, "this is wrong" feedback loops, avoiding nagging and dark patterns

### Takeaway
Control is the best-evidenced lever against algorithm aversion: modifiable output plus override with reason. Healthcare's fatigue fixes (tiering, override reasons, shortcuts) translate directly. Feedback should improve the model visibly, and the system must never nag, guilt or auto-act.

### Cited Findings
- **[STRONG]** The ability to modify an algorithm's output, even slightly, increases its use and improves performance. — [Dietvorst et al. 2018](https://marketing.wharton.upenn.edu/wp-content/uploads/2020/07/Dietvorst-Overcoming-Algorithm-Aversion.pdf)
- **[STRONG, review]** Alert design interventions studied include requiring an override reason, shortcuts for common corrections, and tiering. Role tailoring was most successful. — [Hussain et al. JAMIA 2019 (PMC6748819)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6748819)
- **[STRONG, field]** Some human deviations improve automated replenishment, because managers add ignored factors. Others, like downward cuts after a stockout, hurt, and blocking them reduced self-inflicted stockouts. — [van Donselaar et al. 2010](https://ideas.repec.org/a/inm/ormnsc/v56y2010i5p766-784.html); [Özdemir & Tenhiälä, M&SOM](https://pubsonline.informs.org/doi/10.1287/msom.2023.0426)
- **[PRACTITIONER, enterprise]** Oracle Inventory Planning Optimization lets users override order quantities and approve POs that didn't meet auto-approval rules. It resolves overstock alerts by adjusting settings such as days of supply or max safety stock. — [Oracle Resolve Alerts](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/25.2.301.0/ipoio/resolve-alerts.htm); [Oracle Inventory Optimization](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/25.1.101.0/ipoio/inventory-optimization.htm)
- **[PRACTITIONER]** In frePPLe, a manually entered forecast "overrides the computed value completely". That is a full-replace model, unlike a bounded adjustment. — [frePPLe inventory planning docs](https://frepple.com/docs/current/user-interface/plan-analysis/inventory-planning.php)
- **[PRACTITIONER]** Notifications that aren't compelling, personal and well-timed get ignored or disabled. — [NN/g push notification](https://www.nngroup.com/articles/push-notification/)

### Inferences (applied to Jett)
- **Per-alert controls, each one tap:**
  - "Adiar 3 dias / 1 semana / até chegar mercadoria".
  - "Parar de avisar sobre este produto" for seasonal, discontinued or made-to-order items.
  - "Isso está errado" with reason chips: "já comprei", "produto descontinuado", "vendo sob encomenda", "estoque no sistema está errado", "época fraca".

  Each reason should change model behaviour. "Já comprei" should prompt the owner to log incoming stock, since Jett doesn't contact suppliers.
- **Show the effect of feedback** ("Ok — não vamos mais sugerir compra deste item. Desfazer"). Feedback that visibly changes nothing teaches users to stop giving it; this is an inference, not a cited finding.
- **Simple global settings:** desired days of cover per category ("quero ter estoque para ~3 semanas"), plus "quantos dias sem venda = parado" (default by category, editable). Expose these as plain sentences, not parameters.
- **Avoid dark patterns and nagging:**
  - No red badges for informational items.
  - No guilt copy ("Você está perdendo dinheiro!").
  - No repeating an unchanged alert.
  - No pre-checked "send promotion to all customers".
  - No hiding the mute option.
  - Customer-facing actions (promo messages) are always drafts that need explicit approval, per Jett's product rule.
- **Soft guardrail, not a hard block.** For the known harmful pattern (cutting below the suggestion right after a stockout), Jett should warn, not prevent. It advises only, and Dietvorst's evidence says users need to feel in control.

### Gaps
- I found no experimental evidence on snooze or mute specifically, i.e. whether offering it reduces disengagement versus increasing missed critical alerts.
- I found no source quantifying how "this is wrong" feedback improves inventory forecast accuracy in SaaS products.
- I did not retrieve formal dark-pattern taxonomies (e.g. Gray et al., Mathur et al.).

---

## 6. Cold start: value on day 1 with little history; learning-period messaging; progressive disclosure

### Takeaway
Forecasts for new or no-history items are much less accurate. Vendor data shows ~82% vs ~29% monthly error, so day-1 value should come from rules that don't need history (current stock vs recent sales, days without sales), analog products, and category defaults. The UI should say plainly that it is in a learning period.

### Cited Findings
- **[VENDOR CLAIM]** Prediko reports typical monthly forecast error (WAPE) of **82% for new products vs 29% for steady sellers** in its own analysis. — [Prediko: demand forecasting for new products](https://www.prediko.io/forecasting-demand-planning/demand-forecasting-new-products)
- **[VENDOR CLAIM]** Prediko forecasts launches "based on similar products" until real sales come in. Setup includes lead times and replenishment rules. Its Shopify listing advertises "reorder with smart alerts & a dynamic buying table". — [Prediko Shopify listing](https://apps.shopify.com/prediko); [Prediko AI demand planning](https://prediko.io/product/ai-demand-planning)
- **[PRACTITIONER]** A consultant's guide says Inventory Planner (Sage) uses sales history for new launches, while Prediko uses similar-product forecasts. The guide is not neutral. — [Shero Commerce: Prediko integration](https://sherocommerce.com/pages/shopify-prediko-integration)
- **[PRACTITIONER]** A Shopify App Store review describes migrating to a new POS with no sales history in Shopify for Prediko to use. This is a real cold-start scenario. — [Prediko reviews](https://apps.shopify.com/reviews/2398486)
- **[PRACTITIONER, shipped product]** Shopify Stocky built POs from a **days-of-stock target** ("pick the number of days you want your stock to last for") plus minimum stock levels. Merchants said the features they actually relied on were reorder-point suggestions, PO creation and receiving, per-supplier cost and multi-location stock; "the rest of Stocky mostly went unused". Stocky was being shut down. — [Shopify Help: Stocky purchase orders](https://help.shopify.com/manual/products/inventory/stocky/inventory-management/purchase-orders); [Shopify Community thread](https://community.shopify.com/t/637085)
- **[PRACTITIONER]** Replacement apps converge on **health statuses** (Healthy, Slow Mover, Understocked, Overstocked, Dead Stock) with tied-up value, and on days-of-cover ranking. — [PricePilot](https://apps.shopify.com/restock-and-dead-stock-manager); [Reorderly](https://apps.shopify.com/reorderly-5)
- **[STRONG]** Probabilistic or uncertain framing cushions trust loss when forecasts miss. That supports honest "learning" messaging during cold start. — [Joslyn lab (UW)](https://digital.lib.washington.edu/researchworks/items/5005f5c9-f791-4882-84fd-5ec28581d181/full)

### Inferences (applied to Jett)
- **Day-1 value without a model:**
  - From imported store-integration history, if any (Jett already integrates Nuvemshop, Shopify, Tray etc., which may give months of orders on day 1), compute days of cover and "sem vendas há N dias" immediately.
  - With no history, start with simple rules: "estoque zerado", "estoque abaixo de X" (a category default), "sem venda desde o cadastro".
- **Category defaults** for days-to-stuck and target cover (for example fashion is more seasonal than basic supplies). Label them as defaults the owner can change ("padrão para moda: 60 dias sem venda = parado").
- **Learning-period messaging per product, not per account:** "Aprendendo: 5 vendas registradas. Sugestões ficam mais precisas a partir de ~4 semanas de vendas." Pair it with the confidence label from section 4. The exact threshold is an inference.
- **Analog products for new items:** "Estimativa baseada em produtos parecidos (mesma categoria/preço)". This is the vendor-reported Prediko approach.
- **Progressive disclosure.** Stocky users relied on a few core features, so the first screen should show at most 3 things:
  1. "Vai acabar" (top 3–5).
  2. "Dinheiro parado" (one total plus top items).
  3. One suggested action.

  Detail (charts, per-SKU drivers, settings) sits behind "ver por quê" and "ver todos".
- **Lead time is the key missing input.** Jett doesn't contact suppliers, so ask one question at setup: "Quantos dias seu fornecedor costuma levar para entregar?" Use a category default if it is skipped.

### Gaps
- I found no independent (non-vendor) benchmark of new-product forecast error in small e-commerce.
- I found no published study on learning-period messaging and trust in SaaS forecasting.
- Lightspeed, Netstock and Inventory Planner (Sage) docs were not retrieved. My search for "Inventory Planner" returned Oracle docs instead, so their concrete cold-start and alert behaviour is uncited.

---

## 7. Shipped-product patterns (Shopify, Square, Lightspeed, Inventory Planner, Prediko, Netstock, Linear/Stripe)

### Takeaway
Shipped products converge on a few patterns:
- A per-SKU threshold or days-of-cover target.
- A daily digest email rather than real-time pushes (Square).
- Health-status buckets with money tied up.
- Supplier-grouped buy lists.
- Short driver explanations (velocity, seasonality, lead time, safety stock).

The known complaints are owner-only delivery, missing context (which location), silent failures, and over-built feature sets nobody uses.

### Cited Findings
- **Square** **[PRACTITIONER]**:
  - Per-item alert quantity; yellow stock indicator; daily email 90 min after location close; one email per location.
  - Complaints: owner-only recipient, unclear location, emails stopping.
  — [Square help](https://squareup.com/help/article/8333-create-inventory-alerts); [Community](https://community.squareup.com/t5/General-Discussion/Low-Stock-Alert-Email-Notifications-How-do-I-know-which-location/m-p/13204); [Community: emails stopped](https://community.squareup.com/t5/Orders-Menu-Items-Catalog/Low-Stock-Alerts-to-email-stopped/m-p/153237)
- **Square** also had a reported bug where scheduled low-stock alerts did not show newly out-of-stock items. — [Square Community](https://community.squareup.com/t5/Square-for-Retail/Fix-Scheduled-Low-stock-alerts-don-t-show-new-out-of-stock-items/m-p/699457)
- **Shopify Stocky** **[PRACTITIONER]**: PO suggestions from a days-of-stock target plus minimum levels. Being discontinued; merchants worry the native replacement lacks reorder suggestions and POs. — [Shopify Help](https://help.shopify.com/manual/products/inventory/stocky/inventory-management/purchase-orders); [Community](https://community.shopify.com/t/639203)
- **Shopify-ecosystem replacements** **[VENDOR CLAIM]**:
  - Health statuses with tied-up value; POs by vendor or top sellers (PricePilot).
  - Self-explaining suggestions (Proviand).
  - Days-of-cover ranking (Reorderly).
  - Dead-stock report (Stockyard).
  — [PricePilot](https://apps.shopify.com/restock-and-dead-stock-manager); [Proviand](https://apps.shopify.com/proviand); [Reorderly](https://apps.shopify.com/reorderly-5); [Stockyard](https://apps.shopify.com/stockyard)
- **Prediko** **[VENDOR CLAIM]**: smart reorder alerts, a dynamic buying table, and analog-based forecasts for new products. — [Shopify listing](https://apps.shopify.com/prediko)
- **Oracle IPO (enterprise)** **[PRACTITIONER]**: alert resolution through parameter overrides; auto-approval rules with human review of exceptions. This is the "management by exception" pattern. — [Oracle Resolve Alerts](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/25.2.301.0/ipoio/resolve-alerts.htm)

### Inferences (applied to Jett)
- **Jett's differentiation is in places where competitors draw complaints:**
  - Team routing, not owner-only.
  - Context in every alert (which store or channel, why, how much money).
  - "Nada mudou" stability: no silent drops.
  - A small default surface.
- **Management by exception.** Show only the items that need a decision. Everything else is "ok" and summarized as one line ("142 produtos com estoque saudável").
- **Supplier-grouped shopping list as the output of "comprar".** The owner exports or copies it (e.g. to send via their own WhatsApp). This fits the rule that Jett never contacts suppliers, and it is the workflow Stocky users relied on.

### Gaps
- I did not retrieve concrete docs for Lightspeed (reorder points), Netstock, Inventory Planner by Sage, Linear (notification inbox, subscriptions) or Stripe (notification preferences). Claims about them would be from memory, so they are excluded.
- I found no data on adoption or engagement of inventory alerts in small-shop SaaS (e.g. what share of merchants act on low-stock emails).
- The WhatsApp channel needs its own research: Meta Business API rules, template categories and pricing in Brazil, and whether team-internal alerts via WhatsApp are allowed and cost-effective.
