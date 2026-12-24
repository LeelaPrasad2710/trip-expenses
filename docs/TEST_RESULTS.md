# Local verification record — 24 December 2026

## Passed

- Strict TypeScript (npm run typecheck).
- Development launcher smoke test: frontend localhost:8080 and proxied backend /api/health served successfully.
- Node test suite: **8/8** tests passed. Includes exact weighted allocation/rounding, refund & settlement conservation, invalid split/duplicate/date checks, approval/draft/deleted totals, quick entry, local API create/update/soft-delete/restore, idempotent replay, stale revision rejection, persistence/restart, invitation one-time token consumption, CORS rejection and no-token production rejection.
- Vite production build (npm run build); compiled output included for demo. Final initial JavaScript chunk: approximately 192 kB raw / 63 kB gzip; CSS approximately 23 kB raw / 6 kB gzip. Large reports, OCR, QR and detail modules split into separate chunks. These are build sizes, not a measured live hosting load time.
- Playwright Chromium: **4/4** browser tests passed against built app and temporary local data:
  1. Desktop dashboard, create expense -> edit -> delete -> restore -> reload; open settlement screen.
  2. Mobile viewport (390 x 844), no page horizontal overflow; wizard creates trip and sync completes.
  3. Offline expense capture -> pending queue -> reconnect/sync; Excel and PDF download completed.
  4. PWA service worker cached list and trip details successfully reopened after offline reload.
- Desktop/mobile visual inspection performed using browser screenshots (no screenshot assets included to keep archive lean).
- Dependency audit after package replacement and updates reported zero known vulnerabilities in the installed lockfile at the time of check.

## Scope and qualification

The browser tests ran using a temporary Chromium binary in the execution environment (the system Chromium wrapper initially could not launch; the replacement binary did). The included Playwright config defaults to the normal browser installation on a user's PC; CHROMIUM_PATH can override it if needed.

No real PostgreSQL, Firebase multi-account, payment, OCR service, voice permission, iPhone hardware, push service, external scheduler, uptime monitor, hosting platform or production repository was connected or changed. Excel/PDF downloads were automated, not independently audited cell-by-cell for every report variant. No Lighthouse score was measured. The test coverage is representative and not exhaustive. The original ZIP and live database remain untouched.

## Numbered implementation scope

docs/FEATURE_MATRIX.csv enumerates all 220 points. In this local testing release:
- 161 implemented in source
- 4 alternative implementation choices
- 51 partial / require further validation, feature refinement or external setup
- 4 pending external / not implemented (Web Push, always-on plan purchase, external uptime alerts, Lighthouse score)

These are coverage classifications, not a certification that every implemented feature has been tested individually. Production gates are in DEPLOYMENT_AND_MIGRATION.md.
