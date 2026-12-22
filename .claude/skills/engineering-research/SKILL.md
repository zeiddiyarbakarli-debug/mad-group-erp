---
name: engineering-research
description: Use when a question about finishing works, building systems, codes, standards or installation methods needs an answer from outside the repository, before a technical value goes into a specification, assembly step or BOQ item.
---

# Engineering research

A technical value enters MAD Group data only with a source someone can open. Without one it stays "needs confirmation".

## Steps

1. Write the question with its unit, location (Damascus unless the file says otherwise) and where the answer will be stored (for example `fs_assembly_steps.specification`).
2. Look in the file first: approved drawings, room data, existing assemblies. An approved project document outranks anything found online.
3. Search in this order: manufacturer datasheet or manual, published standard or code, official body, then trade literature. Forums and shop listings may point to a source; they are not one.
4. Open the source and read the passage. A search snippet is not a source.
5. Record: value and unit, source title, publisher, edition or date, address, page or clause, and the conditions it applies under.
6. If two sources disagree, report both. Do not average them or pick one silently.

## Which code applies

The repository does not state which building code governs MAD Group projects. Ask the engineer of record; until answered, name the code each value comes from and mark it `needs_confirmation`.

## Result

| Question | Value + unit | Source, edition, page | Conditions | Status |
|---|---|---|---|---|

Status is `verified` (read in the source), `computed` (formula shown) or `needs_confirmation`.

Structural, fire, gas and electrical safety values always need a named engineer's confirmation, whatever the source.
