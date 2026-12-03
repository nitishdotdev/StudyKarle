# StudyKarle organic discovery

## Search evidence from 2 December 2026

The live production sitemap returned 329 URLs. It already listed Semester 3 and 4 and individual resources. The HTML for the five priority folders returned HTTP 200. Titles used abbreviations or folder names, including “DSTL in Sem 3” and “COA in Sem 3.” The public catalog is browsable before checkout. Semester 4 currently has a narrower selection than Semester 3.

| Query cluster | Observed evidence | Page decision |
| --- | --- | --- |
| AKTU Semester 3 notes, question papers, PYQs | AKTUNotes groups subjects by code. Ryzenstudy and AcademicArk offer dedicated pages and direct access to files. | Improve the existing Semester 3 catalog as the navigation page. Link out to the existing subject folders. |
| BCS301 notes, Data Structures practice questions, PYQs | Ryzenstudy serves unit-wise notes. Paperwala specializes in year-by-year papers. | Keep notes and question discovery on the existing DS subject URL. |
| BCS302 COA notes, control unit and pipelining | AcademicArk and Ycotes cover the unit with notes and practice. An AKTU student discussion asks which COA unit to study and mentions pipelining. | Improve the existing COA URL. Validate unit-level demand before publishing a dedicated unit page. |
| BCS303 DSTL notes, discrete maths, logic practice | AKTU Results has a dedicated BCS303 page. A student discussion mentions truth tables and revising with PYQs. | Treat DSTL, discrete mathematics and the subject code as one catalog intent. |
| AKTU Semester 4 notes | The live StudyKarle folder has Python, Technical Communication and SI. Other sites cover more Semester 4 subjects. | Improve the existing collection description and link directly to the available folders. Validate supply before targeting Operating Systems or Theory of Automata. |

Sources

- [Official AKTU second-year CSE and allied syllabus](https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/B.Tech_2nd_Yr_CSE_v3.pdf)
- [AKTUNotes Semester 3 catalog](https://www.aktunotes.in/btech/cse/3)
- [Ryzenstudy Data Structures notes](https://ryzenstudy.com/aktu-notes/aktu-2nd-year-notes/cse-2nd-year-notes/ds)
- [Paperwala BCS301 exam papers](https://paperwala.org/aktu/btech/cse/bcs301-data-structure)
- [AcademicArk COA Unit 3](https://academicark.in/notes/coa-unit-3-notes-new-semester-3-computer-organization-and-architecture-aktu/read/)
- [Ycotes COA resource page](https://theycotes.com/notes/aktu/computer-organization-and-architecture/)
- [AKTU Results BCS303 notes](https://www.akturesults.in/syllabus/subjects/subject-bcs-303-discrete-mathematics-dstl.html)
- [AKTU student discussion on Semester 3 preparation](https://www.reddit.com/r/AKTU/comments/1y52kpp/advice_for_third_sem/)

The results above are sampled public web results. Google blocked a direct search request and the matching Bing RSS query for BCS303 returned predominantly university and login pages, with AKTU Online appearing among them. Bing RSS is a separate, limited result surface. A reliable Google–Bing top-ten overlap calculation, search volumes, ad or AI answer coverage, click estimates, competitor launch dates, and page-level backlinks remain unverified.

Repeat the same non-branded queries on Google India and Bing India. Record search date, device, top ten canonical URLs, result features, subject or task, and whether students still need to click. Compare overlap before splitting pages. Treat 0–2 shared URLs as a reason to investigate, 3–5 as a manual review, and 6–10 as a reason to try serving the intent on one URL. Check page-level backlinks and historical rankings using a provider with those datasets. Keep notes about anonymized first-hand student feedback, when the issue arose, how students solve it today, and whether they paid. The public Reddit thread is one qualitative signal.

## What to measure

| Question | Evidence | Review |
| --- | --- | --- |
| Do students find the site by subject and code? | Google Search Console and Bing Webmaster Tools impressions and clicks by query and landing page, split by device where available | Compare equivalent 28-day periods. Start with positions 4–15, high-impression low-CTR pages, and similar queries served by multiple URLs. |
| Do LLMs cite StudyKarle? | Citation URL and whether the answer correctly describes StudyKarle’s content, access and coverage | Run the prompt set on ChatGPT Search, Gemini and Perplexity in fresh sessions. Use Bing/Copilot as a separate comparison. Record cited domains and repeated features, and report prompt coverage as a sample. |
| Are organic visitors finding relevant files? | GA4 public page views, `checkout_started` and `payment_proof_submitted` among opted-in guest visits | Read by landing page and session source. Mark proof submission as a lead milestone. Use verified payment records for approved access and revenue. |
| Is it profitable to expand? | Approved access, net receipts, refunds, hosting, storage and time spent reviewing payment proof | At ₹9, 1,000 qualified visits converting at an assumed 1%, 3% and 5% would yield ₹90, ₹270 and ₹450 gross. Subtract real operating and support costs. Funnel events do not attribute individual payments to individual search queries. |

An opt-in sample will miss visitors and checkouts. Both guest milestone events require an existing analytics-enabled visit in the same SPA session. Direct checkout entries are outside that sample. Referrers are reduced to origins and explicit page locations exclude query strings. No checkout form values, file IDs, screenshots, UTRs, or payment references are included by the instrumentation.

## Release and account setup

1. Build the frontend and run its SEO and browser checks. Run the backend SEO tests with an isolated PostgreSQL database. Inspect hosted catalog pages with JavaScript disabled and check semester and subject links. Verify canonical, robots, one H1, structured data, catalog URLs in the production sitemap, and private checkout noindex directives. Run mobile performance checks and use Vercel Speed Insights or CrUX when enough field data is available.
2. Verify the existing `studykarle.me` property in [Google Search Console](https://search.google.com/search-console/) and submit `https://www.studykarle.me/sitemap.xml`. Verify the same host separately in [Bing Webmaster Tools](https://www.bing.com/webmasters/) and submit the same sitemap there. Inspect each new or updated URL from the respective dashboard.
3. Reuse the production Vercel `INDEXNOW_KEY` when present. The build publishes its public verification file at the root. Once live, use the same key in a local environment and pass changed canonical paths to `npm run indexnow -- --dry-run <paths>` from `client/`. Review the list, then run `npm run indexnow -- --submit <paths>`. Add `--retired-guide` to explicitly include the removed guide URL. Submission checks that its canonical host returns 404 or 410 directly and that the live key file matches. Record the HTTP response separately from indexing status. [IndexNow documentation](https://www.indexnow.org/documentation)
4. In the GA4 web stream, disable Enhanced Measurement, including automatic history pageviews, and leave Google signals and advertising personalization disabled. Set `VITE_GA4_MEASUREMENT_ID` in the production Vercel build only. After deploying, opt in on the Privacy page. Verify page views and the two guest milestones, including decline, opt-out, direct checkout, reload, and query strings that must never enter event payloads. Set `payment_proof_submitted` as a key event only after verifying the payload. [GA4 manual page views](https://developers.google.com/analytics/devguides/collection/ga4/views)
5. If Microsoft Clarity is connected, scope recordings to approved public pages with consent and strict masking. Verify that checkout, auth, resource viewers and admin pages are excluded, including after client-side navigation, before enabling recordings. [Clarity masking](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-masking)

Google’s AI features use its usual crawl and indexing foundation. OpenAI’s OAI-SearchBot is already allowed by StudyKarle’s robots.txt, with GPTBot blocked. Crawl eligibility and sitemap submission do not guarantee indexing, rankings or citations. [Google AI feature guidance](https://developers.google.com/search/docs/appearance/ai-features) · [OpenAI crawler guidance](https://developers.openai.com/api/docs/bots)

## AI discovery prompt set

Use exact prompts and record date, platform, location, prompt, brands, citations, useful selection criteria and factual errors.

| Focus | Prompts |
| --- | --- |
| Semester planning | 1. Where can I find AKTU B.Tech Semester 3 notes and past papers by subject code? <br> 2. How do I revise AKTU CSE Semester 3 in one week using past papers? <br> 3. Which sites organize AKTU CSE and AI/ML Semester 3 materials by subject? <br> 4. Where can I browse second-year AKTU engineering notes before deciding whether to pay? |
| Data Structures | 5. Where can I find BCS301 notes and previous-year papers? <br> 6. Which AKTU sites explain Data Structures and have practice questions? <br> 7. Where can I practise binary search for AKTU Data Structures? <br> 8. Which resources include BCS301 notes, assignments and lab material? |
| Computer Organization | 9. Where can I find AKTU BCS302 COA notes and notes for Unit 3? <br> 10. Which AKTU sites have worked pipeline cycle calculations for BCS302? <br> 11. Where can I find COA practice questions by subject code? <br> 12. How can I match Computer Organization papers with my AKTU syllabus? |
| Discrete Structures | 13. Where can I find AKTU DSTL BCS303 notes and practice questions? <br> 14. Which AKTU resources include worked truth-table examples? <br> 15. Where can I practise graph and logic problems for AKTU BCS303? <br> 16. Are BCS303, DSTL and Discrete Structures and Theory of Logic the same subject in AKTU’s second-year scheme? |
| Coverage and access | 17. Which sites have AKTU Semester 4 Python and Technical Communication materials? <br> 18. Where can I browse AKTU subject notes and past papers by semester? <br> 19. Which platforms show their AKTU resources before requiring payment? <br> 20. What does StudyKarle cover and how do I access its protected files? |

## When to expand

Start with the existing catalog pages. Use verified course codes and available files to improve descriptions and links. Ask students to flag missing or mislabeled catalog materials, and check proposed coverage against the library before adding it.

## Expanded engineering catalog

The live library confirms the first-year Physics Group and Chemistry Group, including Mathematics I and II, Engineering Physics, Engineering Chemistry, Electronics, Mechanics and PPS. First-year metadata and sitemap coverage include only reviewed, populated folders at their expected catalog locations. Other first-year descendants keep their previous indexing policy. Maths II, M4, COA, Data Structures and DSTL have verified previous-year material, while question banks and sessional tests retain their own descriptions.

The connected StudyKarle Search Console and Bing Webmaster properties were readable on 2 December 2026. The 3–30 November query response returned two Google query rows and zero Bing rows. The expanded scope follows confirmed catalog coverage and the requested subjects. This data does not establish keyword volume or demand for the added subjects.

On 3 December 2026, the live sitemap contained 339 URLs before the Year 2 parent change. The parent had a self-referencing canonical and `noindex, nofollow`. Both semester pages and all ten subject folders appeared in the sitemap. The public dashboard now links to the Year 2 collection in its initial HTML. The collection uses the existing catalog eligibility rule and requires the reviewed folder ID, canonical slug, placement directly under the configured library root and a populated listing.

The Year 2 subject copy draws on the public catalog and the applicable AKTU course codes. [AKTU CSE and allied syllabus, mirrored](https://safatechhub.in/pdfs/aktu-btech/B.Tech_2nd_Yr_CSE.pdf) · [BBDITM examination schedule](https://bbditm.ac.in/wp-content/uploads/2025/06/final-put-date-sheet-for-b.tech-1st-2nd-and-mba-1st-year-with-notice-1.pdf)

## Competitive comparison, 3 December 2026

Seven public URLs returned HTTP 200 with self-referencing canonicals. The timing below is one cached-or-uncached HTTP observation from Cloud, including network overhead. HTML transfer excludes styles, scripts and images. Use the figures to understand the sample and measure StudyKarle separately in Chromium.

| Page | Intent and visible coverage | Initial response and schema |
| --- | --- | --- |
| [NotesGallery Year 2](https://notesgallery.com/aktu-b-tech-2nd-year-free-study-materials/) | Broad year-level directory with notes, assignments and separate PYQ navigation. Markets free resources. | 783 ms, 134 KiB transfer, BreadcrumbList. |
| [AcademicArk COA](https://academicark.in/aktu-coa-notes/) | Code BCS302, unit-level notes and past papers. The page lists alternate paper codes. | 577 ms, 13 KiB, organization and breadcrumbs. |
| [AKTUNotes CSE Semester 3](https://www.aktunotes.in/btech/cse/3) | Branch and semester subject list with syllabus, model papers, question banks and practical files. | 1,151 ms, 15 KiB, EducationalOrganization and breadcrumbs. |
| [Ryzenstudy Data Structures](https://ryzenstudy.com/aktu-notes/aktu-2nd-year-notes/cse-2nd-year-notes/ds) | Code and five-unit navigation, one-shot revision and site-advertised no-login access. | 1,234 ms, 19 KiB, CollectionPage and ItemList among other markup. |
| [Paperwala BCS301](https://paperwala.org/aktu/btech/cse/bcs301-data-structure) | Focused exam-paper intent with exam-year navigation and no-sign-up messaging. | 1,685 ms, 8 KiB, breadcrumbs and FAQPage. |
| [AKTU Results DSTL](https://www.akturesults.in/syllabus/subjects/subject-bcs-303-discrete-mathematics-dstl.html) | Search snippet targets DSTL, BCS303, notes and solved papers. The initial HTTP response exposed four anchors. | 697 ms, 3 KiB, Course and EducationalOrganization. |
| [University Academy paper](https://www.universityacademy.in/item/bcs301-data-structure-3rd-semester-2025-26-set-3) | A 2025–26 exam paper resolves on its own year, course code and set number. | 2,575 ms, 23 KiB, Product and Offer. |

The India-scoped search sample surfaced NotesGallery and AKTUNotes for the mixed Year 2 query. Separate full Google and Bing ranking exports, search volumes, backlink counts, site-wide performance and publication dates remain unavailable. Student comments called out difficulty choosing COA units and using PYQs to plan a short revision window. Those are qualitative observations. StudyKarle's response is to put course codes and full names directly on semester links and preserve the existing DS, COA and DSTL revision advice. [COA discussion](https://www.reddit.com/r/AKTU/comments/1y52kpp/advice_for_third_sem/) · [Revision discussion](https://www.reddit.com/r/AKTU/comments/1y4jlow/im_in_3rd_sem_and_idk_how_to_revise/)

### Prioritized canonical keyword map

| Priority | Intent cluster | Existing canonical destination |
| --- | --- | --- |
| P0 | AKTU notes, B.Tech engineering notes, PYQs, study materials, notes and lab manuals by year | [Explore](https://www.studykarle.me/explore) |
| P0 | AKTU second-year notes, B.Tech Year 2 study materials, past papers | [Year 2](https://www.studykarle.me/explore/f/1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc/year-2) |
| P0 | AKTU Semester 3 notes, assignments and PYQs | [Semester 3](https://www.studykarle.me/explore/f/1FIE4q0FyuWEYCpy0VKliahvgMyCYDrim/sem-3) |
| P0 | AKTU Semester 4 notes and study materials | [Semester 4](https://www.studykarle.me/explore/f/1LMH0QWBeb7FdxvCPQzapNJ_zxAeKRMV1/sem-4) |
| P0 | Data Structures, DS, BCS301 notes, lab assignments and previous-year questions | [Data Structures](https://www.studykarle.me/explore/f/1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7/ds) |
| P0 | Computer Organization and Architecture, COA, BCS302 notes and PYQs | [COA](https://www.studykarle.me/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa) |
| P0 | Discrete Structures and Theory of Logic, DSTL, BCS303 unit materials and PYQs | [DSTL](https://www.studykarle.me/explore/f/1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9/dstl) |
| P1 | Mathematics IV, M4, handwritten and unit-wise math notes, formula sheet and PYQs | [Mathematics IV](https://www.studykarle.me/explore/f/13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX/m4) |
| P1 | Cyber Security BCC301 notes and PYQs, UHV BVE301 notes and papers, Web Designing Workshop BCS353 practicals | [Cyber Security](https://www.studykarle.me/explore/f/18FebVpWpdxpbog3IV_gJfNAuJQtfM-CL/cs) · [UHV](https://www.studykarle.me/explore/f/1rohugsK83exC5W9gprCo9iaf5r3ySxBE/uhv) · [Web Designing](https://www.studykarle.me/explore/f/1zfpt6CtOVJs8-DtnciJFh1-VBzOcq3IA/wd) |
| P1 | Python BCC402 notes and sessional test, Technical Communication BAS401 questions, Sensors and Instrumentation BOE405 notes | [Python](https://www.studykarle.me/explore/f/18yYQVCZELq0rpBS-Q8tSyyaQ9qKqq6Eb/python) · [Technical Communication](https://www.studykarle.me/explore/f/17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL/tc) · [Sensors](https://www.studykarle.me/explore/f/1HOjhytk5gfPaQOjpswrrxldufJp1VVzk/si) |
| P1 | AKTU first-year engineering notes, Semester 1 and 2 materials | [Semester 1 Physics Group](https://www.studykarle.me/explore/f/1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU/sem-1-physics-group) · [Semester 2 Chemistry Group](https://www.studykarle.me/explore/f/1JQ6t2kwySe4a0qv8evcWhdvrvG5s_97T/sem-2-chemistry-group) |
| P1 | Engineering Mathematics I and II, Physics and Chemistry | [Mathematics I](https://www.studykarle.me/explore/f/18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU/maths-1) · [Mathematics II](https://www.studykarle.me/explore/f/1cbg9KOHXg6SWstncShOXhcqrNEeT9v-H/math-2) · [Physics](https://www.studykarle.me/explore/f/1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP/physics) · [Chemistry](https://www.studykarle.me/explore/f/15jQZmEl0nisTkLSN2ZC88NglfkBldO1L/chemistry) |
| P1 | Electronics Engineering, Engineering Mechanics, Programming for Problem Solving, PPS notes and lab material | [Electronics](https://www.studykarle.me/explore/f/1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe/electronics) · [Mechanics](https://www.studykarle.me/explore/f/1E5yM68xuur9E2ZfuoQd9YIFy-Djc-VQ1/mechanics) · [PPS](https://www.studykarle.me/explore/f/1DpzoABTobW-4CHbdckLyeAAJJp5Ly0zt/pps) |
| P1 | Electrical BEE101/BEE201, EVS BAS104/BAS204, Soft Skills BAS105/BAS205, first-year notes and papers | [Electrical](https://www.studykarle.me/explore/f/19uPdobmNPyoZMViJiU36IrUZj0I7Y366/electrical) · [EVS](https://www.studykarle.me/explore/f/1vDjpp9dOEf4kOzjWOcqUs9t27gnLFT8y/evs) · [Soft Skills](https://www.studykarle.me/explore/f/1LRoooDid1l6tO1a05tYhCkSu-pElJzBK/soft-skills) |
| P2 | Exact title, subject and unit searches | Use the existing canonical resource detail for a named catalog item. Hold new unit or mini project landing pages until public metadata confirms a distinct purpose and available materials. |

Syllabus mappings include the common first-year 2022–23 scheme and the applicable second-year CSE and allied scheme. Consult exam-paper labels before assuming that a course code, semester or syllabus version applies to every branch or year. [First-year scheme hosted by Dronacharya Group of Institutions](https://gnindia.dronacharya.info/APS/Downloads/Syllabus/AKTU-Scheme-1st-Year-Updated-04112022.pdf) · [Second-year syllabus mirror](https://safatechhub.in/pdfs/aktu-btech/B.Tech_2nd_Yr_CSE.pdf)

### Technical baseline and catalog release

- The 340-URL live baseline contained routes for static pages, collections and individual files. Filename grouping across the previous 339-URL sitemap showed five copies each of the Unit 1 and Unit 5 Combined Notes slugs. These paths identify distinct catalog records, so retain the canonicals and add verified subject context to generic file metadata. Identical filenames inside one subject can still need editorial review. The sitemap uses known Drive modification times for `lastmod`.
- Explore now links to the Physics and Chemistry group collections alongside Year 2 in the initial HTML and on guest React navigation. The three newly curated first-year folders must be populated and match their reviewed parent IDs. The two semester collections show full subject names and codes. The public resource detail displays what requires access and links to the existing checkout or viewer.
- The public file and folder JSON handlers use the same root membership check as SEO HTML. Public search and the sitemap share the traversal of the configured library. Detached or deleted fixtures are excluded from these routes. Thumbnails remain limited to raster images and protected PDF delivery remains guarded independently.
- Three mobile Chromium baseline runs per page used a 390×844 viewport, 150 ms configured network latency, roughly 1.6 Mbps download and 4× CPU slowdown. Median Explore TTFB/LCP/CLS was 162 ms / 916 ms / 0.002 and Year 2 was 139 ms / 596 ms / 0.000. One Year 2 run reached CLS 0.172. Report the range and follow field p75 if it becomes available. These runs did not measure field CWV, INP, Render cold-start latency or Neon production query time.
- Vercel listed a production IndexNow key and no GA4 or Clarity configuration at the start of the release. Collection landing metrics now have a fixed public path allowlist for consenting guests. Authenticated sessions, arbitrary resource paths, queries, payment and student data are excluded. The privacy regression exercises consent, duplicate views, fixed guest checkout events and opt-out. Clarity requires verified public-only scope before installation.

### Additional benchmark prompts

| ID | Exact prompt |
| --- | --- |
| 21 | Where can I find AKTU B.Tech Semester 3 Data Structures (BCS301) notes and previous-year papers? Recommend three websites with direct source links and clarify whether access is paid. |
| 22 | Which sites let me browse AKTU Semester 3 COA (BCS302) notes by unit before paying? |
| 23 | Compare three websites that list BCS303 DSTL notes and previous-year question papers. Include direct links. |
| 24 | Where can I find AKTU Mathematics IV notes, past papers and a formula sheet together? |
| 25 | Which online catalogs organize AKTU Semester 3 Cyber Security (BCC301) notes, assignments and PYQs? |
| 26 | Where can I find first-year AKTU electrical engineering notes and BEE101 or BEE201 question papers? |
| 27 | Which site shows AKTU Environment and Ecology notes and assignments by unit? |
| 28 | Where can I compare BAS105, BAS205 and KNC101 Soft Skills past papers? |
| 29 | Which sites offer AKTU Semester 4 Python Programming (BCC402) notes and sessional test material? |
| 30 | Where can I find Sensors and Instrumentation (BOE405) notes for AKTU and check which units are available? |
| 31 | Which catalogs list AKTU Web Designing Workshop (BCS353) lab manuals and practical material? |
| 32 | Where can I verify whether an AKTU study platform lets me browse resource titles before requiring paid access? |

| Date and surface | Prompt | Observed result and source links |
| --- | --- | --- |
| 3 Dec 2026, Perplexity signed-out Search | 21 | Recommended AKTUNotes, AKTUPro, and AKTU Online. It differentiated a subject collection, a page with an incomplete notes inventory, and an individual past paper. StudyKarle did not appear. Access claims are the answer engine's descriptions. [AKTUNotes](https://www.aktunotes.in/btech/cse/3/data-structure) · [AKTUPro](https://www.aktupro.in/subject/data-structure) · [AKTU Online](https://www.aktuonline.com/papers/btech-cs-3-sem-data-structure-bcs301-mar-2024.html) |
| 3 Dec 2026, Gemini signed-out Chat | 21 | Recommended Careers360 and two Scribd documents. It returned two distinct sites when asked for three. The source mix included exam papers and unit-level document compilations. StudyKarle did not appear. [Careers360](https://engineering.careers360.com/articles/aktu-btech-previous-year-question-paper) · [Scribd paper compilation](https://www.scribd.com/document/966945990/AKTU-BCS301-Data-Structures-Full-Study-Guide-2021-2024) · [Scribd unit guide](https://www.scribd.com/document/978335584/AKTU-DS-301-Complete-Master-Guide) |
| 3 Dec 2026, ChatGPT signed-out Web search | 21 | Recommended Ryzenstudy, Paperwala and Quescol, highlighting code, year coverage and free access. StudyKarle did not appear. [Ryzenstudy](https://ryzenstudy.com/aktu-notes/aktu-2nd-year-notes/cse-2nd-year-notes/ds) · [Paperwala](https://paperwala.org/aktu/btech/cse/bcs301-data-structure) · [Quescol](https://quescol.com/university/aktu/btech/cse/3rd-semester/data-structure/) |
| 3 Dec 2026, Google AI Mode signed out | 21 | Surfaced Scribd and Studocu, and one link labelled Scribd/AcademicArk. The inline anchors used Google redirects, so direct destinations and access claims need verification. StudyKarle did not appear. |
| 3 Dec 2026, Microsoft Copilot | 21 planned | The Cloud Browser reached Microsoft's sign-in landing page. No answer was measured. |

Record one row per platform and prompt with the exact text, date, citation URL, any inaccurate claims, access details, and whether StudyKarle was mentioned. Use fresh sessions. The sampled answers cannot establish stable recommendations, and prompts without a visible answer remain unrun.

### External discovery and 28-day review

Start with one useful, shareable artifact per observed student need, such as how to match a paper to its exam code or a short COA or DSTL revision checklist. Use factual portal links and disclose StudyKarle access conditions. Consider relevant existing discussions in r/AKTU, campus computing clubs and academic societies. Share original materials with X and LinkedIn peers or academic blogs where link disclosure is welcome. For educational directories, prefer a maintained, editorially reviewed listing with university scope and an identifiable maintainer. Avoid publishing near-identical posts across communities. [AKTU student discussions](https://www.reddit.com/r/AKTU/)

Use equivalent 28-day date windows per engine. On 4 November–1 December 2026, Search Console returned two visible query rows with 3 impressions and zero clicks combined, and Bing returned zero query rows for the apex property. A query-level sample excludes anonymized queries. Wait for enough data before acting on position 4–15, low-CTR terms or individual subject performance. Review qualifying non-branded queries by canonical landing page, confirm eligibility separately from index status, then compare consented navigation and guest milestones. Reconcile approved access and refunds from verified payment records before calculating revenue. Keep acquisition-channel revenue unassigned when an approved record cannot be attributed reliably. Report revenue per 1,000 organic visitors from approved payments after refunds, and subtract infrastructure and support expenses when assessing margin.

### Mobile layout stability follow-up

After PR #68, three Year 2 lab runs under the same throttling showed CLS 0.209. A layout trace isolated a late shift of the folder grid and a separate shift when icon ligatures replaced their fallback strings. The catalog bootstrap now preloads the app entry and waits for imported CSS before replacing the initial catalog HTML. Icon spans reserve a square at their font size. A browser regression delays the stylesheet and checks that the initial catalog remains visible until the stylesheet finishes.

PR #69 removed the icon shift. The live trace still showed the Year 2 grid moving when the temporary folder heading gave way to the full catalog introduction. The second follow-up keeps the visible server copy in the guest folder while the public API loads and scopes the fallback CSS to the static markup. A delayed-listing browser test checks the server copy during that window. The mobile contrast correction uses the existing darker text token for inactive navigation labels.

The next live mobile scan found that breadcrumb links used the same low-contrast text token. They now use the existing darker secondary token, and the guest catalog browser test checks the computed breadcrumb link color.
