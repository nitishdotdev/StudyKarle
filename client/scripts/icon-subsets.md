# Material Symbols subset maintenance

The manifest lists reviewed ligatures for the landing page, signed-out catalog root, public search and sign-in form. It is not a list of all valid Material Symbols. The client and CSS keep their explicit original-font paths for names outside these lists. Do not use a CSS fallback font stack alone: a subset can have the Latin characters for a name without the ligature to shape it.

Normal builds verify the checked-in font hashes, the source-font blob, and exact runtime selectors/lists with Node only. Optional offline generation uses Python with FontTools' WOFF2 support (the previous generation environment used FontTools 4.61.1). From `client`:

```sh
python scripts/generate-icon-subset.py catalog /tmp/catalog-icons-candidate.woff2
python scripts/generate-icon-subset.py search /tmp/search-icons-candidate.woff2
python scripts/generate-icon-subset.py login /tmp/login-icons-candidate.woff2
node scripts/check-icon-subsets.mjs
```

Generation writes a new candidate file only. Different Brotli versions can compress identical glyphs differently. Before replacing a production subset, verify single-glyph shaping against the unchanged original, including filled/default variable axes, then record the new asset hash and run cold-cache browser tests for the exact scope, original fallback, and adjacent routes. Retain the license and use a new asset path if bytes change.

The public search scope covers the menu before and after session discovery. The separate signed-in search route and dashboards keep the full font. For search and login, `preserveVariants` retains the source font's conditional filled substitutions. Matching the width alone is not enough to prove a filled icon still has the correct outline.
