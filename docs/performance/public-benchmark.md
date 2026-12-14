# StudyKarle public-route benchmark

Use Node 22 or newer from the repository root:

```sh
node --test scripts/benchmark-public.test.mjs
node scripts/benchmark-public.mjs
```

The benchmark samples the homepage, public catalog, Year 2, COA, and backend liveness three times. It makes no authenticated calls, follows no redirects, and sends no cookies, queries, or payment details. It prints decoded body bytes and elapsed milliseconds to response headers and body completion. It does not retain response bodies. A failed network request is `null`, never zero. A non-200 or missing response makes the CLI exit nonzero.

Run before and after the exact release from the same network and client, and retain all observations. First-request timing is not evidence of a Render cold start; direct API liveness does not query Neon or Drive. This tool measures HTTP transfer, not rendering, interaction responsiveness, lab or field Core Web Vitals, conversion, or database/provider latency. Use browser timings and field reports as separate measurements, and compare only equivalent conditions.

No migration, data collection, account creation, provider configuration, or paid dependency is involved. Do not use the script to keep the free service awake or to test access controls. Keep private operational and Search Console results out of the public repository.
