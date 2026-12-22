---
name: cad-bim-integration
description: Use when a DXF, DWG, IFC or Revit file is supplied, when room areas or layers must be extracted from a CAD or BIM model, or when planning a CAD/BIM import or viewer for the Studio.
---

# CAD/BIM integration

What works today, tested: reading DXF and IFC with a local script. The app itself only stores DWG/DXF files as attachments in `fs_drawings`; it does not parse or display them.

| Format | Support |
|---|---|
| DXF | Units, layers, entity counts, closed polyline areas, texts |
| IFC | Storeys, element counts, spaces and their quantities |
| DWG | Version only. Ask for a DXF export |
| RVT | None. Ask for an IFC export with base quantities |

## Steps

1. Install the libraries once, outside the repository:
   `python3 -m venv ~/.venvs/mad && ~/.venvs/mad/bin/pip install -r scripts/dev/requirements-engineering.txt`
2. Run `~/.venvs/mad/bin/python .claude/skills/cad-bim-integration/scripts/inspect_cad.py work/FILE.dxf`
3. Check the units first. If the DXF states none, areas are withheld: confirm the unit from a known dimension, then pass `--unit-m 0.001` (mm), `0.01` (cm) or `1` (m).
4. Verify one known dimension before trusting any area. A wrong `$INSUNITS` is common and scales every area.
5. Match areas to rooms using layers and text. Closed polylines may be furniture or hatching, so name the layer you used.
6. Pass rooms on with `measure_source: from_drawing` and the file name and revision.

## Limits

Blocks and external references are not expanded: areas inside them are not counted. The script does not write CAD files and does not detect clashes.

For an app feature, start with an architecture decision in `docs/decisions/`. Neither library runs in the Cloudflare Worker, so parsing must happen in the browser or in a separate service.
