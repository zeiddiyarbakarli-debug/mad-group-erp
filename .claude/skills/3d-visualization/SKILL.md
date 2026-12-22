---
name: 3d-visualization
description: Use when working on the Studio 3D model tab, room previews, mood boards or render images, or when a client-facing visual of a room is requested.
---

# 3D visualization

Two different things exist. Keep them apart.

| | Where | What it may claim |
|---|---|---|
| Room volumes | `src/components/studio/model3d.tsx` (three.js) | Stored dimensions, laid out on a neutral grid. Not a plan |
| Model from the plan | `src/components/studio/plan3d.tsx`, layers in `src/lib/engineer/fitout.ts` | Real layout and openings, approximate finish colours, furniture as boxes. Not a render or a product sample |
| Images | `fs_visuals`, public bucket `studio-visuals` | Mood, reference, render, sample or photo |

## Room volumes

- Draw only rooms with length, width and height. Do not fill in a missing height.
- Room positions are unknown, so never imply adjacency, doors or windows.
- Keep three.js in the lazy-loaded chunk; it is large.
- Dispose geometry, materials, textures and controls on unmount, and respect `prefers-reduced-motion`.
- Colors are the brand neutrals. Orange is for active states only.

## Images

- Set `is_generated` on every generated image. The UI labels it illustrative; keep that label in exports.
- Never present a generated image as a real MAD Group project or as a real product.
- The bucket is public, so no client names or addresses in the image or file name.

No image-generation or rendering service is connected to the app. A brief (room, dimensions, selected products, light, camera) can be prepared; producing photoreal renders needs a service the owner chooses.

## Check

Run the app with `bun run dev` and take a screenshot with Playwright, on desktop and at 390 px, in Arabic and English. The Studio needs a signed-in user: if none is available, say the screen was not checked.
