#!/usr/bin/env python3
"""Side-by-side Markdown table of candidate products (JSON list, fs_products field names).

A price is shown only with a source and an ISO date, and is flagged when its validity date has passed.
Cells with no data say "not stated". Products in different currencies are listed but never ranked together.
Usage: compare_products.py products.json [--spec KEY ...] [--today YYYY-MM-DD]
"""
import argparse, datetime, json, re

NS = "not stated"


def price(p, today):
    v = p.get("selling_price") if p.get("selling_price") is not None else p.get("purchase_price")
    if v is None:
        return NS, None
    if not p.get("price_source") or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(p.get("price_date") or "")):
        return "unusable (no source or date)", None
    kind = "selling" if p.get("selling_price") is not None else "purchase"
    expired = p.get("price_valid_until") and p["price_valid_until"] < today
    label = f"{v} {p.get('currency')} {kind}, {p['price_source']}, {p['price_date']}" + (" EXPIRED" if expired else "")
    return label, None if expired else (p.get("currency"), kind, float(v))


def table(products, specs, today):
    names = [p.get("name_en") or p.get("name_ar") or p.get("model") or p.get("sku") or "?" for p in products]
    keys = specs or sorted({k for p in products for k in (p.get("specs") or {})})
    esc = lambda v: str(v).replace("|", "\\|").replace("\n", " ") if v not in (None, "") else NS
    prices = [price(p, today) for p in products]
    rows = [("Brand / model", [" / ".join(x for x in (p.get("brand"), p.get("model")) if x) for p in products]),
            ("SKU", [p.get("sku") for p in products]),
            ("Dimensions", [p.get("dimensions") for p in products]),
            *[(k, [(p.get("specs") or {}).get(k) for p in products]) for k in keys],
            ("Availability", [p.get("availability") for p in products]),
            ("Lead time (days)", [p.get("lead_time_days") for p in products]),
            ("Price", [x[0] for x in prices]),
            ("Datasheet / source", [p.get("datasheet_url") or p.get("source_url") for p in products])]
    out = ["| | " + " | ".join(map(esc, names)) + " |", "|---" * (len(names) + 1) + "|"]
    out += [f"| {k} | " + " | ".join(map(esc, v)) + " |" for k, v in rows]
    groups = {x[1][:2] for x in prices if x[1]}
    usable = [(x[1][2], n) for x, n in zip(prices, names) if x[1]]
    if len(groups) > 1:
        out.append("\nPrices are not ranked: they differ in currency or price type (selling/purchase).")
    elif len(usable) > 1:
        out.append("\nLowest usable price: " + min(usable)[1])
    return "\n".join(out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file")
    ap.add_argument("--spec", action="append", default=[])
    ap.add_argument("--today", default=datetime.date.today().isoformat())
    a = ap.parse_args()
    print(table(json.load(open(a.file, encoding="utf-8")), a.spec, a.today))
