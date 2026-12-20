# MAD Group ERP

The attached file is the full specification for "MAD Group", an internal ERP for Real Estate Development, Marketing and Interior Finishing (Marota City — Damascus). Read it in full. The whole app will be built in 3 phases; this request is PHASE 1 only, but design the architecture and database for the full spec so later phases plug in without breaking anything.

## Locked
- Everything in the attached spec: visual identity (#EEF0F2 canvas, #1E2329 sidebar/headers, #FFFFFF cards, #DCE0E5 borders, tabular numerals, B&W print layouts), Arabic default RTL with Cairo font + English LTR with Inter, desktop ERP shell + mobile-first field view, no browser alert()/confirm(), USD & SYP strictly separated, 7 roles with backend auth and database-level access rules, persistent backend, realistic Marota City seed data.
- Phased build, user's choice ("على ٣ مراحل"):
  - Phase 1 (build now): authentication + the 7 roles with database-level access rules, bilingual RTL/LTR shell, Executive Dashboard, Real Estate Development module, Finishing & Workflows module (stages, Snag List, Blueprints Vault), Client Portal.
  - Phase 2 (later): BOQ & Specifications Quotation Builder + official B&W quotation PDF, Change Orders, Dual-Currency Ledger.
  - Phase 3 (later): CRM/Leads, Suppliers, Materials Inventory, Daily labor/petty cash, Legal/Contracts vault, and advanced admin tools (audit log, versioned config snapshots, permission overrides).
- User decisions:
  - Accounts: no self sign-up. The Super Admin creates users and assigns their roles ("الادمن بيضيف وبيعطي ادوار"); the admin also links each client to their unit.
  - Exchange rate: entered manually; the rate on the day of payment is recorded manually with each transaction ("نحن منسجلو يدوي").
  - Contractor payouts/extracts: calculated automatically from task completion ("تلقائيا تحسب") — model the data for this now; the payout screens come in Phase 2.
  - Accounting: detailed but not too complex — not full double-entry ("حاول تخليها مفصله بس مو معقده كتير").
  - Branding: no logo; use the name "MAD Group" as text only ("الاسم فقط كافي").

## Open
Architecture, data model, states (empty, loading, errors), accessibility, and any steps the Phase 1 flows need to work end to end. Since there is no self sign-up, provide a way to get the first Super Admin account working.

Build a real working app, not a clickable prototype.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/eaf9d5b4-c21a-4b2e-bec1-eda77c971f55).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
