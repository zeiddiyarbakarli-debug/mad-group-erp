# ERP interface conventions

Moved from `CLAUDE.md`. Applies to the ERP; the marketing site has its own rules in [marketing-site.md](marketing-site.md).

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

## Decided details

- No decorative shapes, hover lifts, 2px status borders or hard-coded Tailwind palette colors (`slate-*` etc.): use tokens (`text-sidebar-foreground/60`, `bg-muted/40`, `border`).
- Nested groups inside forms/sheets: `rounded-md border bg-muted/40 p-4`; forms use `gap-5`.
- Super Admin dashboard: max 4 cards in the first row, 3 in the second.
- Run `npx prettier --write` only on files you changed (never on `src/integrations/**`, which are generated).
- Progress bars use anthracite on a `bg-muted` track and skeletons use `bg-muted`: orange is never used for fills or loading states.
- Mobile: stat cards are 2-up and compact (icon hidden below `sm`); an odd last card spans both columns. Data tables use `min-w-full` with tighter cell padding below `sm`; key columns (date, description, amount) stay visible and secondary ones use `hideOnMobile`.
- Admin tabs are one horizontally scrollable row (never wrap to a second line). Task rows stack vertically on mobile.
- ERP shell: the sidebar is 250px (72px collapsed) and changes ONLY from the toggle. Its state lives on `<html data-sidebar="collapsed">`, set by an inline script in `__root.tsx` before first paint (no jump on load); layout is driven by the `.app-aside` / `.app-main` / `.nav-*` rules in `styles.css`, with no transitions and no hover movement. Collapsed items show a Radix tooltip. The mobile drawer is always expanded. The top bar has the toggle and search at the start and no page title: every page shows a `Section › Page` trail from `PageHeader` (admin draws its own). Do not add hover translate/scale or transition-all anywhere in the ERP.
- Page actions: each page's single primary action (add/create/upload) sits in the page header. List pages render it from inside the table with `<HeaderAction>` (portal into the header's action area, `src/components/erp.tsx`); exports/print stay as outline buttons in the same header. The sidebar has no profile block (the account menu is in the top bar), rows are 36px so the whole menu fits without an internal scrollbar; its scrollbar is hidden.
