#!/usr/bin/env python3
"""Checks draft BOQ items against the rules of public.fs_boq_items, then prints totals per tier.

Usage: validate_boq.py items.json|items.csv --currency USD|SYP
Columns use the database names (item_code, description, unit, quantity, waste_pct, material_cost, ...).
ERROR = the database would reject it, or it breaks a project rule. WARN = a gap the proposal must show as open.
Exit code 1 when there is any ERROR.
"""
import argparse, csv, json, pathlib, re, sys
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

ROOT = pathlib.Path(__file__).resolve().parents[4]
COSTS = ("material_cost", "labor_cost", "equipment_cost", "transport_cost")


def enum(name):
    """Read the allowed values from the app source, so this script cannot drift from it."""
    src = (ROOT / "src/lib/studio.ts").read_text(encoding="utf-8")
    m = re.search(rf"export const {name} = \[(.*?)\] as const", src, re.S)
    if not m:
        sys.exit(f"ERROR {name} not found in src/lib/studio.ts")
    return re.findall(r'"([^"]+)"', m.group(1))


def load(path):
    text = pathlib.Path(path).read_text(encoding="utf-8-sig")
    if path.lower().endswith(".csv"):
        return list(csv.DictReader(text.splitlines()))
    return json.loads(text)


def validate(items, currency):
    units, tiers = enum("UNITS"), enum("TIERS")
    errors, warns, seen = [], [], set()
    cents = lambda d: d.quantize(Decimal("0.01"), ROUND_HALF_UP)
    base = {"price": Decimal(0), "cost": Decimal(0)}
    per = {}
    for n, it in enumerate(items, 1):
        code = str(it.get("item_code") or "").strip()
        tag = code or f"row {n}"
        err = lambda m: errors.append(f"{tag}: {m}")
        warn = lambda m: warns.append(f"{tag}: {m}")
        num = {}
        for k in ("quantity", "waste_pct", "selling_unit_price", *COSTS):
            raw = it.get(k)
            try:
                num[k] = Decimal(str(raw)) if raw not in (None, "") else Decimal(0)
                if not num[k].is_finite():
                    raise InvalidOperation
            except InvalidOperation:
                err(f"{k} is not a number: {raw!r}")
                num[k] = Decimal(0)
            if num[k] < 0:
                err(f"{k} is negative")
        if not 1 <= len(code) <= 40:
            err("item_code must have 1-40 characters")
        elif code in seen:
            err("item_code is used twice")
        seen.add(code)
        if not 1 <= len(str(it.get("description") or "").strip()) <= 600:
            err("description must have 1-600 characters")
        if it.get("unit") not in units:
            err(f"unit {it.get('unit')!r} is not one of {', '.join(units)}")
        if num["waste_pct"] > 100:
            err("waste_pct is above 100")
        if it.get("currency") != currency:
            err(f"currency {it.get('currency')!r} differs from the file currency {currency}: never mix or convert")
        tier = it.get("tier") or None
        if tier and tier not in tiers:
            err(f"tier {tier!r} is not one of {', '.join(tiers)}")
        if num["quantity"] == 0:
            warn("quantity is 0")
        if not it.get("quantity_source"):
            warn("no quantity_source")
        if num["selling_unit_price"] == 0:
            warn("no selling price")
        if (num["selling_unit_price"] or any(num[c] for c in COSTS)) and not it.get("price_basis"):
            warn("price or cost without price_basis (source and date)")
        if it.get("spec_status") != "approved":
            warn("specification not approved")
        net = num["quantity"] * (1 + num["waste_pct"] / 100)
        bucket = base if not tier else per.setdefault(tier, {"price": Decimal(0), "cost": Decimal(0)})
        bucket["price"] += cents(net * num["selling_unit_price"])
        bucket["cost"] += cents(net * sum(num[c] for c in COSTS))
    totals = {"common": base, **{t: {k: base[k] + per[t][k] for k in base} for t in tiers if t in per}}
    return errors, warns, totals


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("--currency", required=True, choices=["USD", "SYP"])
    a = ap.parse_args()
    items = load(a.file)
    errors, warns, totals = validate(items, a.currency)
    for e in errors:
        print("ERROR", e)
    for w in warns:
        print("WARN ", w)
    print(f"{len(items)} items, {len(errors)} errors, {len(warns)} open points")
    if errors:
        print("Totals withheld until the errors are fixed.")
        sys.exit(1)
    for name, t in totals.items():
        print(f"{name}: selling {t['price']:.2f} {a.currency} | internal cost {t['cost']:.2f} {a.currency}")


if __name__ == "__main__":
    main()
