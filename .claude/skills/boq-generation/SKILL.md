---
name: boq-generation
description: Use when drafting, extending, importing or checking a bill of quantities for a Finishing Studio file or a quotation, or when BOQ totals or tiers look wrong.
---

# BOQ generation

A BOQ line answers what, how much, from where, and at whose price. Lines that cannot answer yet stay in, flagged as open.

## Steps

1. Confirm the file's currency, scope and status. If the file is approved or converted the BOQ is locked: a new revision comes first.
2. Take quantities from the quantity-calculation skill and selections from the room selections. Do not re-measure by eye.
3. Draft one item per trade, room and material, with database column names: `item_code`, `description`, `trade`, `unit`, `quantity`, `quantity_formula`, `quantity_source`, `waste_pct`, the four cost columns, `selling_unit_price`, `currency`, `price_basis`, `tier`, `spec_status`.
4. Validate: `python3 .claude/skills/boq-generation/scripts/validate_boq.py work/boq.json --currency USD`
   ERROR lines must be fixed. WARN lines are the open points to report.
5. Report totals only from the script, then list the open points.

## Rules

- No price without `price_basis` (source and date). Leave it at 0 and report it; do not estimate.
- One currency per file. A SYP figure next to a USD file is indicative only, uses the stored rate and is never added up.
- Tier total = common items + that tier's items.
- Internal costs and margin never appear in client output.
- Changing a calculated quantity needs `quantity_changed_reason`.

The studio BOQ (`fs_boq_items`) and the quotation builder (`quotations`, `quotation_items`, priced by area) are separate. A file can link to a quotation; items are not copied between them.
