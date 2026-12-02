# Server startup and migrations

## Problem

Render runs `npm run migrate && npm start` (per the owner). `server/package.json`
also defines `"prestart": "node scripts/migrate-on-start.js"`. npm runs `prestart`
automatically before `start`, and that script runs `npm run migrate` whenever
`NODE_ENV=production`. In production the migration therefore runs twice per start.

## Findings

- `npm run migrate` is `node scripts/baseline-existing-migrations.js && knex migrate:latest`.
- Measured on a throwaway local PostgreSQL 16 cluster (127.0.0.1:55432, under /tmp):

| Step | Result | Time |
|---|---|---|
| First `npm run migrate` on an empty database | Batch 1 ran 31 migrations, exit 0 | 2.28 s |
| Second `npm run migrate` | "migration history is in sync; nothing to baseline", "Already up to date", exit 0 | 0.52 s |
| `NODE_ENV=production npm run prestart` after migrations are applied | "Already up to date", exit 0 | 0.51 s |

- The second run is a no-op, so the duplicate run is safe. It only costs about 0.5 s
  of startup time plus one extra migration lock acquisition.
- If `npm run migrate` fails, `prestart` exits non-zero and npm does not start the server.
  The `&&` in the Render command gives the same guarantee, so either path stops a bad deploy.

## Recommendation (for the owner to apply in Render)

Use one migration path. Keep `prestart` in the repo, because it already runs migrations
on `npm start` in production and blocks startup on failure. Then change the Render
**Start Command** to:

```
npm start
```

Before applying this, confirm in the Render service settings that `NODE_ENV=production`
is set. If it is not, `prestart` skips migrations and no migration runs at all.
Also check the Build Command. `docs/availability.md` describes a Build Command that
runs `npm run migrate`. If that is still set, remove it so migrations run only once.

No repository code change is needed. Migration files were not edited.

## Not done in this change

- No Render, Vercel, or production configuration was changed. No service was restarted.
- No migration against any remote database was run. All measurements used localhost only.
