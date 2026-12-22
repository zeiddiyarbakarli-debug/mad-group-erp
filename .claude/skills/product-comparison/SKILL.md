---
name: product-comparison
description: Use when choosing between two or more products or alternatives for a room or BOQ item, or when a client asks why one option was proposed over another.
---

# Product comparison

Compare on the requirement, using stated data only, and make the gaps visible.

## Steps

1. Fix the criteria before looking at products: hard requirements (size, wet-area use, voltage) first, then preferences.
2. Put the candidates in a JSON list with `fs_products` field names, and run:
   `python3 .claude/skills/product-comparison/scripts/compare_products.py work/products.json --spec "FIELD"`
   Missing data prints as "not stated". A price without source and date prints as unusable. Prices are not ranked across currencies or between selling and purchase prices.
3. Drop candidates that fail a hard requirement and say which one. "Not stated" on a hard requirement is an open question for the supplier, not a pass.
4. Recommend one, with the reason, the main compromise and what would change the choice.

## Result

Recommendation, table, open questions. In a client-facing version remove purchase prices, internal costs and margin.

Options for one room become alternatives in `fs_room_products`. Whole-project options are tiers (`essential`, `premium`, `signature`) on BOQ items; items without a tier are common to all.
