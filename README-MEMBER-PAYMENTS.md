# TripLedger – Members, payments & recycle-bin upgrade (22 requested features)

This is a **source overlay**, not a replacement project or database dump. It is based on the already deployed V2 smart-invitations code. Extract its contents directly into the Git clone root so existing backend/, shared/, src/ and tests/ folders merge. Do not delete .git, the existing hosting configuration, your database, or existing environment files. No new npm package, hosting service, payment gateway or WhatsApp Business API is required.

## 22 implemented improvements
1. Recycle bin: delete an owned soft-deleted trip forever or empty owned deleted trips; type DELETE.
2. My Profile: nickname, optional uploaded photo, phone, WhatsApp number and UPI ID.
3. Personalised WhatsApp payment reminders, prefilled for shared numbers.
4. UPI payment link and scanner QR for a recipient; manual UPI tool retained.
5. Add a newly joined person to previous expense splits via an explicit resplit.
6. Members tab with linked/manual identities and balances.
7. Saved nickname is used on new-traveller invitations; join nickname can override it.
8. Participation start/leave dates; new members default to day joined.
9. Individual transfer reminder.
10. Remind all: review one grouped message per debtor; open and send one at a time.
11. Exact outstanding-amount UPI payment link/QR, download and native image sharing when supported.
12. Record pending transfers, reference/UTR and explicit receipt confirmation; linked contributors can record their own suggested transfer.
13. Compressed screenshot proof (JPG/PNG/WebP); reference or proof remains pending, not verified.
14. Pending/partially settled/settled balance status based on confirmed transfers and net balances.
15. Before/after balances, count of changed/skipped expenses, up to 200 item details before applying.
16. Undo most recent resplit if no later trip revision has occurred; audit log.
17. Exclude inactive travellers on expense date by default for new, bulk-import and equal auto-recurring entries.
18. Individual participants can be excluded manually in the expense editor.
19. Bulk resplit selection: historical all/date range/selected expenses, selected members, equal or weighted shares.
20. Per-person CSV statement with paid, share, confirmed and pending transfers, net balance.
21. Profile contact/photo/UPI privacy opt-in; no exposed private contacts in trip exports.
22. Optional 7/30/90 day recycle-bin retention (default off; cleanup during owner's online sync).

## Example: add 11th person and resplit safely
- Invite the new person from Sharing > Invite travellers (new traveller link).
- New person signs in, accepts; nickname can be overridden. Existing split amounts remain unchanged.
- Owner/admin opens Members > Resplit expenses. Choose All previous eligible expenses, select all 11 intended participants, Equal shares.
- Preview revised balances. Review the count, skipped reasons and before/after table, then confirm Apply reviewed resplit.
- Total expense and payer records remain unchanged; confirmed transfers remain unchanged, so balances may change. Equal amounts are allocated in whole minor currency units, with remainder distributed exactly.
- Locked, deleted and draft expenses always skipped. Custom/ratio/percentage or unequal legacy rows and explicitly excluded participant subsets are skipped by default. To replace these, opt into the relevant checkboxes. A legacy row may be ambiguous; use the preview and review skipped rows before including them. The selected roster is applied to all targeted historical rows intentionally. Future-only scope does not modify history; automatic membership uses participation dates. Pre-trip expenses are evaluated at trip start.
- Undo only until another trip revision occurs. Date changes do not alter historical splits; use explicit resplit instead.

## One-click payments
Each member should save their own profile and opt in to phone/WhatsApp and UPI sharing. Migrated owners may not have a linked traveller yet: Members > Link as me next to your own historical traveller. Others use an existing-traveller invite (or a new-traveller invite). Do not remove or rename old ledger names: profile display nickname can change independently. A manual traveller without a linked account has no shared contact or UPI details. For these, choose contact in WhatsApp or use the manual UPI generator.
- The debtor's shared WhatsApp/phone opens a prefilled reminder; if not shared, WhatsApp contact picker opens.
- The creditor's shared UPI ID is used for INR exact-amount link and QR. Always verify the actual recipient and amount in the UPI app. UPI IDs and phone numbers are self-entered, not provider-verified.
- Some WhatsApp clients do not render UPI deep links as clickable. The message includes the UPI ID and amount, and the QR can be downloaded/attached. Native QR file share depends on the device/browser. No automatic WhatsApp sends, payment initiation without a click, bank integration, automatic verification, SMS or background notifications.
- Owner/admin can record pending payments or receive a proof from the linked debtor. A contributor can submit a new pending payment against their suggested transfer, including a partial amount. Confirm only after checking actual receipt.
- Proof/reference is stored with the trip and visible to authorised trip users; redact unnecessary financial information before upload. Existing offline cache/backups may contain trip payment proof. Contact details are fetched separately and not included in trip JSON exports. Revoking sharing stops future API disclosure, not copies already seen by others.

## Existing data
The backend creates an additive trip_user_profiles table on startup (same PostgreSQL connection, if current database role has CREATE TABLE permission). No existing table is dropped, no legacy migration needs rerunning, and historical data is not reimported. The existing V2 record gains optional participation dates, recycle deletion timestamps and last-resplit metadata. Demo stores a separate local profile JSON beside demo data. All new operations are permission checked server-side. Offline direct profile, resplit, proof and purge operations need internet; ordinary expense edits still use the existing queue.
Automatic retention affects only deleted trips owned by the signed-in user. No background job is required; Render may sleep, so cleanup happens on next online sync. Old deletion records with no timestamp get one when first evaluated. Permanent deletion removes the V2 copy and access links, not the preserved legacy source tables or existing Neon backups. Keep backups private.

## Local installation on your Windows clone
Before extracting, save/commit any unrelated local changes separately, and ensure the prior invitation upgrade is on both branches.
In PowerShell:
```powershell
cd "C:\Users\Vinayaka\Documents\Projects\trip-expenses\trip-expenses"
git status --short
git fetch origin
git switch v2-live
git pull --ff-only origin v2-live
git merge --ff-only origin/main
```
If a command errors (including a non-fast-forward merge), stop and review; do not force-push. If clean, extract the ZIP contents to this root and accept Replace files. Then:
```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```
Local demo data is separate from production; don't run live migration or use your production DATABASE_URL here. Open the localhost URL printed by the dev script. Test Profile, Members, Resplit, Settlements, Sharing and Recycle bin with a disposable trip. For multi-account/real UPI interactions, test with consenting accounts after deployment. Optional UI suite: npm run test:e2e after installing Playwright Chromium via npx playwright install chromium.

## Deployment after testing
1. Take a fresh Neon production backup/snapshot. Keep the existing database and Firebase settings.
2. Commit the overlay (check git status and do not stage env/data files). Push v2-live. Render currently deploys this branch manually; use Manual Deploy > Deploy latest commit.
3. Verify /api/health and /api/ready, then sign in and verify existing trips before updating Vercel. Backend can serve old clients until frontend deploys.
4. Fast-forward main to v2-live and push main (Vercel production branch). Wait for Vercel Ready. If auto-deploy is off, redeploy from main. Do not change Neon preview variables, Firebase project or existing deployment URLs.
5. Sign in on the live site, verify migrated trip counts, old expense totals, profile and join, then test with a disposable live trip and a second consenting account. Never permanently delete real trips for a smoke test.
Avoid reverting only the backend after new metadata is written: old backend code did not preserve those fields. Rollbacks involving data should be planned using the latest snapshot and avoid discarding new expense history.
Render Free can still sleep; this upgrade doesn't change the hosting plan.

## Verification performed
- TypeScript application typecheck: pass.
- Node unit and loopback API tests: 20 passing (16 previous tests + 4 feature tests).
- Vite production bundle: pass.
- Chromium browser runtime in this environment is incomplete; Playwright UI tests are included but not executed successfully here. Production Neon, Firebase, Render, Vercel and actual WhatsApp/UPI apps were not contacted or changed. Verify real-device sharing and deployment before relying on these features.
