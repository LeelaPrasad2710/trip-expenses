# TripLedger — Gallery, bill inbox, images and group invitations

This source overlay upgrades the member-payments release (commit 70ec9d0). It preserves your existing Firebase account, Neon database, Render service, Vercel site, expense history, payment records, single-use invites and prior 22 improvements. Merge files into the existing clone; don't replace the repository or delete .git. No dependency or lockfile changes are required.

## Feature coverage and recommended settings

### Profile and trip pictures
- Upload/change/remove trip cover; existing HTTPS image URLs continue to work. On-device resizing for covers, no external photo library required.
- Member avatar uses their shared profile image plus first letters of their first two name words, or initials when no valid photo exists. Tap for nickname and ledger name. Profile photos only follow the member's opt-in sharing setting. The ledger name is not changed.
- Avatars in trip member, expense, payment and sharing displays; lazy loading and image failure fallback. Printed expense names, spreadsheet/PDF/CSV names and balances remain text.

### Gallery
- Per-trip gallery; Google Drive originals in separate Photos folder, with the trip's stable ID. Data is not copied into the expense JSON. Small JPEG previews are stored separately.
- Batch file selection, camera capture, original-size files and SHA-256 integrity checking. JPG, PNG, WebP, GIF, HEIC and HEIF; no video, SVG or executables. HEIC browser preview depends on device support; originals can still be downloaded.
- Chunked/resumable uploads, progress/errors, duplicate checks, refresh, paginated 24-item listing, uploader/date/size, preview, single file download, selected downloads and download all.
- The original bytes and metadata in the file are unchanged. The small preview may be resized. Re-select exactly the same file to resume a failed upload. If a remote upload session has expired, cancel the incomplete item and restart.
- Default 100 MiB per file; 10 GiB total original media per trip (owner can choose 1–100 GiB). Up to 4,000 file records per trip, up to 12 incomplete uploads per user/trip. The actual Drive free space and provider quotas still apply.
- Secure trip access: sign-in, owner/contributor upload (including completed trips), viewer download only; archived and deleted trips cannot receive uploads. Only storage owner's trips can consume personal Drive space. The owner and uploader may delete eligible files, requiring explicit confirmation.
- Download links are single-use and expire after 30 minutes (or a backend restart). Multiple originals use byte-preserving ZIP files, 250 MiB/100 original files per batch, and large galleries offer multiple download batches. Single-file originals are streamed. Previews of large or unsupported originals use download instead.
- Default 60-day photo retention, selectable 30/60/90 days. Automatic permanent deletion is **OFF** until the owner explicitly enables it. Age calculated from each photo's upload date. Manual clear gallery with typed confirmation; bills are not affected. Auto-cleanup is bounded and happens on owner's next online sync, not on a guaranteed background timer. Download the originals you want first.
- Recycle bin protects trips with attached originals: explicitly remove all files in Gallery of a deleted trip before deleting that trip permanently. This is irreversible in Drive. Ordinary trip deletion/clearing gallery never removes attached converted receipts. Original files do not accompany normal JSON exports; download originals separately.

### Bill Inbox
- Separate Bills folder for image or PDF receipt files, with upload date, original bytes, preview, uploader, optional amount/category, pending/overdue/converted filters.
- Upload now without creating an expense. Seven days to review; after that mark overdue and keep the bill indefinitely until explicitly handled. Dashboard and tab counters show unlogged/overdue bills.
- Review/convert with description, date, category, amount, payer, payment method and selected equal-split travellers. Date-based active participants preselected; edit before submitting. Approval rules continue to apply. Completed trips must reopen to record new expenses.
- Optional English image OCR up to 20 MiB, lazy loaded, manual verification required. It is not reliable for every receipt, and scans/HEIC/certain browsers may fail. PDFs and large images are entered manually. OCR may require network for the recognition assets.
- Save bill details without conversion; linked expense includes private original receipt download. Atomic conversion prevents duplicate accounting, preserves expense totals, and protects originals from ordinary gallery cleanup/deletion.

### Reusable group invitations
- One link for whole WhatsApp group. Default 7 days, 100 joins max (editable 1–100), contributor access; auto-join after Google sign-in by default. No per-person link required.
- Optional 1/30-day/no-expiry, owner approval, close on trip start, pause/resume, revoke/regenerate, count of uses, history, pending approval, copy/link sharing and QR. Keep the link private to invited people. An owner/admin does not grant owner/admin privileges through a group link.
- Same Google UID cannot join twice or create duplicate ledger members; exact existing manually entered member names need the owner's existing-traveller invite rather than silently claiming another person's entry. Revoked people cannot reuse the same group link to regain access.
- New members use nickname/name and are appended to the roster; existing expenses and payments do not change. Group join history, resplit suggestion and join-request notifications appear in the UI. Use Members > Resplit expenses, preview ALL intended members and confirm. Prior single-use invites remain available.
- Raw join secret is shown once; kept only in the current browser tab session. If no longer available, regenerate (invalidates the previous link and previous pending requests).

## Local installation (Windows PowerShell)

First save any unrelated local work. From your existing clone:
```powershell
cd "C:\Users\Vinayaka\Documents\Projects\trip-expenses\trip-expenses"
git status --short
git fetch origin
git switch v2-live
git pull --ff-only origin v2-live
git merge --ff-only origin/main
```
If a command fails or the worktree is dirty, stop and resolve that rather than force-merging. Extract the ZIP to this root, merge directories and replace the matching files. Run:
```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```
Open http://127.0.0.1:5173/. The local demo uses a private media directory beside its local JSON data file and no Google Drive or production database. Production data is untouched. For browser tests, stop dev and run:
```powershell
npx playwright install chromium
npm run test:e2e
```
Use a small disposable gallery and test client before deploying. Browser tests were added but cannot be executed in the build environment because its Chromium binary is unavailable. Typecheck, 24 automated Node tests and production build were executed successfully. Mock Google Drive protocol tested, not your actual account.

## One-time Google Drive setup (no password or billing change requested)
Your Google storage account is the central owner. Verify its actual available Drive capacity. A separate Cloud project is recommended; do not recreate or modify your existing Firebase project.

1. Sign in to https://console.cloud.google.com/ using the intended Google Drive account; create/select a separate project for TripLedger media. Enable Google Drive API: https://console.cloud.google.com/apis/library/drive.googleapis.com
2. Under Google Auth Platform configure Branding, Audience and Data Access; add the scope `https://www.googleapis.com/auth/drive.file` (limited to files the application creates/uses, not the entire Drive). External audience for personal Google account. Set support email to your own email. Publish the OAuth app to Production for durable refresh tokens: external Testing tokens often expire after 7 days. Google may ask for additional verification; follow their requirements, and do not enable paid billing merely for this setup. See https://developers.google.com/identity/protocols/oauth2 and https://developers.google.com/workspace/drive/api/guides/api-specific-auth
3. In Clients create an OAuth client of type **Desktop app**. Download its client JSON outside the Git clone. Never use a Firebase service-account private key or a full-Drive scope.
4. From the updated clone, run this with the real JSON path and your complete existing Firebase UID (available in Firebase Authentication > Users):
```powershell
$client = Read-Host "Full path of Desktop OAuth client JSON"
$uid = Read-Host "Your complete existing Firebase UID"
Test-Path -LiteralPath $client
node scripts/authorize-drive.mjs "$client" "$uid"
```
Open the printed authorization URL in your own browser, select the intended storage account, review and grant the file-scoped access. The local callback uses a random loopback port, state and PKCE. The script saves a private environment file in your home TripLedger-Backups directory. Do not send its contents, auth URL or tokens in chat. No live service changes are made by the script.
5. After local tests and a fresh successful pg_dump (your previous backup is not a backup of future uploaded originals), add these private variables from that file in **Render > trip-expenses > Environment**:
   - DRIVE_CLIENT_ID
   - DRIVE_CLIENT_SECRET
   - DRIVE_REFRESH_TOKEN
   - DRIVE_OWNER_UID
   - MEDIA_PUBLIC_ORIGIN=https://trip-expenses.onrender.com
   Preserve existing DATABASE_URL, FIREBASE_PROJECT_ID, APP_MODE, APP_ORIGIN/APP_ORIGINS and all other settings. Don't publish or paste a secret into Git or Vercel.
6. Add public Vercel Production variable `VITE_MEDIA_API_ORIGIN=https://trip-expenses.onrender.com` to route media directly to Render and avoid Vercel proxy timeouts. Confirm the existing Vercel HTTPS origin is allowed in Render APP_ORIGIN(S). Keep existing Vite/Firebase variables. Deploy backend first, confirm health/readiness, then deploy frontend from the same reviewed source. No live migration command needed.
7. Verify on a disposable trip owned by the storage UID: upload small photo and bill, check the private TripLedger folder is present in Drive, download and compare byte sizes/hashes, test with a second invited Google account, convert a test receipt, verify group link, and clear ONLY test photos. Monitor errors. If authorization is revoked, grant access again on your own computer and replace the Render refresh token. Preserve your existing Google and Firebase accounts.

## Data and reliability notes
The new startup schema adds only `trip_media_previews` to the existing database. It needs the same CREATE TABLE permission as prior releases. Media pointers, invite metadata and summaries are optional additive fields in existing trip records. No dropping tables, no rewriting old expense splits, no reimport. Local demo cannot access your personal Drive. Production gallery/bill storage is disabled safely if the account configuration is missing; existing trip/expense features still work.
Original Drive files are private app-created files, not public share links. App users are authorized through TripLedger, which streams original bytes. Guests do not need to share their own Drive storage. If you remove original files in Drive directly, references may become unavailable; avoid manual rearranging/deletion. The app does not copy other Drive folders or read unrelated files. Exported trip JSON contains metadata/ledger data, not original albums; backing up Neon does not back up Drive. Download originals separately. Treat all backups as private.
This uses your current Render Free service, which can still sleep. On cold start uploads/downloads may wait and you can retry/resume. There is no scheduled background job, paid always-on server, paid SMS, Google Photos integration or custom payment verification. Real Google authentication, your storage quota/API limits, network speed, device camera, and production environment still require your own end-to-end test.
