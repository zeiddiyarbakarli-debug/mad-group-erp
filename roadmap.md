# MAD Group — Phase 2 and Phase 3

> Older checklist, partly outdated (the quotation builder exists). Current plan: `docs/roadmap/ROADMAP.md`.

Phase 1 and 1.5 are complete (see git history).

- [x] P2 database: ledger rules, change-order workflow, BOQ catalog + quotations, contractor payouts, attachments
- [x] P3 database: CRM, supplier bills, stock, labor, petty cash, legal vault, permission overrides, config snapshots, sample data
- [x] Screens: ledger, change orders, payouts, suppliers + bills, materials + stock + requests, labor, petty cash, CRM list, legal vault; navigation; client change-order decision
- [ ] Not checked in the running app: all the screens above (typecheck only) — waits on credits
- [ ] 2.3 Quotation builder, BOQ catalog screen, B&W quotation document + PDF (database ready) — waits on credits
- [ ] CRM board + timeline + convert-to-client; delivery photo; file attachments screen piece; statements per party; B&W print sheets — waits on credits
- [ ] 3.5 Admin screens: permission overrides, config snapshots/import, audit CSV export, petty-cash limit and sample-data removal in Settings (database ready) — waits on credits
- [ ] Dashboard alerts for the new modules, portal quotations/legal, tests for new rules, lint pass, docs/COMPLETION.md — waits on credits
- [ ] Signed-in checks as each non-admin role — waits on one real account per role
- [x] Receipts panel component (`src/components/attachments.tsx`) and PDF packages (html2canvas-pro, jspdf) added
- [ ] Still to wire: attachments button in ledger and petty cash, extract items drawer in payouts, quotations screen + BOQ catalog + PDF, CRM board + convert, admin permissions + snapshots, login screen brand (MAD Group as headline, Marota only as location) — waits on credits
