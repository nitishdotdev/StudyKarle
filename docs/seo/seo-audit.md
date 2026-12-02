# SEO 404 and empty-state audit

Scope: this branch's public metadata, the custom 404 page, and empty/offline/error
states. `client/vercel.json` is intentionally unchanged (KNOWN_ISSUES I-011 requires
an auth review before routing changes).

## HTTP status for unknown URLs

Verified against `client/vercel.json` and Vercel's custom 404 documentation
(https://vercel.com/docs/routing/custom-404-pages).

| Request | Current behaviour (from config) | Status | Problem |
| --- | --- | --- | --- |
| `/no-such-page` (no rule matches) | Vercel's default `NOT_FOUND` page | 404 | Correct status; StudyKarle 404 UI is never shown on direct visits. |
| `/explore/anything`, `/resource/anything` | Rewritten to `/index.html` | 200 | Soft 404. The shell's `index.html` carries the homepage canonical and `index, follow`. |
| `/drive/*`, `/notes/*`, `/auth/*`, `/admin/*` | Rewritten to `/index.html` | 200 | Soft 404, but `X-Robots-Tag: noindex, nofollow` is set on these prefixes, so they are not indexed. |

Vercel states that a catch-all rewrite to `index.html` matches every request, so
`404.html` is never served for those paths, and a client-side "not found" view
keeps a 200 status.

## Proposed `client/vercel.json` change (NOT applied)

1. Add `client/public/404.html`: a static page with a `noindex` meta tag, no
   canonical, a link to `/` and `/explore`. Vercel serves it with status 404 for
   any unmatched non-`/api` path.
2. Replace the broad prefix rewrites with explicit client routes taken from
   `client/src/App.jsx`, keeping the host-specific Render rules first:
   - `/explore/(.*)` becomes `/explore/search` and `/explore/f/:nodeId/:slug`.
   - `/resource/(.*)` becomes `/resource/:nodeId/:slug`.
   - `/drive/(.*)` becomes `/drive/share/:token`, `/drive/folder/:nodeId`,
     `/drive/file/:nodeId`.
   - `/notes/(.*)` becomes `/notes/:noteId`.
   - `/auth/(.*)` becomes `/auth/google/complete` and `/auth/google/link`.
   - `/admin/(.*)` becomes each admin route listed in `App.jsx`.

Reasoning: a request that matches no explicit rewrite and no file then falls
through to `404.html` with a real 404 status, instead of returning the shell with
a 200.

Risks:
- A real client route missing from the list becomes a 404 for users. The explicit
  list must be checked against every `<Route>` in `App.jsx` before merge.
- Changing rewrites is a routing change. It needs the auth review that I-011 requires.
- Rule order matters because the first match wins. The production host rules for
  `/explore/f/...` and `/resource/...` must stay ahead of the generic rules.
- Top-level unknown paths already return 404. For them `404.html` changes branding
  only, not status.

Verification after an approved change (on a preview deployment only):
`curl -I` on `/explore/nope` and `/resource/nope` must return 404. `curl -I` on each
explicit route must return 200. Confirm the `X-Robots-Tag` headers are unchanged.

## Client-side 404 behaviour (implemented)

- `NotFoundPage` renders `noindex, nofollow` with no canonical (`Seo omitCanonical`).
- Signed-in users see "Go to dashboard" and "Search notes". Guests and the loading
  state see "Back to home" and "Browse resources".
- Checked in headless Chrome at 375px and 1440px. No horizontal overflow.

## Spoken Spider substitution

A WebSearch for "Spoken Spider SEO crawler" returned only Screaming Frog SEO Spider
pages. No tool by that name was verified, so a local stand-in was used. Its script
lives in `/tmp` and is not part of the repository: it serves `client/dist` with
404 for unknown files, crawls internal links, and checks status, title, H1 count,
canonical, robots, and JSON-LD parsing.

## Empty, loading, offline and error state inventory

Found by searching `client/src` (not by rendering every state):

- Shared components: `EmptyState` (admin lists, Dashboard "No resources yet", saved
  notes, Drive "folder is empty"), `ErrorState` (driven by `describeRequestError`:
  offline, 401, 402, 403, 404, generic), `NotFoundState` (folder 404),
  `OfflineBanner`, `PageLoader`, `SlowLoadNotice`, `RefreshErrorBanner`.
- Changed on this branch: `OfflineBanner` added to `PublicLayout`, so public pages
  show "You're offline". `AdminSubjectsPage` empty state moved to `EmptyState`, to
  match the other admin list pages.
- Left as inline text on purpose: the two card-level empties in `AdminOverviewPage`
  ("No notes uploaded yet", "No recent activity") and "No screenshot uploaded yet"
  in `AdminPaymentsPage`.
- `FolderGrid` and `MaterialGrid` return `null` when empty. Their parents render the
  empty state.
