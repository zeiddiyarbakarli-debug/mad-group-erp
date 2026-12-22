# MAD Group ERP - visual identity and working rules

## Brand

- Name: **MAD Group** (never "MAD GITOUP" or any other spelling). The crane forms the "r" in "Group".
- Logo files live in `public/brand/` (cropped SVGs, wide 7:1): `logo-color.svg` (on light), `logo-inverse.svg` (on dark), `logo-orange.svg`, `icon.svg` (M mark), PNG icons, and `public/favicon.svg|ico`. Use `<BrandLogo tone=...>` / `<BrandMark>` from `src/components/brand-logo.tsx`. Never redraw or recolor the wordmark by hand; keep clear space of at least the height of the "M".
- Originals: `mad-group-brand.zip` (logo/, brand book, mockups).

## Colors (tokens in `src/styles.css`)

- Background `#F3F4F6`; surfaces/cards `#FFFFFF`.
- Anthracite `#1F2428` (sidebar, headings, text) and ink `#0F1113`.
- Island orange `#E86A28`: primary buttons and ACTIVE states only (active nav item, unread dot, focus ring). Text on orange is ink `#0F1113`. Never use orange as body text or decoration; for text emphasis use `text-foreground`. `--brass-deep` (#B8490F) is the only orange safe for small text, and only for active tabs.
- Status colors (success/warning/destructive/info) are for badges and alerts only.

## Layout and components

- One card style (`card-surface`: white, 1px border, 8px radius, very light shadow). No gradients, no heavy shadows, no decorative backgrounds or blueprint grids.
- Sign-in: single centered card under the logo, nothing else.
- Fonts: Cairo (Arabic), Inter (English and numbers via `.numeric`).
- Keep pages calm: at most 4 stat cards per row, one primary action per page header.

## RTL

- Use logical utilities (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`), never `left/right`. Numbers, emails, currency codes stay `dir="ltr"`. Directional icons (arrows, chevrons) flip by language.

## Hard rules (unchanged)

- No `alert()` / `confirm()`. USD and SYP are never mixed. Do not edit auth, permissions, RLS, `drizzle/` or `supabase/migrations/` from the app side (see AGENTS.md and SECURITY.md).

## Decisions log

- No decorative shapes, hover lifts, 2px status borders or hard-coded Tailwind palette colors (`slate-*` etc.): use tokens (`text-sidebar-foreground/60`, `bg-muted/40`, `border`).
- Nested groups inside forms/sheets: `rounded-md border bg-muted/40 p-4`; forms use `gap-5`.
- Super Admin dashboard: max 4 cards in the first row, 3 in the second.
- Run `npx prettier --write` only on files you changed (never on `src/integrations/**`, which are generated).
- Progress bars use anthracite on a `bg-muted` track and skeletons use `bg-muted`: orange is never used for fills or loading states.
- Mobile: stat cards are 2-up and compact (icon hidden below `sm`); an odd last card spans both columns. Data tables use `min-w-full` with tighter cell padding below `sm`; key columns (date, description, amount) stay visible and secondary ones use `hideOnMobile`.
- Admin tabs are one horizontally scrollable row (never wrap to a second line). Task rows stack vertically on mobile.

- Website management: public marketing site is `public/site.html` (served at `/site.html`); texts are `[data-k]` spans filled from table `public.site_content` (anon SELECT of published rows only; writes super_admin only; SQL in `database/site_content.sql`). Edited from Admin > Website (`admin/site.tsx`). Never give anon a policy that calls `has_role` (anon cannot execute it).
- Website lists (services, process steps, projects with images) live in `public.site_items` (+ public bucket `site-media`, super_admin writes); `site.html` renders them client-side and keeps the static markup as fallback. Admin > Website has Texts/Services/Steps/Projects panels with add, delete, reorder, publish toggle.
- The public site is generated: edit `scripts/site/{site.tpl.html,site.css,site.js}` and `scripts/build-site.py`, then run `python3 scripts/build-site.py` (writes `public/site.html` and `database/site_seed.sql`). Keyed texts `{{key|ar|en}}` and lists (services, why, steps, projects, faq) are editable from Admin > Website; client portal demo and project detail data are illustrative and always labelled as such. No invented statistics, areas or contact data.


- Marketing site (`public/site.html`) is exempt from the ERP "no gradients / blueprint grids" rule: its identity is editorial architecture (thin blueprint lines, dimension marks, big outline numerals). Orange stays limited to CTAs, nodes and focus points. Copy is written separately in AR and EN, never literal. Contact phone/email/address (`c_phone`, `c_email`, `c_addr`) stay hidden until real values are entered in Admin > Website; no invented data or statistics. Item kinds: service (tag = subtitle), why, step, project, faq.
- Hero (first screen) is never a photo or generated image: it is `#heroStory`, a live SVG drawing of a building that goes through the five stations (needs study → proposal → plan approval → execution → handover) with story-style progress segments, pointer parallax and a level guide; captions come from the `step` items. Honour `prefers-reduced-motion`.
- Contact form posts to `public.site_inquiries` (anon INSERT only, length-checked; super_admin reads/updates/deletes; SQL in `database/site_inquiries.sql`); read in Admin > Website > Inquiries. Honeypot field `company`.
- Site photography: AI-generated architectural images live in `public/site-img/{about,svc1-3,project1-2}.webp` (WebP, ~900 KB total). `site.js` swaps them in over the drawn elevations if present (hero eager, others lazy via IntersectionObserver), with the drawing as fallback. Generated images are never presented as real project photos: project art keeps the "architectural illustration" label. Client-portal visual must be a real screenshot of the demo UI, not generated.

- Domains (madgroup.tech, DNS on Cloudflare free plan): the Worker serves three custom domains. `madgroup.tech` (apex) = marketing site (`src/server.ts` redirects `/` to `/site.html`), `www.madgroup.tech` 301 to the apex, `app.madgroup.tech` = ERP sign-in. Supabase Auth Site URL is `https://app.madgroup.tech`; redirect allow-list holds `https://app.madgroup.tech/**` plus the workers.dev URL as fallback. The Lovable A/AAAA/TXT records were deleted. Mailgun records (`email` CNAME, SPF, `_dmarc`) stay DNS-only; DKIM (`pdk1/pdk2._domainkey`) must be copied from Mailgun if outgoing mail is used.

- ERP shell: the sidebar is 250px (72px collapsed) and changes ONLY from the toggle. Its state lives on `<html data-sidebar="collapsed">`, set by an inline script in `__root.tsx` before first paint (no jump on load); layout is driven by the `.app-aside` / `.app-main` / `.nav-*` rules in `styles.css`, with no transitions and no hover movement. Collapsed items show a Radix tooltip. The mobile drawer is always expanded. The top bar has the toggle and search at the start and no page title: every page shows a `Section › Page` trail from `PageHeader` (admin draws its own). Do not add hover translate/scale or transition-all anywhere in the ERP.
- Page actions: each page's single primary action (add/create/upload) sits in the page header. List pages render it from inside the table with `<HeaderAction>` (portal into the header's action area, `src/components/erp.tsx`); exports/print stay as outline buttons in the same header. The sidebar has no profile block (the account menu is in the top bar), rows are 36px so the whole menu fits without an internal scrollbar; its scrollbar is hidden.

- MAD Finishing Studio (`/studio`, nav "استوديو الإكساء", resource `finishing_studio`): Phase 1 is live. Tables `fs_*` (SQL in `database/finishing_studio.sql`): property file `fs_projects` (stage stepper Property → Design → Engineering → Products → Specifications → BOQ → Visuals → Proposal), `fs_rooms`, `fs_drawings` (files in private bucket `project-files` under `studio/<fs_project_id>/`; PDF/DWG/DXF/images, approved status needs a named approver), dynamic catalog `fs_catalog_categories` (custom fields via `field_schema`) + `fs_products`/`fs_product_variants` (a price is stored only with source + date), `fs_assemblies`/`fs_assembly_steps` (step templates only, all "needs confirmation"), `fs_boq_items` (generated net quantity/cost/price; currency must equal the file currency; changing a calculated quantity needs a reason; locked once the proposal is approved), `fs_proposal_versions` (issued versions are immutable). Access: read super_admin/accountant/engineering_supervisor; write super_admin/engineering_supervisor; accountant may edit product prices; no client access yet.
- Studio data rules: never invent specs, prices, dimensions or brands (no seed products/prices; assembly templates carry no mix ratios, diameters or thicknesses). Proposal sheet is built from stored data only, skips empty sections, hides internal costs, prints via `window.print()` on `.print-sheet`. Generated images are illustrative only. The studio talks to `fs_*` through an untyped client in `src/lib/studio.ts` and keeps its own AR/EN labels there (not in `i18n.tsx`, except the nav key `studioNav`).
- Studio phases 2-5 (SQL in `database/finishing_studio_p2.sql`): visuals `fs_visuals` in the PUBLIC bucket `studio-visuals` (generated images are flagged and always labelled illustrative); relative-day schedule `fs_schedule_items`; room selections with alternatives `fs_room_products`; CSV product import (rows need a category code, prices need source + date, imported as "global reference"); client link `fs_share_links` (64-char token) with anon access ONLY through `fs_public_proposal(token)` and `fs_client_respond(...)` (issued versions only, selling prices only, never costs; responses in `fs_client_responses`, staff approval stays manual); public page `/proposal/$token` (noindex); `fs_convert_to_project(fs_id)` turns an APPROVED file with a project and unit into a finishing stage with one task per BOQ trade. Print uses a clean popup window (`printNode`), not page CSS.
- Studio phase 6 (SQL in `database/finishing_studio_p3.sql`): assemblies and steps can be created/deleted from the UI (templates still carry no technical values); product variants dialog (variant prices need source + date, DB-enforced); room selections feed the BOQ through "Add to BOQ" (quantity + source typed by the user, price copied only if it has source/date and matches the file currency; `fs_boq_items.room_product_id`); tiers: BOQ items with no tier are common, each tier total = common + that tier, the snapshot stores `tiers` and `totals.price` = common items when tiers exist, the client chooses a tier on `/proposal/$token` (response item code `__tier__<tier>`, returned as `chosen_tier`); proposal sheet shows a QR to the live share link (lib `qrcode`, installed with bun so `bun.lock` stays in sync) and an indicative SYP line from the stored FX rate (never summed with USD); unit profile fields live in `fs_projects.profile` jsonb; `fs_projects.quotation_id` links an existing quotation; History tab reads `audit_logs` (super_admin only by RLS); conversion tasks list the BOQ items with quantities. No payment schedule or material requests are generated: those need real terms from the owner.
- Studio phase 7: real PDF file download of the proposal sheet (`downloadNodePdf`: html-to-image + jsPDF, image based so Arabic and layout are exact; the print popup stays); tab "3D model" (`model3d.tsx`, three.js, lazy loaded) draws room volumes from stored length/width/height in a neutral grid, labelled as preview only, never as a plan; catalog import from a supplier feed address (CSV or JSON) via server function `fetchCatalogFeed` in `src/lib/studio.functions.ts` (design staff only, public https only, no redirects, 2 MB and 10 s caps) feeding the same rules as CSV (existing category, price with source + date). No supplier API keys exist yet: a keyed supplier API needs the supplier name and key stored as a hosting secret, never in the repo.
- Still not built: keyed supplier APIs, photoreal rendering, dedicated designer/pricer roles (auth is untouched). No scraping of third-party prices, specs or photos.
