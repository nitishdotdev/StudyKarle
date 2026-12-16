#!/usr/bin/env python3
"""Offline academic triage. Never emits extracted text or verifies publication rights."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import stat
import subprocess
import tempfile
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

ENGINE = 2
MAX_BYTES = 64 * 1024**2
MAX_TEXT = 8 * 1024**2
MAX_PAGES = 36
MAX_OCR = 4
JPEG_HEADER_BYTES = 2 * 1024**2
JPEG_FILE_BYTES = 16 * 1024**2
JPEG_MAX_DIMENSION = 6000
JPEG_MAX_PIXELS = 16_000_000
ID = re.compile(r"[A-Za-z0-9_-]{1,180}\Z")
VERSION = re.compile(r"[a-f0-9]{64}\Z")
MD5 = re.compile(r"[a-f0-9]{32}\Z")
# Verified academic code families, not arbitrary identifiers or OCR strings.
CODE = re.compile(r"\b(BCS|BCC|BAS|BVE|BOE|KCS|KAS|KVE|KEE|REE|KNC|KEC|EAS|BME)\s*[- ]?\s*(\d{3})([A-Z]?)\b", re.I)
SCHEMES = {
    "BCS301": "AKTU 2023–24 CSE v3", "BCS302": "AKTU 2023–24 CSE v3",
    "BCS303": "AKTU 2023–24 CSE v3", "BAS303": "AKTU 2023–24 CSE v3",
    "BAS403": "AKTU 2023–24 CSE v3", "KCS301": "AKTU 2019–20 CSE scheme",
    "KAS302": "AKTU 2019–20 CSE scheme", "KAS402": "AKTU 2019–20 CSE scheme",
}
EXAM = re.compile(r"\b(?:theory\s+(?:examination|exam)|(?:semester|university)\s+examination)\b", re.I)
SESSION = re.compile(r"\b(20(?:1[0-9]|2[0-9]|3[0-5]))\s*[-–—/]\s*(?:20)?(\d{2})\b")
IDENTITY_LABEL = r"(?:roll(?:[\s-]*(?:no\.?|number))?|enrol{1,2}ment(?:\s*(?:no\.?|number))?|registration(?:\s*(?:no\.?|number))?|student\s*(?:id|name)|candidate(?:'s)?\s*name|(?:email|mobile|phone)(?:\s*(?:address|no\.?|number))?|signature)"
FIELD = re.compile(r"\b" + IDENTITY_LABEL + r"\s*[:=][ \t]*([^\r\n]{0,96})", re.I)
LOOSE_ID = re.compile(r"\b(?:roll|enrol{1,2}ment|registration|student id)\s*(?:no\.?|number)?[ \t._:-]*\d[\d -]{4,}", re.I)
KINDS = {"theory-paper-candidate", "paper-bundle-candidate", "mixed-assessment",
         "internal-assessment", "practice-or-question-bank", "notes-or-revision",
         "unclassified"}
FORMATS = {"pdf", "docx", "pptx", "jpeg", "unsupported"}
BASE_STATES = {"complete", "incomplete", "unsupported", "unavailable"}
PRIVACY = {"potential-filled-field", "manual-review-required", "no-signal-observed"}


def bounded():
    for kind, value in ((resource.RLIMIT_AS, 512 * 1024**2),
                        (resource.RLIMIT_FSIZE, 20 * 1024**2),
                        (resource.RLIMIT_CPU, 18),
                        (resource.RLIMIT_NOFILE, 64)):
        resource.setrlimit(kind, (value, value))


def capture(args, timeout=20, limit=MAX_TEXT):
    try:
        with tempfile.TemporaryFile() as f:
            p = subprocess.run(args, stdout=f, stderr=subprocess.DEVNULL,
                               stdin=subprocess.DEVNULL, timeout=timeout, preexec_fn=bounded)
            if p.returncode or f.tell() > limit:
                return None
            f.seek(0)
            return f.read().decode("utf-8", errors="replace")
    except (OSError, subprocess.SubprocessError):
        return None


def pdf_pages(path, ocr):
    info = capture(["pdfinfo", str(path)], limit=32768)
    m = re.search(r"^Pages:\s*(\d+)$", info or "", re.M)
    if not m or int(m[1]) < 1:
        return [], "unavailable", True
    count = int(m[1])
    form = not bool(re.search(r"^Form:\s*none$", info, re.M | re.I))
    text = capture(["pdftotext", "-f", "1", "-l", str(min(count, MAX_PAGES)),
                    "-layout", "-enc", "UTF-8", str(path), "-"])
    if text is None:
        return [], "unavailable", True
    pages = text.removesuffix("\f").split("\f")
    expected = min(count, MAX_PAGES)
    if len(pages) != expected:
        return [], "incomplete", True
    low = [i for i, x in enumerate(pages) if len(re.findall(r"\w", x)) < 30]
    # An image can contain an overlaid filled field even on a page with text.
    images = capture(["pdfimages", "-list", str(path)], limit=262144)
    image_pages = {int(n) - 1 for n in re.findall(r"^\s*(\d+)\s+\d+", images or "", re.M)}
    has_images = images is None or bool(image_pages)
    candidates = list(dict.fromkeys([*low, *sorted(i for i in image_pages if 0 <= i < len(pages))]))
    if ocr and candidates and shutil.which("tesseract") and shutil.which("pdftoppm"):
        with tempfile.TemporaryDirectory(prefix="academic-ocr-") as tmp:
            for i in candidates[:MAX_OCR]:
                p = str(i + 1)
                target = str(Path(tmp) / p)
                try:
                    result = subprocess.run(["pdftoppm", "-f", p, "-l", p, "-scale-to", "1700",
                                             "-singlefile", "-png", str(path), target],
                                            timeout=10, stdout=subprocess.DEVNULL,
                                            stderr=subprocess.DEVNULL, preexec_fn=bounded)
                except (OSError, subprocess.SubprocessError):
                    continue
                if result.returncode == 0:
                    pages[i] += "\n" + (capture(["tesseract", target + ".png", "stdout", "-l", "eng"],
                                                timeout=20, limit=131072) or "")
    incomplete = count > MAX_PAGES or any(len(re.findall(r"\w", x)) < 30 for x in pages)
    return pages, "incomplete" if incomplete else "complete", bool(form or has_images or low or incomplete)


def office_pages(path, fmt):
    pages = []
    try:
        with zipfile.ZipFile(path) as z:
            if len(z.infolist()) > 4000:
                return [], "unavailable", True
            all_names = z.namelist()
            names = ["word/document.xml"] if fmt == "docx" else [
                n for n in all_names if re.fullmatch(r"ppt/slides/slide[1-9]\d{0,3}\.xml", n)]
            names.sort(key=lambda n: int(re.search(r"(\d+)\.xml$", n)[1]) if fmt == "pptx" else 0)
            if not names or len(set(all_names)) != len(all_names):
                return [], "unavailable", True
            # Do not resolve relationships, external references, macros, or embedded media.
            total = 0
            for name in names[:MAX_PAGES]:
                entry = z.getinfo(name)
                total += entry.file_size
                if total > MAX_TEXT:
                    return [], "incomplete", True
                xml = z.read(entry)
                if re.search(br"<!\s*(?:DOCTYPE|ENTITY)", xml.replace(b"\0", b""), re.I):
                    return [], "unavailable", True
                root = ET.fromstring(xml)
                pages.append("\n".join(" ".join(e.text or "" for e in p.iter()
                                               if e.tag.endswith("}t"))
                                       for p in root.iter() if p.tag.endswith("}p")))
            # Any auxiliary package part may carry identity data, including
            # headers, footnotes, notes masters, metadata and external link targets.
            # Do not parse or resolve it. The academic hints come from the
            # primary parts only; a human must review the rest of the package.
            inspected = set(names[:MAX_PAGES])
            extra = any(not entry.is_dir() and entry.filename not in inspected
                        for entry in z.infolist())
    except (OSError, KeyError, RuntimeError, ValueError, zipfile.BadZipFile, ET.ParseError):
        return [], "unavailable", True
    incomplete = len(names) > MAX_PAGES or not any(x.strip() for x in pages)
    return pages, "incomplete" if incomplete else "complete", bool(extra or incomplete)


def hints(pages, state, uncertain):
    codes, headers = set(), set()
    detected, internal, practice, notes = False, False, False, False
    for page in pages:
        page = unicodedata.normalize("NFKC", page)
        # Drop any possible identity field line before extracting academic hints.
        content = [line if not (FIELD.search(line) or LOOSE_ID.search(line)) else ""
                   for line in page.splitlines()]
        for m in CODE.finditer("\n".join(content)):
            codes.add("".join(m.groups()).upper())
        head = "\n".join(content[:18])[:2400]
        head_codes = {"".join(m.groups()).upper() for m in CODE.finditer(head)}
        years = {f"{m[1]}–{m[2]}" for m in SESSION.finditer(head)
                 if (int(m[1]) + 1) % 100 == int(m[2])}
        is_internal = bool(re.search(r"\b(?:pre[- ]university|sessional|internal assessment|mid[- ]term)\b", head, re.I))
        internal |= is_internal
        if EXAM.search(head) and not is_internal and len(head_codes) == 1 and len(years) == 1:
            headers.add((next(iter(head_codes)), next(iter(years))))
        practice |= bool(re.search(r"\b(?:question bank|important questions|practice set|model paper)\b", head, re.I))
        notes |= bool(re.search(r"\b(?:lecture notes|revision guide|formula sheet|class notes|lab manual)\b", head, re.I))
        detected |= bool(LOOSE_ID.search(page)) or any(
            re.search(r"[A-Za-z0-9@]", m[1]) and
            not re.fullmatch(r"(?:[Xx]{2,}|[Nn]/[Aa]|[Nn]ame|[Nn]umber)", m[1].strip())
            for m in FIELD.finditer(page)
        )
    kind = ("mixed-assessment" if headers and (internal or practice) else
            "paper-bundle-candidate" if len(headers) > 1 else
            "theory-paper-candidate" if headers else
            "internal-assessment" if internal else
            "practice-or-question-bank" if practice else
            "notes-or-revision" if notes else "unclassified")
    return {
        "kind": kind,
        "confidence": ("high" if state == "complete" and headers and kind != "mixed-assessment"
                       else "medium" if state == "complete" and kind not in {"unclassified", "mixed-assessment"}
                       else "low"),
        "codes": sorted(codes)[:32],
        "schemeHints": sorted({SCHEMES[c] for c in codes if c in SCHEMES}),
        "examHeaderHints": [{"code": c, "session": y} for c, y in sorted(headers)[:36]],
        "privacy": ("potential-filled-field" if detected else "manual-review-required"
                    if uncertain or state != "complete" else "no-signal-observed"),
    }


def inside(root, relative):
    name = Path(relative)
    if name.is_absolute() or not name.parts or any(x == ".." for x in name.parts):
        raise ValueError("invalid source path")
    p = root
    for part in name.parts:
        p /= part
        if p.is_symlink():
            raise ValueError("symbolic links are not permitted")
    if not p.resolve().is_relative_to(root) or not p.is_file() or not stat.S_ISREG(p.stat().st_mode):
        raise ValueError("invalid source file")
    return p


def fingerprint(path):
    sha, md5 = hashlib.sha256(), hashlib.md5(usedforsecurity=False)
    n = 0
    with path.open("rb") as f:
        while block := f.read(512 * 1024):
            n += len(block)
            if n > MAX_BYTES:
                return None, None
            sha.update(block)
            md5.update(block)
    return sha.hexdigest(), md5.hexdigest()


def jpeg_shape(path):
    if path.stat().st_size > JPEG_FILE_BYTES:
        return None
    with path.open("rb") as f:
        data = f.read(JPEG_HEADER_BYTES)
    if not data.startswith(b"\xff\xd8"):
        return None
    pos = 2
    shape = None
    while pos < len(data) and data[pos] == 255:
        while pos < len(data) and data[pos] == 255:
            pos += 1
        if pos + 2 >= len(data):
            return None
        marker = data[pos]
        pos += 1
        if marker in {0, 1, 216, 217, *range(208, 216)}:
            return None
        length = int.from_bytes(data[pos:pos+2], "big")
        if length < 2 or pos + length > len(data):
            return None
        if marker == 218:  # require a scan after one well-formed frame header
            if length < 8 or pos + length == len(data):
                return None
            return shape
        if marker in {195, 197, 198, 199, 201, 202, 203, 205, 206, 207, 220}:
            return None  # unsupported frame coding or late dimension declaration
        if marker in {192, 193, 194}:  # baseline, extended sequential, progressive
            if shape is not None or length < 8 or data[pos+2] != 8:
                return None
            height = int.from_bytes(data[pos+3:pos+5], "big")
            width = int.from_bytes(data[pos+5:pos+7], "big")
            components = data[pos+7]
            if (components not in {1, 3, 4} or length != 8 + 3 * components
                    or not (0 < height <= JPEG_MAX_DIMENSION and 0 < width <= JPEG_MAX_DIMENSION)
                    or width * height > JPEG_MAX_PIXELS):
                return None
            shape = (width, height)
        pos += length
    return None


def jpeg_pages(path, ocr):
    if jpeg_shape(path) is None:
        return [], "unavailable", True
    if not ocr:
        return [], "incomplete", True
    if not shutil.which("tesseract"):
        return [], "unavailable", True
    value = capture(["tesseract", str(path), "stdout", "-l", "eng"], limit=131072)
    # OCR can miss handwriting and orientation. Never clear an image on a
    # negative result, even if some text was decoded successfully.
    return ([value], "incomplete", True) if value and value.strip() else ([], "unavailable", True)


def classify(path, ocr):
    fmt = path.suffix.lower()[1:]
    if fmt == "jpg":
        fmt = "jpeg"
    pages, state, uncertain = (pdf_pages(path, ocr) if fmt == "pdf" else
                                office_pages(path, fmt) if fmt in {"docx", "pptx"} else
                                jpeg_pages(path, ocr) if fmt == "jpeg" else
                                ([], "unsupported", True))
    return {"format": fmt if fmt in FORMATS else "unsupported", "extraction": state,
            **hints(pages, state, uncertain)}


def cached_record(prior, sha, ocr):
    if not isinstance(prior, dict) or prior.get("engine") != ENGINE or prior.get("sha256") != sha or prior.get("ocrRequested") is not ocr:
        return None
    if prior.get("extraction") not in BASE_STATES or prior.get("format") not in FORMATS or \
       prior.get("kind") not in KINDS or prior.get("privacy") not in PRIVACY or \
       prior.get("confidence") not in {"low", "medium", "high"}:
        return None
    if prior["format"] == "jpeg" and (prior["privacy"] == "no-signal-observed"
                                     or prior["extraction"] == "complete"):
        return None
    codes = prior.get("codes")
    if not isinstance(codes, list) or not all(isinstance(x, str) and CODE.fullmatch(x) for x in codes) or len(codes) > 32:
        return None
    headers = prior.get("examHeaderHints")
    if not isinstance(headers, list) or len(headers) > 36:
        return None
    clean = []
    for h in headers:
        if not isinstance(h, dict) or h.get("code") not in codes or not isinstance(h.get("session"), str):
            return None
        year = SESSION.fullmatch(h["session"])
        if not year or (int(year[1]) + 1) % 100 != int(year[2]):
            return None
        clean.append({"code": h["code"], "session": f"{year[1]}–{year[2]}"})
    return {**{k: prior[k] for k in ("format", "extraction", "kind", "privacy", "confidence")},
            "codes": codes, "schemeHints": sorted({SCHEMES[c] for c in codes if c in SCHEMES}),
            "examHeaderHints": clean}


def review(inventory, manifest, root, prior, ocr):
    rows = {}
    for row in inventory["rows"]:
        if row.get("kind") != "file":
            continue
        uid, version = row["nodeId"], row["version"]
        if not ID.fullmatch(uid) or not VERSION.fullmatch(version) or uid in rows:
            raise ValueError("invalid inventory record")
        if row.get("status") == "unreviewed":
            rows[uid] = row
    inputs = {}
    for record in manifest:
        uid, v = record["nodeId"], record["version"]
        if uid in inputs or uid not in rows or not VERSION.fullmatch(v) or not MD5.fullmatch(record["md5"]):
            raise ValueError("invalid or duplicate manifest record")
        inputs[uid] = {**record, "file": inside(root, record["path"])}
    previous = {x.get("nodeId"): x for x in prior.get("records", []) if isinstance(x, dict)}
    results = []
    for uid, row in rows.items():
        v, item = row["version"], inputs.get(uid)
        baseline = {"nodeId": uid, "version": v, "rights": "unverified",
                    "authenticity": "unverified", "engine": ENGINE, "ocrRequested": ocr}
        old = previous.get(uid, {})
        old_sha = old.get("sha256")
        old_ocr = old.get("ocrRequested")
        carried = (cached_record(old, old_sha, old_ocr)
                   if old.get("version") == v and isinstance(old_ocr, bool)
                   and isinstance(old_sha, str) and VERSION.fullmatch(old_sha)
                   and old.get("providerChecksumMatched") is True else None)
        if not item and carried:
            results.append({**baseline, **carried, "sha256": old_sha, "ocrRequested": old_ocr,
                            "providerChecksumMatched": True, "state": "candidate-carried-forward"})
            continue
        if not item or v != item["version"]:
            results.append({**baseline, "state": "awaiting-source" if not item else "stale-inventory-version",
                            "queue": "source-needed"})
            continue
        sha, md5 = fingerprint(item["file"])
        if not sha or md5 != item["md5"]:
            results.append({**baseline, "state": "size-bound" if not sha else "checksum-mismatch",
                            "queue": "source-needed"})
            continue
        cached = (cached_record(old, sha, ocr) if old.get("version") == v
                  and old.get("extraction") == "complete" else None)
        if cached and cached["format"] != item["file"].suffix.lower()[1:]:
            cached = None
        finding = cached or classify(item["file"], ocr)
        if (finding["format"] == "jpeg" and carried and old_sha == sha
                and carried["privacy"] == "potential-filled-field"):
            finding["privacy"] = "potential-filled-field"
        if not cached and fingerprint(item["file"]) != (sha, md5):
            results.append({**baseline, "state": "source-changed-during-review", "queue": "source-needed"})
            continue
        results.append({**baseline, **finding, "sha256": sha, "providerChecksumMatched": True,
                        "state": "candidate-reused" if cached else "candidate-reviewed-by-machine"})
    groups = {}
    for r in results:
        if r.get("sha256"):
            r["queue"] = ("hold-pending-human-review" if r["privacy"] == "potential-filled-field"
                          else "privacy-manual-review" if r["privacy"] == "manual-review-required"
                          else "academic-manual-review")
            groups.setdefault(r["sha256"], []).append(r["nodeId"])
    # Identical bytes inherit only the conservative hold queue, never a rights decision.
    held = {r.get("sha256") for r in results if r["queue"] == "hold-pending-human-review"}
    for r in results:
        if (digest := r.get("sha256")) and len(groups[digest]) > 1:
            r["exactDuplicateCount"] = len(groups[digest])
            if digest in held:
                r["queue"] = "hold-pending-human-review"
    return {"schemaVersion": ENGINE, "records": results}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ("inventory", "manifest", "root", "output"):
        ap.add_argument("--" + name, type=Path, required=True)
    ap.add_argument("--prior", type=Path)
    ap.add_argument("--ocr", action="store_true")
    args = ap.parse_args()
    try:
        root = args.root.resolve(strict=True)
        if not root.is_dir() or args.root.is_symlink():
            raise ValueError("invalid staging root")
        output = args.output
        if not output.resolve().is_relative_to(root) or output.parent.resolve() != root or output.exists() or output.is_symlink():
            raise ValueError("require a fresh output directly under the private staging directory")
        def load(p):
            with p.open(encoding="utf-8") as f:
                return json.load(f)
        result = review(load(args.inventory), load(args.manifest), root,
                        load(args.prior) if args.prior else {}, args.ocr)
        with os.fdopen(os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600),
                       "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print(f"Saved private queue with {len(result['records'])} records.")
    except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError, IndexError):
        ap.exit(2, "Private triage failed. Check inventory, manifest, staging paths and prerequisites.\n")


if __name__ == "__main__":
    main()
