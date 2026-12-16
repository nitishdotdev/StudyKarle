import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import zipfile
from unittest.mock import patch

p = Path(__file__).resolve().parents[1] / "scripts" / "triage-academic-inventory.py"
spec = importlib.util.spec_from_file_location("triage", p)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

VERSION = "a" * 64

def make_pdf(path, lines):
    query = "\n".join(f"({line}) Tj 0 -20 Td" for line in lines).encode()
    stream = b"BT /F1 14 Tf 40 800 Td " + query + b" ET"
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>",
               b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
               f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream",
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n"
    for x in offsets:
        pdf += f"{x:010} 00000 n \n".encode()
    pdf += f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    path.write_bytes(pdf)

class TriageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.inventory = {"rows": [
            {"nodeId": i, "kind": "file", "version": VERSION, "status": "unreviewed"}
            for i in ("alpha", "beta", "gamma")
        ]}
        self.path = self.root / "test.docx"
        with zipfile.ZipFile(self.path, "w") as z:
            z.writestr("word/document.xml", '<w:document xmlns:w="urn:test"><w:p><w:r><w:t>Data Structures question bank</w:t></w:r></w:p></w:document>')
        self.md5 = hashlib.md5(self.path.read_bytes(), usedforsecurity=False).hexdigest()

    def rec(self, uid="alpha", path="test.docx", checksum=None, version=VERSION):
        return {"nodeId": uid, "version": version, "md5": checksum if checksum is not None else self.md5, "path": path}

    def run_review(self, records, prior=None):
        return m.review(self.inventory, records, self.root, prior or {}, False)

    def test_metadata_only_exact_duplicate_and_incremental(self):
        first = self.run_review([self.rec(), self.rec("beta")])
        alpha, beta, gamma = first["records"]
        self.assertEqual(alpha["kind"], "practice-or-question-bank")
        self.assertEqual(alpha["exactDuplicateCount"], 2)
        self.assertEqual(beta["rights"], "unverified")
        self.assertEqual(gamma["state"], "awaiting-source")
        second = self.run_review([self.rec()], first)["records"]
        self.assertEqual([r["state"] for r in second],
                         ["candidate-reused", "candidate-carried-forward", "awaiting-source"])
        self.assertEqual(second[0]["exactDuplicateCount"], 2)
        self.assertNotIn("Data Structures", json.dumps(second))

    def test_stale_and_checksum_mismatch(self):
        first = self.run_review([self.rec()])
        self.inventory["rows"][0]["version"] = "c" * 64
        self.assertEqual(self.run_review([], first)["records"][0]["state"], "awaiting-source")
        stale = self.run_review([self.rec()])["records"][0]
        self.assertEqual(stale["state"], "stale-inventory-version")
        bad = self.run_review([self.rec(checksum="0" * 32, version="c" * 64)])["records"][0]
        self.assertEqual(bad["state"], "checksum-mismatch")
        self.assertNotIn("sha256", bad)

    def test_reject_outside_links_and_duplicates(self):
        (self.root / "alias.docx").symlink_to(self.path)
        for path in ("../outside.pdf", str(self.path), "alias.docx"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.run_review([self.rec(path=path)])
        with self.assertRaises(ValueError):
            self.run_review([self.rec(), self.rec()])

    def test_prior_unrecognized_free_text_cannot_escape(self):
        prior = self.run_review([self.rec()])
        prior["records"][0]["private"] = "NEVER-PRINT-NAME"
        prior["records"][0]["schemeHints"] = ["NEVER-PRINT-NAME"]
        self.assertNotIn("NEVER-PRINT-NAME", json.dumps(self.run_review([], prior)))

    def test_office_uninspected_parts_cannot_pass_privacy_triage(self):
        cases = {
            "docx": ("word/document.xml", [
                "word/header1.xml", "word/footer1.xml", "word/endnotes.xml",
                "word/footnotes.xml", "customXml/item1.xml", "docProps/custom.xml",
            ]),
            "pptx": ("ppt/slides/slide1.xml", [
                "ppt/notesSlides/notesSlide1.xml", "ppt/notesMasters/notesMaster1.xml",
                "ppt/slideLayouts/slideLayout1.xml", "ppt/slideMasters/slideMaster1.xml",
            ]),
        }
        for fmt, (primary, extras) in cases.items():
            for extra in extras:
                with self.subTest(extra=extra):
                    f = self.root / ("uninspected." + fmt)
                    with zipfile.ZipFile(f, "w") as z:
                        z.writestr(primary, '<r xmlns="urn:test"><p><t>Data Structures question bank</t></p></r>')
                        z.writestr(extra, '<r xmlns="urn:test"><p><t>Roll Number: 123456789</t></p></r>')
                    finding = m.classify(f, False)
                    self.assertEqual(finding["privacy"], "manual-review-required")
                    self.assertNotIn("123456789", json.dumps(finding))

    def jpeg_fixture(self, width=600, height=500, suffix=".jpg"):
        f = self.root / ("image" + suffix)
        sof = b"\xff\xd8\xff\xc0\x00\x0b\x08"
        f.write_bytes(sof + height.to_bytes(2, "big") + width.to_bytes(2, "big")
                      + b"\x01\x01\x11\x00\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00\x07\xff\xd9")
        return f

    def test_jpeg_never_clears_even_if_ocr_reads_clean_text(self):
        f = self.jpeg_fixture()
        with patch.object(m, "capture", return_value="BCS301 Data Structures question bank"), \
             patch.object(m.shutil, "which", return_value="/synthetic/tesseract"):
            finding = m.classify(f, True)
        self.assertEqual(finding["format"], "jpeg")
        self.assertEqual(finding["kind"], "practice-or-question-bank")
        self.assertEqual(finding["privacy"], "manual-review-required")
        self.assertEqual(finding["extraction"], "incomplete")
        self.assertEqual(m.classify(f, False)["privacy"], "manual-review-required")

    def test_jpeg_strict_bounds_before_ocr(self):
        for width, height in [(6001, 200), (5000, 5000), (0, 100)]:
            f = self.jpeg_fixture(width, height, ".jpeg")
            with patch.object(m, "capture") as call:
                finding = m.classify(f, True)
                call.assert_not_called()
            self.assertEqual(finding["extraction"], "unavailable")
        f = self.jpeg_fixture(suffix=".jpeg")
        payload = f.read_bytes()
        second_frame = payload[2:15]
        f.write_bytes(payload[:15] + second_frame + payload[15:])
        with patch.object(m, "capture") as call:
            self.assertEqual(m.classify(f, True)["extraction"], "unavailable")
            call.assert_not_called()
        f.write_bytes(b"not a JPEG")
        with patch.object(m, "capture") as call:
            self.assertEqual(m.classify(f, True)["extraction"], "unavailable")
            call.assert_not_called()
        f = self.jpeg_fixture(suffix=".jpeg")
        with patch.object(m, "JPEG_FILE_BYTES", 4), patch.object(m, "capture") as call:
            self.assertEqual(m.classify(f, True)["extraction"], "unavailable")
            call.assert_not_called()

    def test_jpeg_ocr_flags_but_never_emits_identity_or_clears_on_timeout(self):
        f = self.jpeg_fixture()
        checksum = hashlib.md5(f.read_bytes(), usedforsecurity=False).hexdigest()
        record = self.rec(path=f.name, checksum=checksum)
        with patch.object(m, "capture", side_effect=["Roll Number: 123456789", None]), \
             patch.object(m.shutil, "which", return_value="/synthetic/tesseract"):
            first = m.review(self.inventory, [record], self.root, {}, True)
            queue = first["records"][0]
            self.assertEqual(queue["queue"], "hold-pending-human-review")
            self.assertNotIn("123456789", json.dumps(first))
            timed_out = m.review(self.inventory, [record], self.root, first, True)["records"][0]
            self.assertEqual(timed_out["extraction"], "unavailable")
            self.assertEqual(timed_out["queue"], "hold-pending-human-review")

    def test_unsafe_office_format_or_missing_pdf_forces_review(self):
        x = self.root / "bad.docx"
        with zipfile.ZipFile(x,"w") as z:
            z.writestr("word/document.xml", '<!DOCTYPE t [<!ENTITY x "test">]><t>&x;</t>')
        z = m.classify(x, False)
        self.assertEqual(z["privacy"], "manual-review-required")
        self.assertEqual(z["extraction"], "unavailable")

    @unittest.skipUnless(all(shutil.which(x) for x in ("pdfinfo", "pdftotext", "pdfimages")), "Poppler required")
    def test_pdf_header_session_and_conservative_hold(self):
        f = self.root / "fixture.pdf"
        make_pdf(f, ["University Theory Examination 2024-25", "Computer Organization and Architecture BCS302",
                     "Roll Number: 123456789", "Explain one addressing mode."])
        md5 = hashlib.md5(f.read_bytes(), usedforsecurity=False).hexdigest()
        data = self.run_review([self.rec(path="fixture.pdf", checksum=md5), self.rec("beta", path="fixture.pdf", checksum=md5)])
        alpha, beta, _ = data["records"]
        self.assertEqual(alpha["examHeaderHints"], [{"code": "BCS302", "session": "2024–25"}])
        self.assertEqual(alpha["queue"], "hold-pending-human-review")
        self.assertEqual(beta["queue"], "hold-pending-human-review")
        self.assertNotIn("123456789", json.dumps(data))
        self.assertNotIn("fixture.pdf", json.dumps(data))

    def test_cli_does_not_overwrite_and_writes_owner_only(self):
        inv, manifest, queue = (self.root / name for name in ("inventory.json", "batch.json", "queue.json"))
        inv.write_text(json.dumps(self.inventory))
        manifest.write_text(json.dumps([self.rec()]))
        args = [sys.executable, str(p), "--inventory", str(inv), "--manifest", str(manifest),
                "--root", str(self.root), "--output", str(queue)]
        r = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.assertEqual(r.returncode, 0)
        self.assertNotIn("alpha", r.stdout)
        self.assertEqual(stat.S_IMODE(queue.stat().st_mode), 0o600)
        prior = queue.read_bytes()
        duplicate = subprocess.run(args, capture_output=True)
        self.assertEqual(duplicate.returncode, 2)
        self.assertEqual(queue.read_bytes(), prior)

    def test_identity_lines_do_not_yield_academic_hints(self):
        z = m.hints(["Theory Examination 2024-25\nStudent ID: BCS301\nRoll no: 867530900"], "complete", False)
        self.assertEqual(z["privacy"], "potential-filled-field")
        self.assertEqual(z["codes"], [])
        self.assertEqual(z["examHeaderHints"], [])
        self.assertNotIn("867530900",json.dumps(z))

    def test_practice_not_proof_and_blank_field(self):
        z = m.hints(["BCS301 Data Structure Question Bank 2024-25\nRoll No.: __________"], "complete", False)
        self.assertEqual(z["examHeaderHints"], [])
        self.assertEqual(z["privacy"], "no-signal-observed")
        self.assertEqual(z["kind"], "practice-or-question-bank")


if __name__ == "__main__":
    unittest.main()
