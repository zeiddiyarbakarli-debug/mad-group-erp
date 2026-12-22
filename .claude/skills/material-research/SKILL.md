---
name: material-research
description: Use when looking for finishing materials or products (tiles, paint, sanitary ware, lighting, HVAC units, joinery) to add to the Studio library, or when checking what a supplier or manufacturer states about one.
---

# Material research

The output is a set of library rows that the Studio importer accepts, with nothing invented and nothing scraped.

## Rules that decide what may be stored

- Prices come only from a list or quote given to MAD Group, or a feed the supplier publishes for that purpose. Do not copy prices, specs or photos from third-party shops.
- A price needs `price_source` and `price_date` (YYYY-MM-DD). The database rejects it otherwise.
- A supplier list price is a `purchase_price`. Leave `selling_price` empty; the margin is typed by the user in the library.
- `image_rights` is `own`, `licensed`, `manufacturer_permitted` or `unknown`. Images go to the private bucket through "Upload product images", never into the repository.
- `availability` starts at `global_reference`. Raise it only on a supplier's confirmation.

## Steps

1. Get the requirement: room, use (wet area, floor, exterior), size, finish, budget and currency.
2. Read the category's `field_schema` to know which technical fields matter.
3. Fill the fields from the manufacturer's datasheet, with `datasheet_url` or `source_url`. Leave unknown fields empty.
4. Write CSV or JSON. The header is `CSV_HEADERS` in `src/components/studio/csv-import.tsx`; the importer also reads `purchase_price`, `color`, `specs` (JSON object), `image_url`, `image_rights` and `availability`.
5. `category_code` must already exist. Rows with an unknown category or a repeated SKU are skipped on import, so check for both first.

Save import files in `work/`: supplier price lists must not be committed.
