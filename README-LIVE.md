# TripLedger v2 — live upgrade patch

**This patch is for the v2 project you already tested locally. It does not deploy or migrate your live database by itself.** Extract the ZIP contents into the existing v2 trip-expenses folder (next to package.json), accepting replacements. Existing data/demo.json and your local imported/test trips are not included or overwritten. Do not put your data directory, old ZIP, secrets or generated reports in Git.

## Confirmed existing connections from your original project

- GitHub repository: https://github.com/LeelaPrasad2710/trip-expenses.git
- Production backend URL recorded in old .env.production: https://trip-expenses.onrender.com
- Existing PostgreSQL connection in old backend/.env (value never included in this patch).
- Existing Firebase project and web app config in old .env.production.
- Old development config pointed at Railway; do NOT change Railway or create a new database just to deploy V2.
- Public frontend host is not yet verified. If an existing Vercel project serves your website, preserve that URL and proxy /api to Render. Otherwise, the same Render service can serve both UI and API from its own URL (simpler).
- Owner: you confirmed your existing Firebase Google account is authorized to own all legacy trips. We still need its exact Firebase UID, not your account email or display name.

The upgraded service uses the same PostgreSQL database, but adds trip_workspace_v2. Original trip_templates, trip_expenses and trip_logs are NEVER modified or deleted by this migration. After cutover, V2 is the live system of record; new v2 expenses will not be synchronized back to the old V1 tables. The local demo snapshot/test edits are not included in live migration. If you want any local-only edits published, reconcile and import them explicitly after review.

## Phase 1 — Apply patch and identify accounts (no cloud changes)

1. Stop npm run dev (Ctrl+C).
2. Extract the patch ZIP over your v2 local folder and accept file replacements.
3. In PowerShell:
   npm ci
   npm run typecheck
   npm test
   npm run dev
   Local URL: http://localhost:5173. Demo mode remains local, with the same imported demo data.
4. Open https://console.firebase.google.com/ in your regular browser, select the original Firebase project. Open Authentication → Users. Find your existing Google sign-in account, copy its exact User UID. Google login must already be enabled (it was used by the old app). Never share a password, Firebase service-account private key, database URL or token in chat.
5. Open https://dashboard.render.com/ and identify the existing trip-expenses service. Verify the domain and linked GitHub repo. Do not deploy yet.
6. If you used Vercel, open https://vercel.com/dashboard and locate the Trip Expenses project, then find its current public URL in its Domains or deployment settings. Do not change production branch or domains yet. If not sure, initially use the existing Render URL and decide whether to keep a separate frontend after account verification.

## Phase 2 — Generate your hosting settings locally

The original ZIP should be in Downloads. From the v2 project root:

    npm run prepare:hosting -- "$HOME\Downloads\trip-expenses(10).zip" --render-only

This configures a Render-only first-live-test origin. If you confirm that you have an existing frontend URL, instead run:

    npm run prepare:hosting -- "$HOME\Downloads\trip-expenses(10).zip" "https://YOUR-EXISTING-FRONTEND-DOMAIN"

Replace the placeholder with the actual website URL, without path/query. The helper reads the public Firebase web app config directly from your original ZIP (no secret printed) and writes under data/live-setup:

- render-public-settings.txt — APP_MODE, APP_ORIGIN, APP_ORIGINS, FIREBASE_PROJECT_ID, the four VITE_FIREBASE_* keys, NODE_VERSION
- frontend-public-settings.txt — the four VITE_FIREBASE_* keys
- vercel.generated.json — valid API rewrite config pointing to the existing Render endpoint

DATABASE_URL is deliberately NOT copied. Keep it in Render's existing secret settings and rotate it as described below. The generated files and data directory are private and ignored in Git. If Render service URL differs from the one recorded in old config, set LIVE_API_ORIGIN in PowerShell before running the helper, using only your actual HTTPS Render URL. Copy the generated Vercel JSON over root vercel.json if you use Vercel and the backend URL differs.

The original Firebase web keys may have been committed previously; web config is not a service-account private key. Restrict Firebase sign-in to your intended domains (old domain and test Render domain), leave Google provider enabled, and do not enable anonymous access. In Firebase Authentication Settings → Authorized domains, add only the actual frontend host(s) you will use. No new Firebase project needed.

## Phase 3 — Read-only dry run against the existing PostgreSQL database

Put your copied Firebase UID in a PowerShell variable (not your email):

    $uid = "PASTE-YOUR-EXACT-FIREBASE-USER-UID-HERE"
    npm run migrate:live -- --original "$HOME\Downloads\trip-expenses(10).zip" --uid "$uid"

The script opens a repeatable-read READ ONLY transaction against the original database. It validates every trip, expense split, and activity log count and the original vs converted expense total, assigns the verified UID to the proposed ACL, and creates a private snapshot plus dry-run result under data/live-migration. It does not create the new database table, write any rows, or touch production services.

If the original password was rotated, create a LOCAL private file named .env.migration.local containing DATABASE_URL with your current verified connection string. Use:

    npm run migrate:live -- --db-env ".env.migration.local" --uid "$uid"

Never commit that file or send it to others. No need to include DATABASE_URL in a VITE_ variable. If an explicit --original or --db-env option is supplied it takes precedence over an ambient DATABASE_URL env var.

The dry run requires:
- every legacy trip, expense and log reconciles;
- no orphan records or skipped invalid splits;
- IDs unique;
- total expenses (integer minor units) match;
- exact UID owner assignment.

It blocks on mismatches rather than expose incomplete historical data. Look at the newest report summary:

    $report = Get-ChildItem ".\data\live-migration\report-*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    Get-Content $report.FullName | ConvertFrom-Json | Select-Object ready,sourceCounts,importedExpenseRows,importedLogs,sourceExpenseTotalMinor,importedExpenseTotalMinor,blockers

Do NOT share the private snapshot or full report if it contains sensitive names or expense details. Share only the console counts, totals and whether dry run passed.

The old DB has member shares, but no explicit payer ID or payment-method record. The new migration retains original amounts/splits/description/dates, legacy logs and membership history, assigns the old money handler as a **provisional payer**, and uses payment method Other. You must confirm each historical payer before using settlement recommendations. A visible migration warning is retained per trip.

## Phase 4 — Prepare a Git branch without auto-deploying old main

Do not directly replace the live main branch; your connected providers may automatically deploy it.

From a new sibling folder, clone the existing repo:
    cd "C:\Users\Vinayaka\Documents\Projects\abc"
    git clone https://github.com/LeelaPrasad2710/trip-expenses.git trip-expenses-live
    cd trip-expenses-live
    git switch -c v2-live

The clone is separate from the current working v2 folder (trip-expenses). Confirm you are in trip-expenses-live before the next step. The next command removes tracked old files only in the new branch of this clone; old commits and current working v2 project are still intact:

    git rm -r --ignore-unmatch .

Copy the upgraded v2 source from your working folder, explicitly excluding local data, generated bundles, Git history, original archives and secrets:

    robocopy "..\trip-expenses" "." /E /XD node_modules dist data .git test-results playwright-report coverage /XF ".env" ".env.*" "*.zip" "*.log" "*.pem" "*.key"
    Copy-Item "..\trip-expenses\.env.example" ".\.env.example" -Force
    git add -A
    git status --short
    git diff --cached --name-status

Robocopy exit codes 0–7 are ordinarily success or nonfatal copy differences; 8+ means a failure. Inspect the changes: previous .env, .env.production and backend/.env tracked entries must be deletions, never added/changed credential content; no data/, original ZIP, node_modules, dist, private report or credentials. If private file present, STOP before commit. Old secrets are still in historical commits. Remove sensitive history with a verified backup and secret rotation, not an unreviewed force push.

    git commit -m "Prepare TripLedger v2 production upgrade"
    git push -u origin v2-live

Do not merge or set a live production branch until the dry run, backup and maintenance cutover plan are approved. A separate staging Render service against a staging DB clone is safer for a full end-to-end production trial; it may use hosting credits. Existing service can be reused in the final cutover.

## Phase 5 — Prepare the existing hosts (do not switch until cutover)

### Existing Render service (backend; optional frontend)

Render Dashboard → existing trip-expenses web service:

- Repository: existing GitHub trip-expenses repository.
- Branch: v2-live, only change at scheduled cutover (changing may deploy).
- Root Directory: repository root (blank).
- Build Command: npm ci --include=dev && npm run build:live
- Start Command: npm run start:live
- Health Check Path: /api/ready
- Node: use 24 via NODE_VERSION or .node-version (actual host support must be verified).
- Environment: keep existing DATABASE_URL secret, rotate it when old repo credentials are exposed; set public key/value pairs from data/live-setup/render-public-settings.txt. Set APP_MODE=production, APP_ORIGIN and APP_ORIGINS exactly as generated. Do not set PORT to 4000 on Render; hosting sets PORT. Start script binds to 0.0.0.0 and refuses demo mode.
- The built UI at the Render URL is an optional first-live-test frontend. For a separate frontend, both domains may be allowlisted (explicit exact origins only).

Do NOT replace your database with a new DB. Do not use your local data/demo.json or a local database path in production.

### If your existing frontend is Vercel

Keep the existing project and domain. Verify the existing repo connection. Root: repository root; Framework: Vite; Install: npm ci; Build: npm run build:live; Output: dist; Node 24 (if currently supported by the project). Set four VITE_FIREBASE_* vars in the dashboard from data/live-setup/frontend-public-settings.txt. They must match the existing Firebase project exactly. The included root vercel.json proxies /api/* to old production Render URL /api/* on the new backend. If the Render URL differs, use generated config with correct destination.

Do not put DATABASE_URL on Vercel or in any frontend VITE_ variable. Authorized origins must include the actual site in Render and Firebase before switching. Existing Vercel production domain is maintained, not created anew. During maintenance, change deployment branch or promote verified v2 deployment only after Render API is ready and migration applied. Confirm any preview URLs are authorized explicitly if testing with Firebase there; no wildcard origin.

### Hosting sleep

This change does not alter Render free-tier suspension/always-on behavior. The UI retains local cache and reconnects pending changes; backend requests may still wake a sleeping service. Use an always-on hosting subscription if required and approved. No plan purchase or provider setting was made by preparing this patch.

## Phase 6 — Maintenance / migration / cutover (only after Phase 3 passes)

Before a live write:
- Take a full provider-native database backup (or pg_dump) and verify it can be restored in staging. The private JSON snapshot is an extra safety copy, NOT a full database backup.
- Plan downtime. Freeze ALL old V1 writers including existing old public API (e.g. suspend the old service or deploy the new API during the maintenance window, while users are blocked from writing). No dual-writing or parallel live migration.
- Rotate previously Git-tracked PostgreSQL passwords before the public cutover, updating the existing backend secret and migration credential securely. Coordinate this carefully to avoid locking the old service out before maintenance. Do not upload any credential to chat or Git.
- Run a fresh dry run with the current verified DB connection after old writes stopped. Review success and set the exact report file for apply:

    $report = Get-ChildItem ".\data\live-migration\report-*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $report.FullName

- If and ONLY if the backup has been taken, the account UID has been verified, all legacy writes have been stopped, and you agree all listed historical records belong to that account, execute:
    npm run migrate:live -- --original "$HOME\Downloads\trip-expenses(10).zip" --uid "$uid" --apply --confirm-owner --confirm-cutover --reviewed-report "$($report.FullName)"

If you rotated credentials, replace --original and ZIP path with --db-env ".env.migration.local". Apply refuses a different UID, unreviewed/failed report, changed source snapshot, any count/sum mismatch, or a conflicting pre-existing V2 record. It briefly acquires source table SHARE locks during the transaction only after explicit cutover confirmation, creates trip_workspace_v2 and indexes if needed, inserts new v2 records atomically and never updates/deletes legacy records. A repeated identical import is detected and does not overwrite existing v2 records. No background migration runs automatically at deployment.

- Deploy the v2 backend on the existing Render service during maintenance. Verify:
    Invoke-RestMethod "https://trip-expenses.onrender.com/api/health"
    Invoke-RestMethod "https://trip-expenses.onrender.com/api/ready"

  Health must return mode production, ready must return ok true. Requesting /api/trips unauthenticated should return 401 (not legacy rows or demo sample data). Adjust domain if actual service differs.
- Open the Render URL or deploy/promote Vercel v2 frontend if preserving existing frontend URL. Verify Google sign-in using the same original account and compare all trip counts and totals with dry-run report. A second unauthorized account must NOT see those trips. Test create/edit/delete/restore and offline re-sync using a TEST trip only.
- Review historical payer assumptions before settlement. Invite other actual users through role-based secure links rather than granting unverified ownership.
- Once verified, announce website open. Merge/maintain your chosen production branch only after testing. Future v2 updates go to new V2 table, not old legacy records.

### Rollback

If the deployment fails before new V2 transactions, return the host(s) to your prior Git commit/settings and preserved old database tables (with valid rotated connection). If new V2 transactions exist, back them up and reconcile before rollback — the old app cannot see new V2 data. Do not delete either database schema.

## Verification done in this patch

- Strict TypeScript passed.
- 12/12 local unit/API tests, including four live migration planning/guard tests.
- Demo build and live Firebase-configured production build passed locally. Original web config extraction verified without exposing secrets.
- Live build refuses missing Firebase config; live server refuses missing production settings.
- No live database query, Firebase sign-in, account read, host deployment, Git push or password rotation was performed here. Real production migration and access verification remain operator steps, after dry run and approval. The previous v2 release browser tests covered desktop/mobile/offline/reports; the patch does not change the UI.
