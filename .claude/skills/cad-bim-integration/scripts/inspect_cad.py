#!/usr/bin/env python3
"""Reads a DXF or IFC file and prints JSON facts: units, layers, entity counts, closed areas, texts / storeys, spaces.

DWG is a closed format: only its version is reported; ask for a DXF export instead.
Needs the libraries in scripts/dev/requirements-engineering.txt.
Usage: inspect_cad.py FILE [--unit-m 0.001]   (--unit-m: metres per drawing unit, when the DXF states none)
"""
import argparse, collections, json, pathlib, sys


def polygon_area(pts):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


def dxf(path, unit_m):
    import ezdxf
    from ezdxf import path as ezpath, units
    doc = ezdxf.readfile(path)
    msp = doc.modelspace()
    code = doc.header.get("$INSUNITS", 0)
    factor = unit_m or (units.conversion_factor(code, units.M) if code else None)
    areas, texts = [], []
    for e in msp:
        kind = e.dxftype()
        if kind in ("LWPOLYLINE", "POLYLINE") and (e.closed if kind == "LWPOLYLINE" else e.is_closed):
            pts = [(v.x, v.y) for v in ezpath.make_path(e).flattening(0.01 / factor if factor else 1)]
            a = polygon_area(pts)
            areas.append({"layer": e.dxf.layer, "area_drawing_units": round(a, 3),
                          "area_m2": round(a * factor**2, 3) if factor else None})
        elif kind in ("TEXT", "MTEXT"):
            t = (e.plain_text() if kind == "MTEXT" else e.dxf.text).strip()
            if t:
                texts.append({"layer": e.dxf.layer, "text": t[:200]})
    areas.sort(key=lambda x: -x["area_drawing_units"])
    warn = [] if factor else ["The file states no units: areas in m2 are withheld. Confirm the unit and pass --unit-m."]
    if len(areas) > 200 or len(texts) > 200:
        warn.append("Lists are cut to 200 entries; counts are complete.")
    return {"format": "DXF", "version": doc.dxfversion, "units": units.decode(code) if code else None, "metres_per_unit": factor,
            "layers": sorted(l.dxf.name for l in doc.layers), "entities": dict(collections.Counter(e.dxftype() for e in msp)),
            "closed_polylines": len(areas), "areas": areas[:200], "texts": texts[:200], "warnings": warn}


def ifc(path):
    import ifcopenshell
    import ifcopenshell.util.element as el
    import ifcopenshell.util.unit as un
    f = ifcopenshell.open(path)
    # Quantities are stored in the project's own units, so convert areas and volumes separately.
    scale = {k: un.calculate_unit_scale(f, k) for k in ("LENGTHUNIT", "AREAUNIT", "VOLUMEUNIT")} if f.by_type("IfcProject") else {}
    spaces = []
    for s in f.by_type("IfcSpace"):
        q = {}
        for group in el.get_psets(s, qtos_only=True).values():
            for k, v in group.items():
                if k != "id" and isinstance(v, (int, float)):
                    unit = "AREAUNIT" if "Area" in k else "VOLUMEUNIT" if "Volume" in k else "LENGTHUNIT"
                    q[k] = round(v * scale.get(unit, 1), 4)
        spaces.append({"name": s.Name, "long_name": s.LongName, "quantities_si": q})
    warn = [] if all(s["quantities_si"] for s in spaces) else ["Some spaces carry no quantities: re-export with base quantities."]
    if not spaces:
        warn = ["No IfcSpace found: the model has no rooms."]
    return {"format": "IFC", "version": f.schema, "metres_per_unit": scale.get("LENGTHUNIT"),
            "storeys": [{"name": s.Name, "elevation": s.Elevation} for s in f.by_type("IfcBuildingStorey")],
            "elements": dict(collections.Counter(e.is_a() for e in f.by_type("IfcElement"))), "spaces": spaces, "warnings": warn}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("--unit-m", type=float)
    a = ap.parse_args()
    ext = pathlib.Path(a.file).suffix.lower()
    try:
        if ext == ".dxf":
            out = dxf(a.file, a.unit_m)
        elif ext == ".ifc":
            out = ifc(a.file)
        elif ext == ".dwg":
            head = open(a.file, "rb").read(6).decode("ascii", "replace")
            sys.exit(f"UNSUPPORTED DWG (version {head}): export it as DXF or IFC from the authoring tool.")
        else:
            sys.exit(f"UNSUPPORTED {ext or 'file without extension'}: only DXF and IFC are read.")
    except ImportError as e:
        sys.exit(f"MISSING LIBRARY {e.name}: install scripts/dev/requirements-engineering.txt in a virtual environment.")
    json.dump(out, sys.stdout, ensure_ascii=False, indent=2)
    print()


if __name__ == "__main__":
    main()
