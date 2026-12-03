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
