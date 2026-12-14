# Material Symbols subset maintenance

The manifest lists only reviewed original-font ligatures for the landing and anonymous catalog-root scopes. It is not a list of all valid Material Symbols. The client and CSS keep their explicit original-font paths for names outside these lists. Do not use a CSS fallback font stack alone: a subset can have the Latin characters for a name without the ligature to shape it.

Normal builds verify both checked-in font hashes, the source-font blob, and exact runtime selectors/lists with Node only. Optional offline generation uses Python with FontTools' WOFF2 support (the previous generation environment used FontTools 4.61.1). From `client`:

```sh
python scripts/generate-icon-subset.py catalog /tmp/catalog-icons-candidate.woff2
node scripts/check-icon-subsets.mjs
```

Generation writes a new candidate file only. Different Brotli versions can compress identical glyphs differently. Before replacing a production subset, verify single-glyph shaping against the unchanged original, including filled/default variable axes, then record the new asset hash and run cold-cache browser tests for the exact scope, original fallback, and adjacent routes. Retain the license and use a new asset path if bytes change. Authenticated pages, protected resources, and COA are outside this tooling milestone; no new render scope or new runtime package is introduced.
