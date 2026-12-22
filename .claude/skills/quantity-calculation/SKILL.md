---
name: quantity-calculation
description: Use when computing floor, wall, ceiling or perimeter quantities from room dimensions, applying waste, or checking quantities already in a room schedule or BOQ.
---

# Quantity calculation

Every quantity carries its formula and its measurement source. A missing dimension gives no quantity.

## Steps

1. Collect rooms as JSON: `name`, `length_m`, `width_m`, `height_m`, `openings_area_m2`, `measure_source` (`unverified`, `from_drawing`, `site_survey`, `computed`).
2. Run `python3 .claude/skills/quantity-calculation/scripts/quantities.py work/rooms.json`. Formulas match `roomMetrics()` in `src/lib/studio.ts`:
   - floor = ceiling = L x W
   - wall = 2 x (L + W) x H - openings
   - perimeter = 2 x (L + W)
3. Read `missing` and `warnings`. "Openings not measured" means the wall figure is gross: say so wherever it is used.
4. For rooms that are not rectangles, split them into rectangles, name each part and add them up. For closed outlines in a DXF, use the cad-bim-integration skill.

## Waste

There is no standard waste value here. Pass `--waste` only with a percentage from the user or a named source. The database computes `net_quantity = quantity x (1 + waste_pct / 100)`: store the measured quantity and the percentage separately, never a quantity that already includes waste.

## What to deduct

The app deducts all openings from walls. Skirting (perimeter less door widths), tile height in wet rooms and deductions for fixed joinery are decisions: ask, then write the rule into `quantity_formula`.

If the formula changes, update `roomMetrics()`, the script and `cases.json` together; both test suites read those cases.
