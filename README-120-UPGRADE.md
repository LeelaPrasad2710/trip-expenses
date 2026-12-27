# TripLedger — usability and coordination upgrade

Overlay for the existing TripLedger repository at the payment-center release (efba01a). Extract the ZIP into the repository root and replace matching files. It is not a full standalone repository. Do not delete the existing project, credentials, environment files, node_modules, or production data. No additional dependency, hosting service, environment variable or explicit database migration is required by this patch. New optional records use the existing workspace persistence. No production changes have been made by packaging this upgrade.

## Local validation (Windows PowerShell)
1. Check that the working tree is clean and on v2-live, then fetch and fast-forward BEFORE extracting. Do not overwrite other uncommitted work.
2. Extract the ZIP into the repository root, preserving folder structure.
3. Run:

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

Open http://127.0.0.1:5173/ and test using local demo data, not production credentials. To run browser tests, install Chromium locally, then run `npx playwright install chromium` and `npm run test:e2e` (stop the dev process first). Browser tests are supplied/updated but have not been executed in the packaging environment because the Chromium executable is absent. Verify mobile Safari on a real iPhone as well.

## Payment behavior
- Planned budgets, booking/vendor dues, advance requests and actual expenses remain separate.
- An advance enters the confirmed payment ledger only after confirmation. In a combined payment, one bank transfer of ₹16,000 can allocate ₹8,000 to each of two members. One reference and proof are recorded for the actual payer, credits are allocated exactly once.
- A correction voids a mistaken ledger record, retains its audit record and proof, and recalculates balances. For combined payments it voids all linked allocations. It does not refund money at the bank. Use a real payment/refund record for money actually transferred.
- UPI/WhatsApp links are user-initiated. No automatic bank verification, background GPS tracking, or automated WhatsApp delivery has been introduced.
- Vendor and booking due records are planning figures until actual expenses are recorded; do not duplicate expense records.
- Private packing and emergency details are not shared unless deliberately made shared.

## Test checklist
Check the following before committing:
- Owner, member and viewer: sign-in, invitation/join, roles, edit conflicts, private records and logout.
- Trip cards, all member photos, dates and itinerary on small screens and dark mode.
- Expense add/edit, custom splits, personal expenses, reporting filters and audit history.
- Advance requests, partial payments, multiple collectors, combined payment, duplicate reference, proof privacy, verified correction, final settlement and refunds.
- Trip plan, polls, shopping, assigned tasks, notes, rooms, vehicles, attendance, emergency details, booking times, maps and file browsing.
- Gallery filtering, file uploading and retry, bill review, storage cleanup and Google Drive connection.
- Notifications, refresh, offline queue and cache isolation between two accounts.

After successful local testing, make a fresh Neon production backup (pg_dump/pg_restore --list), commit only intended source files to v2-live, push, deploy the backend on Render first and check /api/health and /api/ready. Then fast-forward main to the tested commit and push to trigger Vercel. Verify the frontend and backend use the same release. Keep the previous deployment and backup until verified. A database dump does not include external Google Drive file contents; keep a separate media backup if needed.

## Scope checklist
A = implemented or improved in this patch; E = existing capability retained and made easier to reach where applicable; P = partial implementation or follow-up; V = verification pending. These are scope labels, not individual test pass claims. See the final test run and local browser checklist. The new features have targeted API/math tests, but browser-level behavior, real Drive/UPI and production integration require local validation.

| # | Improvement | Status |
|---:|---|:---:|
| 1 | Group current/upcoming/completed trips | A |
| 2 | Personal payment summary on home | A |
| 3 | Continue current trip | A |
| 4 | Smaller welcome area | A |
| 5 | Countdown on trip cards | A |
| 6 | Budget/actual/per-person figures together | A |
| 7 | Clickable trip cards | A |
| 8 | Actionable alerts | A |
| 9 | Completed trips by year | A |
| 10 | Pin trip | A |
| 11 | Simplified trip creation | A |
| 12 | Add individual members | A |
| 13 | Cover preview | A |
| 14 | Budget per traveller | A |
| 15 | Departure time | A |
| 16 | Template categories | A |
| 17 | Safe trip duplication | E |
| 18 | Simplified expense form | A |
| 19 | Default payer to signed-in member | A |
| 20 | Category suggestion | A |
| 21 | Member share preview | A |
| 22 | Advanced options | A |
| 23 | Mobile expense cards | A |
| 24 | Collapsible filters | A |
| 25 | Daily subtotal | A |
| 26 | Direct expense editing | E |
| 27 | Expense change details | A |
| 28 | Private expense shortcut | A |
| 29 | Vendor refund separately labelled | A |
| 30 | Possible duplicate warning | A |
| 31 | Member/manager payment views | P |
| 32 | Pay/receive/cleared summary | A |
| 33 | Preferred collector | A |
| 34 | Fixed or percentage advance | A |
| 35 | Verification inbox | A |
| 36 | Paid and verified dates | E |
| 37 | Advances vs direct spending | A |
| 38 | Final settlement after trip | A |
| 39 | Preview payment calculation | E |
| 40 | Audited payment correction | A |
| 41 | Detailed payment statement | A |
| 42 | Trip closing report | A |
| 43 | Invitations accessible in members | A |
| 44 | Reusable group invitation first | A |
| 45 | Link existing travellers with review | E |
| 46 | Member pictures/name/account status | A |
| 47 | Prompt to review newly joined members | A |
| 48 | Resplit from start or joining date | A |
| 49 | Preserve custom/locked expenses | E |
| 50 | Member totals | A |
| 51 | Permissions | E |
| 52 | Journey timeline | A |
| 53 | Departure and arrival times | A |
| 54 | Complete itinerary activity | A |
| 55 | Shopping, checklist and tasks together | P |
| 56 | Pinned notes | E |
| 57 | Short readable checklist links | A |
| 58 | Capture location from quick actions | A |
| 59 | Map directions | E |
| 60 | Expense/place map filters | A |
| 61 | Vehicle-level journey/fuel summary | P |
| 62 | Straight-line vs road-distance distinction | A |
| 63 | Booking times | A |
| 64 | Photo filters by date and uploader | A |
| 65 | Thumbnail-first loading | E |
| 66 | Retry failed uploads | A |
| 67 | Select date-filtered photos | P |
| 68 | Photo storage estimate | A |
| 69 | Cleanup warnings and estimated space | A |
| 70 | Bill workflow labels/status | A |
| 71 | Responsive bill review | A |
| 72 | Review OCR suggestions | E |
| 73 | Unified files view | A |
| 74 | Actual paid vs owed | A |
| 75 | Chronological chart | A |
| 76 | Category estimates | A |
| 77 | Remaining budget per day | A |
| 78 | Explain balance calculation | A |
| 79 | Export scope | A |
| 80 | Grouped export menu | A |
| 81 | Personal payment totals | A |
| 82 | Attendance planning | A |
| 83 | Polls | A |
| 84 | Assigned tasks | A |
| 85 | Shared/private packing | A |
| 86 | Room assignments | A |
| 87 | Vehicle assignments | A |
| 88 | Emergency contact privacy | A |
| 89 | Announcements | A |
| 90 | Daily journey summary | A |
| 91 | Reusable split groups | A |
| 92 | Multiple advance collectors | A |
| 93 | Combined family/couple payment | A |
| 94 | Vendor outstanding | A |
| 95 | Booking advance/due records | A |
| 96 | Expense approval filtering | A |
| 97 | Pre-trip category budget | A |
| 98 | Cash register | A |
| 99 | Payments across trips | A |
| 100 | Trip closing checklist | A |
| 101 | Advance notification | A |
| 102 | Review/rejection notification | A |
| 103 | Pending payment reminders | A |
| 104 | User-initiated WhatsApp group summary | A |
| 105 | Booking reminders | A |
| 106 | Notification preferences | P |
| 107 | Account-specific unread state | A |
| 108 | Alerts open relevant screens | A |
| 109 | Active-aware polling/backoff | A |
| 110 | Cold-start handling | A |
| 111 | IndexedDB cache and storage fallback | P |
| 112 | Payment alerts | A |
| 113 | Chronological date ordering | A |
| 114 | Report scope/labels | A |
| 115 | Saved collapsed filters | A |
| 116 | Period totals | A |
| 117 | Clear cache/sign-out isolation | A |
| 118 | Database vs media backup guidance | A |
| 119 | End-to-end test coverage | V |
| 120 | Consistent refresh/conflict handling | P |

Follow-ups: member/manager view defaults are simplified rather than two completely separate dashboards; shopping, tasks and checklist remain separate record types grouped together; room/vehicle assignment is not yet directly linked to individual odometer/fuel entries; date-filtered photo selection selects the visible page, not every matching file across pages; notification preferences are local to the device/account; the IndexedDB cache and offline behavior need browser testing; some subsidiary screens still require manual refresh on changes/conflicts. No claim of 120 independently verified fixes is made.

## Browser validation follow-up
The first Windows run passed all 43 API/domain tests and 7 of 12 browser tests. Three tests used
old display labels (bill conversion, daily plan, GPS capture). The roster test checked images
before scrolling the lazy-loading card into view. The offline navigation test exposed a likely
incomplete shell precache: the build had not included every lazy-import dependency.
The follow-up patch corrects these test paths, verifies actual bill persistence after conversion,
keeps avatar clicks from opening the trip, and caches all generated local JS/CSS for a consistent
offline shell without caching API responses. The standard npm test script now enumerates file
names cross-platform. The patch passed typecheck, all 43 API/domain tests, build, and the static
precache manifest check. The 12 browser scenarios still need to be rerun locally before deployment.
