# Brazil-specific automation for small retail stores: WhatsApp, Pix, nota fiscal and LGPD (2025–2026)

Research date: 2026-11-28. Many sources are vendor blogs or press. Each one is flagged where that matters. Several rules changed during 2026 (WhatsApp pricing on 1 Jul and 1 Oct 2026; the IBS/CBS validation calendar), so check anything dated before mid-2026 again before building on it.

## WhatsApp: usage, Cloud API pricing, rules (window, opt-in, templates), AI-bot policy, BSPs

### Takeaway
WhatsApp is the main sales and service channel for about 82% of Brazilian small businesses, so it is the most valuable channel to automate. Costs are now per delivered message. In Brazil a marketing template costs about R$ 0,32 and a utility, authentication or service message about R$ 0,035. Since 1 Oct 2026, utility messages inside the 24h window are no longer free, and service replies are free only up to 1,000 per number per month. Since 15 Jan 2026, Meta bans general-purpose AI assistants from the Business API, but AI used for a business's own customer service is still allowed.

### Cited Findings
**Usage (Brazil SMBs)**
- 82% of MEIs and micro/small businesses say WhatsApp is their main sales and communication channel, up 1 point from 2024. Instagram follows at 57%, then Facebook at 30% (down from 42% in Nov 2021). Own online stores dropped from 14% (2021) to 10% (2026). Overall, 73% of small businesses sell through digital channels (75% of MEIs). Source: Sebrae, Pulso dos Pequenos Negócios, 12th edition, fieldwork Feb–Mar 2026, more than 8,200 respondents, published 16 Apr 2026 — [Agência Sebrae](https://agenciasebrae.com.br/dados/whatsapp-se-consolida-nas-vendas-on-line-enquanto-facebook-e-lojas-proprias-perdem-folego/)
- Infobip's 2026 regional analysis says WhatsApp Business accounts in the region were restricted or suspended in 2025 — [Infobip, Tendências de Mensageria 2026](https://www.infobip.com/pt/tendencias-de-mensageria/analises-regionais)

**Pricing model (Meta, official)**
- Per-message pricing replaced conversation-based pricing on 1 Jul 2025. Charges depend on category (marketing, utility, authentication, service) and the recipient's country code. A message is charged only when delivered, and messages from users are free — [Meta for Developers, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- Template messages (marketing, utility, authentication) can be sent at any time. Non-template messages (service, and "Meta Business Agent" since 1 Jul 2026) can only be sent inside the 24-hour customer service window — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- Free entry point window: when a user writes in from a Click-to-WhatsApp ad, all categories are free for up to 7 days (Meta Business Agent messages are still charged) — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- **Changed 1 Oct 2026:** each business phone number now gets 1,000 free service messages per month, with no rollover, and pays for service messages above that. Utility messages sent inside the 24h window, free since Jul 2025, are now charged (they stay free inside a free entry point window). Meta updated 40 rates on that date — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- Volume tiers apply only to utility and authentication. They aggregate across the business portfolio and reset monthly — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- **Brazil billing in BRL:** began 1 Jul 2026, invoiced by Facebook Brasil. Migration must be complete by 30 Jun 2027 — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- Meta Business Agent (Meta's own AI agent, launched 1 Jul 2026) costs US$ 2.00 per million tokens, about 4–5 US cents per message according to Meta — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- The Meta pricing page gives about 0.68 US cents per utility or authentication message delivered to Brazil. Full rates are in Meta's CSV/PDF rate cards, which were not retrieved — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)

**Brazil rates (secondary sources, effective 1 Oct 2026)**
- BRL: marketing R$ 0,3217. Utility, authentication and service R$ 0,0350 each. Utility and authentication volume tiers step down to R$ 0,0333, 0,0315, 0,0298, 0,0280 and 0,0263 (-5% to -25%). 1,000 free service messages per number per month — [ChatMaxima (vendor)](https://chatmaxima.com/pt-br/whatsapp-api-pricing/brazil/). ChatMaxima says utility is "free inside an open 24h window", which **conflicts** with Meta's own page (chargeable since 1 Oct 2026) — [Meta, Pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- USD: marketing US$ 0.0625, utility and authentication US$ 0.0068 per delivered message to Brazil — [Leadsales (vendor)](https://leadsales.io/pt/blog/whatsapp-business-api-preco/); marketing US$ 0.0625 also listed by [SleekFlow](https://help.sleekflow.io/pt_BR/whatsapp/pricing)
- Dragapp also says the first 1,000 service replies per month are free — [Dragapp](https://www.dragapp.com/pt-br/blog/api-oficial-do-whatsapp/)

**AI chatbot policy**
- Meta added an "AI providers" section to the WhatsApp Business Solution terms. It bars providers of "large language models, generative AI platforms, or general-purpose AI assistants" when that AI is the main thing offered. The terms applied to new users from 15 Oct 2025 and to all existing users from 15 Jan 2026 — [TechCrunch](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform). PCWorld gives 16 Jan instead — [PCWorld](https://www.pcworld.com/article/2954729/whatsapp-is-banning-ai-chatbots-like-chatgpt-soon-heres-why.html)
- Businesses that use AI inside their own customer-support workflows are not affected — [TechCrunch](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform)
- Critics say the wording gives Meta broad discretion over what counts as "general-purpose AI" — [TechRadar](https://techradar.com/ai-platforms-assistants/meta-will-ban-rival-ai-chatbots-from-whatsapp)

**BSPs and unofficial APIs**
- Unofficial tools such as Z-API can automate sending but risk Meta banning the number at any time. This claim comes from an official-API vendor — [Clint](https://clint.digital/blog/riscos-whatsapp-nao-oficial-2026)
- Z-API's own docs say a number can be banned even on the official API if policies are violated, and present Z-API's safety features as a way to reduce the risk — [Z-API docs](https://developer.z-api.io/en/tips/best-practices)
- A ban that stops a store from delivering promised service on WhatsApp could be argued to be a service failure under CDC art. 14. This is a vendor's legal opinion — [SocialHub](https://www.socialhub.pro/?p=27120)
- Zenvia presents itself as an official Meta partner (BSP) in Brazil and warns against unofficial tools such as WA Web Plus — [Zenvia (vendor)](https://zenvia.com/blog/wa-web-plus/)

### Inferences
- The BRL and USD figures agree. US$ 0.0068 times about R$ 5.15 is about R$ 0,035, and US$ 0.0625 is about R$ 0,32. The BRL card appears to be the USD card converted, so use the BRL values for Brazilian stores.
- Cost per store. 1,000 marketing messages cost about R$ 322. 1,000 order/shipping utility messages cost about R$ 35. Answering customers is close to free up to 1,000 replies per number per month. Order confirmations, Pix codes, shipping updates and payment reminders (utility) are cheap. Campaigns (marketing) cost about 9 times more per message. A SaaS should show estimated cost per campaign before sending.
- The Oct 2026 change makes reply automation cheaper (service) and cheaper still with ads (7-day free window). Utility follow-ups inside a conversation are no longer free, so older cost estimates (before Oct 2026) understate costs.
- An AI assistant that answers about the store's own products, orders and policies is a "business" use and appears permitted. An open-ended "ask me anything" assistant is risky under the Jan 2026 terms. Meta's own Business Agent (US$ 2/M tokens) is now a direct competitor to third-party AI attendants.
- Small Brazilian shops commonly use unofficial "WhatsApp Web" APIs because they are cheap. For a SaaS, those APIs carry a risk of banned numbers and possible consumer-law liability. The official Cloud API through Meta directly or a BSP is the safer choice.

### Gaps
- I did not retrieve the full Meta rate card (CSV/PDF), and the Brazil USD/BRL rates were not confirmed on a Meta page beyond the "0.68 cents" figure.
- I did not fetch the official WhatsApp Business Messaging Policy text on opt-in, opt-out and human escalation. The fetch of business.whatsapp.com/policy redirected to https://whatsappbusiness.com/pt-br/policy/ and was not completed. Verify opt-in rules there.
- I did not find template approval rules and timelines (category review, re-categorisation of utility templates as marketing, quality rating, messaging limits) in a primary source in this pass.
- I found no published 2026 SMB price lists for Blip/Take, Zenvia or Twilio, which are mostly quote-based.
- I did not retrieve consumer-side stats (Panorama Mobile Time/Opinion Box 2025/2026 on buying via WhatsApp). The report exists — [Mobile Time](https://www.mobiletime.com.br/?p=709195) — but its numbers were not obtained.
- I found no reporting on how the AI-provider ban has been enforced since Jan 2026.

## Pix: Pix Automático, Pix Cobrança with webhooks, providers and fees, Pix por aproximação, Pix Parcelado

### Takeaway
Pix is now the leading online payment method in Brazil, ahead of credit cards, and is offered at almost every checkout. A store SaaS should treat Pix charges with dynamic QR codes and automatic payment confirmation as basic. Pix Automático, for recurring charges and live since June 2025, is growing but is still small, at about R$ 1.2 billion per month in May 2026. In Dec 2025 the BCB dropped its plan to regulate Pix Parcelado, so each bank now sets its own instalment terms.

### Cited Findings
**Pix Automático**
- How it works: the payer authorises once in their bank app, sets a maximum amount per charge, and later charges are debited automatically. No bank–company agreement (convênio) is needed. The article says the method itself has "no fee" — [Finsiders, 16 Jun 2026](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- Adoption, from BCB data via Finsiders: 919k transactions and R$ 568.7 million in Jan 2026. About R$ 1.2 billion in volume in May 2026, and more than R$ 4.5 billion year to date. The article's May transaction count looks like a typo — [Finsiders](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- B2B accounts for under 5% of Pix Automático transactions but nearly 90% of the value. Payers are mostly aged 30 or over. Ebanx says it processes 38% of all Pix Automático transactions. Users include Amazon, Globoplay, Netflix, Disney+, Vivo, Cemig and Equatorial — [Finsiders](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- Reasons adoption is low: the prior opt-in, the need for an account balance (no overdraft, unlike débito automático), unclear value to consumers, low trust in authorising future charges, and habit (recurring card payments) — [Finsiders](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- Early ramp-up per BCB: 160 payments in Jun 2025, 1,670 in Jul and 28,630 in Aug. Banco do Brasil had more than 1,000 companies and more than 31,000 account holders authorising charges. This came from a search snippet, so verify against the article — [Mobile Time, 26 Sep 2025](https://www.mobiletime.com.br/noticias/26/09/2025/pix-automatico-bb/)
- The BCB made offering Pix Automático mandatory for all institutions in October (from the context, 2025), but volumes are still far below static QR Pix — [Canaltech](https://canaltech.com.br/mercado/por-que-o-pix-automatico-ainda-nao-decolou-entenda-os-motivos-da-baixa-adesao/)
- The BCB reported growth in H1 2026 (headline only, not read) — [Finsiders](https://finsidersbrasil.com.br/giro-noticias/pix-automatico-cresce-no-1o-semestre-de-2026-diz-bc/)

**Pix in e-commerce and boleto**
- Global Payments Report 2026: Pix was 42% of Brazilian e-commerce value in 2025, against 40% for credit cards — [InfoMoney](https://www.infomoney.com.br/?p=3206581); [Portal Tela, 25 May 2026](https://www.portaltela.com/economia/2026/05/25/pix-atinge-42-dos-pagamentos-online-no-brasil/). A different Ebanx/PCMI estimate gave 44% for Pix and 41% for cards — [TecMundo](https://www.tecmundo.com.br/mercado/410590-pix-deve-alcancar-50-dos-pagamentos-no-comercio-eletronico-ate-2028.htm)
- Pix is offered at 100% of monitored online checkouts — [Investalk/BB](https://investalk.bb.com.br/noticias/economia/onipresente-pix-e-opcao-de-pagamento-em-100-das-compras-online-no-brasil-mostra-estudo)
- Boleto appeared at more than 80% of checkouts in 2021 and 32.2% in Jul 2025 (camara-e.net study, from a search snippet) — [Monitor Mercantil](https://monitormercantil.com.br/pix-de-32-para-100-em-quatro-anos-nos-checkouts-monitorados/)
- Asaas reports that Pix is 64% of transactions on its platform in 2026 (headline only) — [Asaas blog](https://blog.asaas.com/release/pix-domina-64-das-transacoes-na-base-do-asaas/amp/)

**Provider fees (to confirm on each provider's panel)**
- Asaas: standard fee R$ 1.99 per Pix received (R$ 0.99 promo for 3 months). The account is free, and boleto is charged only when paid — [Asaas, preços e taxas](https://www.asaas.com/precos-e-taxas); R$ 1.99 for Pix or boleto also cited by [Quasa, Oct 2026](https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta)
- Mercado Pago: no fee on Pix at its card machines or by key, but 0.49% for sellers billing R$ 15k or more per month (secondary source). Banks' PJ Pix fees typically run 0.99%–1.45% with a R$ 1 minimum and R$ 10 maximum. C6 Bank does not charge for PJ Pix — [Nuvemshop blog](https://www.nuvemshop.com.br/blog/pix-pessoa-juridica/)

**Pix Parcelado / Pix Garantido**
- On 4 Dec 2025, after repeated delays, the BCB abandoned specific rules for Pix Parcelado. Each institution now sets its own rates, terms and presentation. Idec criticised the decision — [B3 Bora Investir](https://borainvestir.b3.com.br/noticias/apos-adiamentos-banco-central-desiste-de-regular-pix-parcelado/); [O Povo](https://www.opovo.com.br/noticias/economia/2025/12/04/apos-adiamentos-banco-central-desiste-de-regular-pix-parcelado.html)
- "Pix Garantido", a separate feature for scheduled payments with guaranteed settlement, was expected from the BCB in 2026 (from a search snippet; status unverified) — [Canaltech](https://canaltech.com.br/mercado/saiba-como-fica-o-pix-parcelado-apos-adiamento-por-motivos-de-seguranca/)

### Inferences
- For a store SaaS, the top Pix automation is: create a dynamic Pix charge for each order or sale, send it by WhatsApp as a utility template (about R$ 0,035), receive the provider's paid webhook, then mark the order paid and trigger the nota fiscal. This connects all four areas.
- Pix Automático suits subscriptions and memberships (clubs, monthly boxes, services). For one-off retail purchases it matters little. It can also serve as an alternative way for Jett to bill its own monthly plan.
- Fee models differ. Asaas charges a flat R$ 1.99 per Pix, while some banks charge a percentage with a cap. For tickets under about R$ 200, a 0.49%–0.99% fee is cheaper than a flat R$ 1.99.
- Boleto is in decline but has not disappeared. Offering it as a secondary option for B2B or unbanked customers still makes sense, but it should not be the focus.

### Gaps
- I did not retrieve official 2026 fee pages for Efí (Gerencianet), Banco Inter PJ, Stripe Brazil or Mercado Pago, and I found no primary source for the Mercado Pago 0.49% fee.
- I found no official Pix Cobrança (cob/cobv) webhook documentation in this pass. The BCB "API Pix" spec defines cob/cobv and webhooks, but I did not source it here.
- I did not retrieve Pix por aproximação (NFC, launched Feb 2025) adoption numbers. Gmattos says growth "0.05%" since launch, but the metric is unclear — [Finsiders](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- I found no official BCB Pix Automático statistics beyond May 2026, and I did not open the BCB Relatório de Gestão do Pix 2026 — [BCB PDF](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf)
- I found no data on merchant-side fees specific to Pix Automático, as opposed to standard Pix.

## Nota fiscal: automatic NF-e/NFC-e, NFS-e Nacional, IBS/CBS fields, issuing APIs and pricing

### Takeaway
The tax reform has made electronic invoicing a moving target. Since 1 Jan 2026, NF-e and NFC-e must carry the IBSCBS group by law, but SEFAZ has postponed rejecting notes that leave it out: to 3 Aug 2026 for Regime Normal and 4 Jan 2027 for Simples and MEI. NFS-e moved to the national standard, which municipalities had to join by Jan 2026. A store SaaS should use an issuing API rather than build its own, because providers such as Focus NFe absorb these layout changes at about R$ 0,10–0,12 per extra note.

### Cited Findings
**NFS-e Nacional**
- LC 214/2025 (art. 62 §7) requires municipalities to adopt the national NFS-e standard. From 1 Jan 2026 they had to be integrated or lose voluntary federal transfers and risk their IBS revenue share. They can use their own system sharing data with the national platform, or the free national issuer — [Contábeis](https://www.contabeis.com.br/noticias/71679/nfs-e-nacional-sera-obrigatoria-para-municipios-a-partir-de-2026/); [SEFIN-RO](https://reformatributaria.sefin.ro.gov.br/noticias/municipios-devem-fazer-adesao-obrigatoria-a-nfs-e-nacional-ou-perderao-recursos-em-2026)
- One schedule found in search gives Sep 2026 as the date Simples Nacional taxpayers must issue in the national standard (Resolução CGSN nº 189/2026). This came from a snippet and the exact source is unclear, so verify — [Jornal Contábil](https://jornalcontabil.com.br/noticia/nfs-e-padrao-nacional-passa-a-ser-uma-obrigacao-em-2026/)
- Nota Técnica SE/CGNFS-e nº 004 v2 temporarily waives the "IBSCBS" group in NFS-e from Jan 2026 — [Prefeitura de Belo Horizonte](https://prefeitura.pbh.gov.br/fazenda/bhiss)
- NT nº 006 (22 Jan 2026) published the first layout of "NFS-e Via" — [gov.br/nfse](https://www.gov.br/nfse/pt-br/nfs-e-via/documentacao-tecnica/nt-006-se-cgnfse-leiaute-nfse-via-v20260128.pdf)

**IBS/CBS in NF-e/NFC-e (NT 2025.002)**
- Postponing the automatic rejection (rule UB12-10) does not remove the legal duty to fill the IBSCBS group in NF-e and NFC-e from 2026 — [SEFAZ-ES](https://sefaz.es.gov.br/Media/Sefaz/Links/Nota%20IBS%20CBS%20Sefaz.pdf); [IOB](https://noticias.iob.com.br/reforma-rejeicao-ibs-e-cbs/)
- Regime Normal: notes without IBS/CBS can be rejected from 3 Aug 2026. NT 2025.002 v1.40 set homologation for 1 Jul 2026 — [Sovos](https://sovos.com/pt-br/blog/tributos/nf-e-nfc-e-sem-ibs-cbs-rejeitadas/)
- Simples Nacional (CRT=1), over-sublimit (CRT=2) and MEI (CRT=4): the fields go into production on 4 Jan 2027, under LC 214/2025 art. 348 — [Contábeis](https://www.contabeis.com.br/artigos/76943/nf-e-novas-regras-e-cronogramas-para-ibs-e-cbs-em-2026-2027/)
- A missing or malformed tax-distribution group causes a schema (XML) rejection — [Omie](https://www.omie.com.br/blog/o-que-causa-rejeicao-nota-fiscal-reforma-tributaria/index.md)
- The deadline after which an outgoing NF-e may no longer reference an NFC-e was extended to 14 Dec 2026 — [Guia Tributário](https://guiatributario.net/tag/nota-fiscal-eletronica/)

**Issuing APIs and pricing**
- Focus NFe Growth plan: R$ 548/month for unlimited CNPJs and 4,000 notes, then R$ 0.12 per extra note. The entry plan includes 100 notes and R$ 0.10 per extra note; its monthly price was not captured. Every plan includes the REST API and NFC-e, with no setup fee or lock-in — [Focus NFe, preços](https://focusnfe.com.br/precos/)
- NFE.io: the Plano Base is listed at R$ 190/month (up to 250 notes) on one page and R$ 220/month on another, which is inconsistent. Plano Crescimento is R$ 265/month. The vendor says unlimited CNPJs and API access come with every plan — [NFE.io, preços](https://nfe.io/precos/)

### Inferences
- Small retailers are mostly Simples or MEI, so the reform's hard deadline for them is 4 Jan 2027. A SaaS selling now must be ready for it. Choosing an API vendor that already supports NT 2025.002 is the main mitigation.
- The automation stores value most is "venda paga, nota emitida": issue an NFC-e (in person) or NF-e (online, interstate) automatically when Pix or card payment is confirmed, then email or WhatsApp the DANFE or XML link.
- Unit economics: about R$ 0,10–0,12 per note plus a plan fee. At 4,000 notes per month across tenants, Focus Growth comes to about R$ 0,14 per note. That is small next to a R$ 44,99/month plan, but plan fees need to be shared across tenants.
- NFC-e requires a CSC/token from each state SEFAZ and a store-held A1 digital certificate. This is the main onboarding friction (from general knowledge, not sourced here).

### Gaps
- I did not retrieve pricing for PlugNotas/TecnoSpeed or eNotas, and NFE.io's price per NFC-e was not found.
- I did not confirm the latest NT 2025.002 version and its current rejection dates (as of Nov 2026) on the Portal Nacional da NF-e.
- I found no primary source for the CGSN 189/2026 Simples NFS-e date.
- I found no source on whether states still accept SAT/MFE (SP/CE) alongside NFC-e in 2026.
- MEI NF-e rules (the 2025 changes for MEIs issuing NF-e) were not researched.

## LGPD: automated marketing, automated decisions (art. 20), ANPD guidance on AI/chatbots, 2025–2026 enforcement

### Takeaway
Under LGPD, automated marketing can rest on consent or on legitimate interest. For legitimate interest, the ANPD's 2024 guide expects a documented balancing test, and data subjects can always object or opt out. Art. 20 gives a right to review decisions made solely by automated processing, including consumer profiling. The ANPD gained new powers in May 2026 and treats AI-generated content as personal data (Grok case). I found no retail-marketing fine in 2025–2026.

### Cited Findings
- The ANPD's Guia Orientativo on legitimate interest (v1.0, Feb 2024) covers art. 7 IX and the art. 10 balancing test, provides a balancing-test template, and says legitimate interest cannot be used for sensitive data — [ANPD guide (copy hosted by TCE-PB)](https://tce.pb.gov.br/wp-content/uploads/2025/03/guia_legitimo_interesse.pdf); [Mattos Filho](https://www.mattosfilho.com.br/unico/anpd-legitimo-interesse-lgpd/)
- A secondary source says the guide gives direct marketing as an example of legitimate interest. I did not verify this in the ANPD text — [Mattos Filho](https://www.mattosfilho.com.br/unico/anpd-legitimo-interesse-lgpd/)
- From the LGPD text (Lei 13.709/2018):
  - Art. 7 lists the legal bases (I consent, IX legitimate interest).
  - Art. 8 §5 lets consent be revoked at any time by a free and easy procedure.
  - Art. 18 lists data subject rights, including access, deletion, information and revocation.
  - Art. 20 gives the right to request review of decisions taken solely on automated processing that affect the subject's interests, including decisions defining the subject's personal, professional, consumer or credit profile. Controllers must give clear information on the criteria used.
  - Art. 52 caps fines at 2% of Brazilian revenue, up to R$ 50 million per infraction.
  — [Planalto, Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)
- The ANPD opened a technical note on xAI's Grok for possible LGPD violations. It treats AI-generated synthetic content as personal data and flags adequacy, necessity, transparency and accountability risks. This came from a search snippet; the exact document is likely Nota Técnica nº 1/2026 — [ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/documentos-tecnicos-orientativos/nota-tecnica-no-1-2026-fis-cgf-anpd.pdf/@@download/file)
- Decrees nº 12.975 and 12.976 (20 May 2026) gave the ANPD broader powers to regulate, inspect and investigate in the digital environment, including the ECA Digital (from a search snippet) — [ANPD Plano de Gestão Anual 2026](https://www.gov.br/anpd/pt-br/acesso-a-informacao/acoes-e-programas/governanca/governanca-estrategica/plano_de_gestao_anual_2026.pdf/@@display-file/file)
- "Inteligência Artificial" stays on the ANPD regulatory agenda, following a Nov 2024 public consultation — [ANPD Agenda Regulatória](https://www.gov.br/anpd/pt-br/assuntos/regulacao/agenda-regulatoria-1)
- The ANPD has a map of priority inspection themes for 2026/2027 and published a six-year review with inspection data up to Oct 2026. I did not extract their contents — [ANPD balanço 6 anos](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/outros-documentos-e-publicacoes-institucionais/balanco-anpd-6-anos.pdf/@@display-file/file); [Balanço de fiscalização 2024–2025](https://www.gov.br/anpd/pt-br/acesso-a-informacao/acoes-e-programas/governanca/governanca-estrategica/balanco-de-atividades-de-fiscalizacao-2024-2025.pdf/@@display-file/file)

### Inferences
- For a store SaaS, the practical design is:
  - record the legal basis per contact: consent, or legitimate interest for existing customers with a documented balancing test;
  - store when and where opt-in happened (also needed for the WhatsApp opt-in rule);
  - give a one-tap opt-out ("SAIR"/"PARAR") that suppresses marketing on every channel;
  - keep transactional messages (order, Pix, NF, shipping) separate from marketing.
- Automatically created customer records (such as site-chat visitors who become customers) need a privacy notice at the point of collection and a basis for each later use.
- RFM segmentation and "VIP / at-risk" tags are consumer profiling under art. 20. If they change prices, credit or eligibility, the store must explain the criteria and allow review. Using them only to target messages is lower risk.
- An AI attendant should say it is automated, offer a human handoff, and avoid putting sensitive data in prompts. These steps match the transparency concerns in the Grok note and Meta's business-AI framing.

### Gaps
- I found no 2025–2026 ANPD sanction aimed specifically at retail or marketing in this pass, and I did not extract the Mapa de Temas Prioritários 2026/2027 or the six-year review.
- I did not find whether the ANPD has published a chatbot or generative-AI guide (as opposed to agenda items).
- I did not verify the direct-marketing example in the legitimate-interest guide against the primary text.
- I did not research how the Código de Defesa do Consumidor, state "não perturbe" lists and Anatel rules interact with WhatsApp marketing.

## Other: boleto relevance, marketplace integration (Mercado Livre, Shopee, Amazon)

### Takeaway
Boleto is now a secondary payment method, present at about a third of checkouts. Marketplaces matter less to the smallest shops than WhatsApp and Instagram do. Only 7% use Mercado Livre as a channel, and 28% of online sellers are on any marketplace. Marketplace integration is a growth feature, not the core need, and Mercado Livre comes first if it is built.

### Cited Findings
- Among small businesses, Mercado Livre is the most-used marketplace channel (7%), then OLX (3%), then Magalu and Amazon (1% each) — [Agência Sebrae, Apr 2026](https://agenciasebrae.com.br/dados/whatsapp-se-consolida-nas-vendas-on-line-enquanto-facebook-e-lojas-proprias-perdem-folego/)
- Only 28% of small businesses that sell online are on marketplaces (Sebrae Radar Mercado with E-Commerce Brasil, from a search snippet) — [Jornal Opção](https://www.jornalopcao.com.br/ultimas-noticias/whatsapp-lidera-vendas-on-line-entre-pequenos-negocios-aponta-pesquisa-do-sebrae-816391/)
- Boleto appeared at 32.2% of checkouts in Jul 2025, down from more than 80% in 2021 — [Monitor Mercantil](https://monitormercantil.com.br/pix-de-32-para-100-em-quatro-anos-nos-checkouts-monitorados/)
- Pix has overtaken credit cards in e-commerce value: 42% against 40% in 2025 — [InfoMoney](https://www.infomoney.com.br/?p=3206581)

### Inferences
- The automations stores are likely to value most, given 82% WhatsApp use, Pix's lead and the nota fiscal rules:
  1. A WhatsApp attendant that answers product and price questions and sends a Pix charge.
  2. Automatic payment confirmation and order status updates.
  3. Automatic NFC-e or NF-e when the sale is paid.
  4. Abandoned-cart or payment reminders (utility, cheap).
  5. Reactivation campaigns (marketing, about R$ 0,32 per message, needs opt-in).
  6. Stock sync with Mercado Livre or Shopee for sellers who are on them.
- This ranking is my synthesis. I found no source that directly surveys which automations stores prefer.

### Gaps
- I found no Shopee SMB-seller penetration data for Brazil, and no 2026 marketplace commission and fee tables.
- I found no survey ranking which automations Brazilian SMB retailers value or would pay for.
- I found no 2026 data on boleto's share of value (as opposed to checkout presence) for small stores.
