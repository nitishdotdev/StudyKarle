"""Generate a candidate only; requires fonttools[woff] and explicit output."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.subset import Options, Subsetter

base = Path(__file__).resolve().parent
manifest = json.loads((base / "icon-subsets.json").read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("scope", choices=manifest["scopes"])
parser.add_argument("output", type=Path)
args = parser.parse_args()
source = (base.parent / "public/fonts" / manifest["source"]["file"]).read_bytes()
header = f"blob {len(source)}\0".encode()
if hashlib.sha1(header + source).hexdigest() != manifest["source"]["gitBlob"]:
    parser.error("unreviewed source font")
font = TTFont(io.BytesIO(source), recalcTimestamp=False)
reverse = {glyph: chr(code) for code, glyph in font.getBestCmap().items() if 32 <= code < 127}
ligatures = {}
for lookup in font["GSUB"].table.LookupList.Lookup:
    for subtable in lookup.SubTable:
        subtable = getattr(subtable, "ExtSubTable", subtable)
        for initial, rules in getattr(subtable, "ligatures", {}).items():
            for rule in rules:
                sequence = [initial, *rule.Component]
                if all(glyph in reverse for glyph in sequence):
                    ligatures["".join(reverse[glyph] for glyph in sequence)] = rule.LigGlyph
scope = manifest["scopes"][args.scope]
names = scope["names"]
missing = sorted(set(names) - ligatures.keys())
if missing:
    parser.error(f"not present in original GSUB: {', '.join(missing)}")
options = Options()
options.layout_features = ["*"]
options.layout_closure = False
options.glyph_names = True
options.name_IDs = ["*"]
options.notdef_outline = True
client = Subsetter(options=options)
selected = {ligatures[name] for name in names}
if scope.get("preserveVariants"):
    # Disabling layout closure keeps unrelated ligatures out, but also drops
    # the FILL substitutions. Retain variants only for selected output glyphs.
    for lookup in font["GSUB"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            rules = getattr(getattr(table, "ExtSubTable", table), "mapping", {})
            selected.update(variant for original, variant in rules.items() if original in selected)
client.populate(glyphs=selected, text="".join(sorted(names)) + " ")
client.subset(font)
buffer = io.BytesIO()
font.save(buffer)
candidate = buffer.getvalue()
with args.output.open("xb") as destination:
    destination.write(candidate)
print(f"{args.output}: {len(candidate)} bytes, SHA-256 {hashlib.sha256(candidate).hexdigest()}")
