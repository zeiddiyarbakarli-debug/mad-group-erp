#!/usr/bin/env python3
"""Room quantities from measured dimensions. Same formulas and rounding as roomMetrics() in src/lib/studio.ts.

Input (file or stdin): JSON list of rooms:
  {"name": "...", "length_m": 5, "width_m": 4, "height_m": 3, "openings_area_m2": 2.5, "measure_source": "site_survey"}
Output: JSON list with floor, ceiling, wall, perimeter, plus what is missing. Missing inputs give null, never a guess.
Optional --waste PCT adds *_net values (quantity x (1 + waste/100)); there is no default waste.
"""
import argparse, json, math, sys


def r2(x):  # JavaScript Math.round, so both implementations agree on .005 cases
    return math.floor(x * 100 + 0.5) / 100


def metrics(room):
    l, w, h = (room.get(k) or None for k in ("length_m", "width_m", "height_m"))
    for k, v in (("length_m", l), ("width_m", w), ("height_m", h), ("openings_area_m2", room.get("openings_area_m2"))):
        if v is not None and (isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0):
            raise ValueError(f"{room.get('name', '?')}: {k} must be a positive number, got {v!r}")
    out = {"name": room.get("name"), "floor": None, "ceiling": None, "wall": None, "perimeter": None,
           "measure_source": room.get("measure_source") or "unverified", "missing": [], "warnings": []}
    out["missing"] = [k for k, v in (("length_m", l), ("width_m", w), ("height_m", h)) if v is None]
    if l and w:
        out["floor"] = out["ceiling"] = r2(l * w)
        out["perimeter"] = r2(2 * (l + w))
        if h:
            gross = 2 * (l + w) * h
            openings = room.get("openings_area_m2") or 0
            out["wall"] = max(0, r2(gross - openings))
            if openings > gross:
                out["warnings"].append("openings are larger than the walls")
            if room.get("openings_area_m2") is None:
                out["warnings"].append("openings not measured: wall area is gross")
    if out["measure_source"] == "unverified":
        out["warnings"].append("measurements are unverified")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file", nargs="?", help="JSON file (default: stdin)")
    ap.add_argument("--waste", type=float, help="waste percent stated by the user or a source (0-100)")
    a = ap.parse_args()
    if a.waste is not None and not 0 <= a.waste <= 100:
        ap.error("--waste must be between 0 and 100")
    rooms = json.load(open(a.file, encoding="utf-8") if a.file else sys.stdin)
    try:
        out = [metrics(r) for r in rooms]
    except ValueError as e:
        sys.exit(f"ERROR {e}")
    if a.waste is not None:
        for o in out:
            for k in ("floor", "ceiling", "wall"):
                o[k + "_net"] = None if o[k] is None else round(o[k] * (1 + a.waste / 100), 3)
    json.dump(out, sys.stdout, ensure_ascii=False, indent=2)
    print()


if __name__ == "__main__":
    main()
