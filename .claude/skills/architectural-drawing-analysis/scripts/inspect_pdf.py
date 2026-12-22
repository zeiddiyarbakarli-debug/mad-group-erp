#!/usr/bin/env python3
"""Triage of a PDF drawing: per page size, text amount, embedded images, and any scale notes printed on it.

Tells you whether text can be extracted or the sheet is a scan that must be read by eye.
Usage: inspect_pdf.py drawing.pdf     Needs pypdf (scripts/dev/requirements-engineering.txt).
"""
import json, re, sys

SCALE = re.compile(r"\b1\s*[:/]\s*(?:5|10|20|25|50|75|100|125|200|250|500|1000)\b")
SHEETS = {"A4": (210, 297), "A3": (297, 420), "A2": (420, 594), "A1": (594, 841), "A0": (841, 1189)}


def inspect(path):
    from pypdf import PdfReader
    pages = []
    for n, p in enumerate(PdfReader(path).pages, 1):
        unit = float(p.get("/UserUnit", 1)) * 25.4 / 72
        w, h = float(p.mediabox.width) * unit, float(p.mediabox.height) * unit
        text = p.extract_text() or ""
        chars = len("".join(text.split()))
        try:
            images = len(p.images)
        except Exception:
            images = None
        sheet = next((k for k, s in SHEETS.items() if all(abs(a - b) <= 3 for a, b in zip(sorted((w, h)), s))), None)
        pages.append({"page": n, "size_mm": [round(w), round(h)], "sheet": sheet, "text_chars": chars, "images": images,
                      "likely_scan": chars < 20 and bool(images),
                      "scale_notes": sorted({re.sub(r"\s", "", m) for m in SCALE.findall(text)})})
    return pages


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] in ("-h", "--help"):
        sys.exit(__doc__)
    try:
        print(json.dumps(inspect(sys.argv[1]), indent=2))
    except ImportError:
        sys.exit("MISSING LIBRARY pypdf: install scripts/dev/requirements-engineering.txt in a virtual environment.")
