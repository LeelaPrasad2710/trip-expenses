# TripLedger v2.0 — Trip Expenses

Upgraded from the supplied trip-expenses project. React + TypeScript + Vite frontend, Node.js API, PostgreSQL for cloud mode and Firebase Google sign-in. The new UI and API are separate from the old production application. **No live data or production credentials are included or changed.**

## 1. Run locally on Windows (recommended)

1. Extract this ZIP. Open the inner **trip-expenses** folder in VS Code.
2. Open a PowerShell terminal in that folder (the one containing package.json).
3. Ensure Node.js 24 LTS (or compatible Node 22.12+) is installed. Run:

```powershell
node -v
npm -v
npm ci
npm run dev
```

4. Open **http://localhost:5173/** in Chrome or Edge. The API runs on **http://127.0.0.1:4000/**.
5. Sample Coorg trip, sample travellers, and sample expenses appear automatically. Add, edit, delete, export, and restore a trip. No Firebase account, PostgreSQL login, or hosting subscription is required in demo mode.

Demo mode binds to loopback only and is single-user. It stores records in `data/demo.json` and a browser cache, not your production DB. Stop the development server with Ctrl+C. To reset the sample data, stop the server, move `data/demo.json` to a backup location, clear site storage for localhost in browser settings, then restart. **Don't delete data if you need to preserve your local test trips.**

If port 4000 or 5173 is already used, stop the conflicting process. Keep the API and frontend dev proxy ports consistent.

## 2. Test the production build locally / install PWA

```powershell
npm run build
npm start
```

Open **http://localhost:4000/** (not 5173 when using npm start). This serves the built SPA and API together, with compression, static asset caching and offline application shell. To test offline, first open the site, open a trip, and wait for synchronization. Turn off the network in browser dev tools, save an expense, then restore network and check pending count. Browser install option appears where supported. Use Chrome/Edge on desktop; use Add to Home Screen on compatible mobile browsers. Demo is intentionally localhost-only; cloud mode needs HTTPS for PWA, mic, camera, geolocation and sharing features.

## 3. Features to try

- Trip wizard, templates, custom categories/subcategories, category budgets, duplicate/archive/restore trips, itinerary and checklist.
- Natural-language quick entry (rules, not an external AI model), optional browser voice input, receipt photo attachment/OCR, location, calculator, multi-payer, multiple currencies at manually supplied exchange rates, equal, custom, ratio and percentage splits, drafts, favorites and bulk CSV/XLSX import.
- Member balances, simplified settlement suggestions, payment confirmation, common fund ledger, UPI link/QR, reminders via WhatsApp. Confirm actual receipt independently; the app does not process or verify transfers.
- Dashboard, spending charts, member DNA, filters, saved filter, grouping/sorting, reports, Excel/PDF/CSV/JSON export, receipt ZIP, WhatsApp or native share.
- Shared cloud trips with one-time role-based invitations, owner/admin/contributor/viewer access, activity logs and owner approval. Local demo does not emulate different cloud identities.
- Light/dark/system mode, responsive navigation, local cache, offline queue, conflict handling and app installation.

Excel imports: use columns **Description, Amount, Date, Category**. Date is optional and must be ISO YYYY-MM-DD (Excel serial dates also supported). Only the first sheet, ordinary cell values, maximum 500 rows/5 MB, and bounded expanded ZIP size are supported. Imported records default to UPI, selected payer, and equally split. Review before syncing. Some advanced Excel constructs (e.g. formulas without cached values) are unsupported.

## 4. Run verification

```powershell
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

Playwright uses a separate temporary demo data store. Stop any process listening on 4011 first. To run the production bundle locally after the tests, npm start. See docs/TEST_RESULTS.md for exact verification status. npm audit checks the available advisory database, not a comprehensive security certification.

## 5. IMPORTANT: Existing data & secrets

**Do NOT copy old .env files into the demo. Do NOT deploy over the live application yet.** Your original archive tracked `.env`, `.env.production` and `backend/.env` in Git and logged database connection strings. Rotate database credentials, review Firebase authorized domains and remove committed secrets from your own Git history. Deleting files from the new ZIP does not erase earlier commits or invalidate exposed passwords.

The old schema used trip_templates, trip_expenses and trip_logs. V2 stores one transactional document per trip in **trip_workspace_v2**, with role ACL, operation IDs, journal and a revision number. Legacy tables remain untouched. This trade-off improves local/offline synchronization and makes trip mutation + activity write atomic; for very large trips, normalized expense/member/payment tables and server-side paging should be considered. Full-trip synchronization currently has a 12 MB request limit, 10,000 expenses/trip and browser localStorage quota; receipt compression and independent exports help but storage is not unlimited.

See docs/DEPLOYMENT_AND_MIGRATION.md for cloud configuration, dry-run migration and the host sleep problem. There is no production access in this ZIP.

## 6. Project structure

- src/components: reusable dashboard/trip, expense, plan, analytics, settlement and modal UI.
- src/lib: API, Firebase sign-in, persistent client cache/sync, Excel/PDF/CSV reports.
- shared/domain.mjs: exact integer minor-unit mathematics, validation and quick parser.
- backend: Node API, Firebase JWT signature validation, PostgreSQL/local atomic persistence, demo seed.
- scripts: development launcher, migration, private backup/restore, build precache.
- tests: domain/API and browser regression.
- docs: numbered 220-point implementation matrix, setup, known limits, API reference and verification.

The backend uses the Node HTTP server instead of the previous Express route files to reduce dependency surface; API contracts are new. No legacy client should point at these routes without adaptation.

**Release status:** Local testing release; not a claim that all external/infrastructure features have been deployed. See docs/FEATURE_MATRIX.csv for item-by-item implementation/partial/pending status and docs/TEST_RESULTS.md.

## Live deployment patch
Use README-LIVE.md for the guarded dry-run, verified owner mapping, production host settings and cutover. The earlier unrestricted legacy migration command is retired in this patch.
