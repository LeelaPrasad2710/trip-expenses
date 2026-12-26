# TripLedger — selected 32-feature travel update

This is a source-only overlay for the version with the gallery/group invitations and the December UI bug fixes. Extract directly over the existing project root (the folder containing package.json). Do not replace the whole repository, delete data, or overwrite local secrets. No additional npm dependency, Google API key, native app, background location watch or database schema migration is required. Existing Render, Vercel, Neon, Firebase and Google Drive settings remain in place.

## Homepage and trip-detail follow-up fixes (26 Dec 2026)
- The complete traveller roster now appears in both places, including travellers beyond the old 4/8-avatar caps. Avatar rows wrap on narrow screens and use small circular images on cards. Photos come from the existing access-controlled contact endpoint; no sharing settings were bypassed. Unlinked accounts, unavailable images, and photos not opted in for sharing display initials.
- Homepage cards load contacts when near the viewport and use lazy-loading photos plus the existing account-scoped memory cache. They do not start a continuous homepage polling timer. Refresh/re-enter the page to refresh photos if another member changes a profile.
- Budget per traveller appears on cards and in the trip budget panel. It divides the total planned budget by unique members whose participation overlaps any scheduled trip day (leaving date exclusive), rounded to the nearest minor currency unit. E.g., INR 80,000 / 10 = INR 8,000.00 each. No participating members means an em dash. The estimate does not create expenses, charge members, or alter actual splits or settlements.
- Includes the earlier UI-fix overlay and all 32 selected travel features. The additional 10-traveller regression test checks roster counts, shared photos, currency and mobile layout. Node tests: 30/30; TypeScript and production build passed. The browser regression could not start because Chromium itself is missing in this environment. Check the homepage and detail at desktop and mobile widths before Git push.

## Selected features
| Original number | Implementation |
|---:|---|
|1|Travel tools → Locations → Share current location / check in → Capture GPS once → Save; member can also share the saved location in WhatsApp.|
|2|Add/edit expense and Bill Inbox conversion: optional one-time GPS capture.|
|3|Trip map plots saved GPS expense, place and check-in markers; optional OSM basemap.|
|4|Saved places with address, coordinates, order and details.|
|5|Google Maps directions links from places, check-ins, map markers and route legs.|
|6|Manager selects one saved place as the meeting point, with share button.|
|7|Set stop order and open Google Maps route in visiting order; separate chunks of up to five stops for mobile compatibility.|
|8|Choose two coordinated places, calculate straight-line distance, inspect each route leg and total.|
|9|Chronological location history based on recorded expenses and manual check-ins, not movements.|
|10|GPS is opt-in; author or trip manager may remove coordinates from editable records. Existing locks still apply.|
|11|Shared trip notes, editable by author or trip manager.|
|12|Named vehicle odometer start/end readings and actual kilometre differences.|
|13|Fuel estimate using kilometres, km/litre and user-entered price.|
|14|Booking manager: booking type, dates, reference and notes.|
|15|Upload original booking images and PDFs with existing Drive storage.|
|16|Browser speech recognition parses expense amount, description/category and uniquely matched payer.|
|17|Browser OCR suggests merchant, amount, date and tax; user reviews before saving.|
|18|OCR recognizes common UPI screenshot text, amount, recipient, date, reference and possible payment status. Never confirms or automatically records a payment.|
|19|Manager configures saved alcohol group; use it in the split form (active travellers only, manual split).|
|20|Personal expense entries are authenticated account-only records, excluded from shared ledger, group balance and reports.|
|21|Pinned shared notes appear first in Notes.|
|22|Memory book: PDF with trip/journey summary, selected shared notes and up to twenty available gallery photo previews.|
|23|Chronological journey records plus saved check-ins.|
|24|Actual departure/arrival date and time in IST, including overnight travel.|
|25|Manual check-in, with optional GPS and time.|
|26|Server-generated author and creation/update timestamps.|
|27|Attach original images/PDFs to a saved note.|
|28|Record voice notes (up to three minutes), upload only after confirmation; download the original audio.|
|29|Filter daily trip diary notes by date.|
|42|Shared shopping list, mark purchased or pending.|
|56|WhatsApp journey summary with stops, times, recorded kilometres and group expenses. Opens WhatsApp share composer, user chooses group and sends.|
|59|Trip countdown, planned date/time in IST set by manager; defaults to midnight on trip start date.|

## Local smoke test
1. Confirm the current Git working tree and branch, back up any uncommitted work, then unzip into the existing source root.
2. Run `npm run typecheck`, `npm test`, `npm run build`, `npm run dev`.
3. Open http://127.0.0.1:5173 and open a trip. Select **Travel tools**. Add a place or check-in with manual coordinates or the explicit GPS button. Declining permission must not prevent expense entry.
4. In Notes, add a note, pin, attach an image/PDF, record a short voice note, then filter the diary. In Journey, enter two odometer readings and actual journey timings. Try fuel calculation, set a planned departure, then share the summary.
5. In Personal & splits, add a personal expense; check that group spent/settlements do not change. Configure an alcohol group and use it in an expense.
6. In Bookings, save a booking before attaching documents. In Memory book, choose any available photo previews and note highlights and download PDF.
7. Optional browser automation: `npx playwright install chromium`, then (stop dev server if desired) `npm run test:e2e -- tests/e2e/travel.spec.ts`. The test server uses independent temporary demo data.

## Data/access decisions and limitations
- Travel records are stored as an optional part of the existing JSONB trip record, with independent optimistic version checks. No live data or database changes were made. Existing migrated trips start with empty travel sections. The travel module is lazily loaded; the remaining controls are in the existing expense and bill editors.
- Privately recorded expenses are filtered on the server, not cached in the shared browser trip data and not included in shared export or settlement. They are still stored in the trip database (database operators and backups may contain them), and permanently deleting the trip also deletes them. Trip authorization is required for access. Shared notes/places and uploaded original files are visible to authorized trip members. Viewer accounts have read-only shared records but may create their own private entries. Manager/author may edit shared records; shopping completion can be toggled by contributors. Archived or deleted trips restrict changes. The new travel features require online API availability (not queued offline). Refresh after conflict; no background location refresh.
- Existing media provider and quotas apply; files up to 100 MB, voice notes up to 20 MB. Save a booking/note first, remove its attachments before deleting it. Booking and note attachments are excluded from photo-retention cleanup; trip permanent purge still requires explicit media cleanup. Actual Google Drive storage requires the configured OAuth owner, as with the previous gallery. Use local demo file storage for local tests.
- GPS requires explicit browser permission and HTTPS or localhost. Accuracy varies by device. Optional OpenStreetMap raster tiles need internet and follow https://operations.osmfoundation.org/policies/tiles/ (attribution, no prefetch, best-effort availability); even if tiles fail, saved pins and directions links remain usable. Coordinates and directions may be sent to external services if the user chooses to share/open them. Distances are straight-line estimates, not road distances; Google Maps shows driving routes, which may be platform-dependent. No paid maps API or automated WhatsApp group bot is included.
- Speech recognition depends on browser support and may use its provider's speech service. OCR is heuristic; images only, review every field, including merchant, tax and reference. It does not verify a bank payment. PDF bill OCR requires manual review. Voice recording works on supported browsers with permission and requires confirmation to upload. The memory book uses small existing preview images rather than full originals to keep PDF size and memory use manageable.
- Browser end-to-end test was written but could not execute in the build environment because the Chromium executable behind its wrapper was not installed. TypeScript, 30 Node unit/integration tests, and Vite production build passed. Real phone GPS/mic, real Google Drive, OSM tiles, WhatsApp, and PDF download must be checked locally/live with a test trip.

## Deployment after local acceptance only
Use the existing backup process with pg_dump and pg_restore --list. Commit only intended files, push v2-live, manually deploy that commit in Render first (existing build/start commands), verify /api/health and /api/ready, then fast-forward main and deploy the matching Vercel production commit. Do not rerun legacy migration, reset Neon, rotate OAuth credentials or change hosting configuration for this update. Existing Drive originals are unaffected. Use a dummy trip for testing, not historical expenses.
