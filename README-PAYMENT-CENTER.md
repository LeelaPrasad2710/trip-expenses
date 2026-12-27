# TripLedger — Trip Payments & Settlement upgrade

Overlay for the existing TripLedger V2 project (32 travel features + 3 member/budget fixes, commit 5b01043). No new hosting service, package installation beyond the existing lockfile, Google OAuth change, database migration, or additional environment variable is needed. This is a code patch, not a database backup; keep your current Firebase, Google Drive, Render, Vercel and Neon settings.

## Local installation (Windows PowerShell)

1. Stop the local dev server with Ctrl+C. Save/commit any unrelated edits separately.
2. Extract the ZIP contents into the project root (the directory containing package.json). Allow the indicated source files to be replaced. Do not delete .git, .env files, data, or your existing project.
3. Run:

```powershell
cd "C:\Users\Vinayaka\Documents\Projects\trip-expenses\trip-expenses"
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

Open http://127.0.0.1:5173/ and test a local demo trip before deployment. Local demo payments are not live payments. The frontend and backend must both be updated. Confirm that your local testing environment is not configured to write to production. Do not use a real UPI transfer simply to test this interface.

## Using the feature

Open a trip → **Settlements** → **Trip payments**.

- **Settings:** choose money handler and payment workflow. Hybrid is the default; it supports advance collection + direct expense payments. Centralized routes net balances through the handler. Individual suggests direct transfers between debtors and creditors. All modes use the same underlying arithmetic.
- **Advance:** choose Request advance, review individual budget-based amounts, set a due date, and create the round. The handler's own estimated share is displayed but not requested from them. Enter 0 to skip a traveller, customize amounts or intentionally create an additional round. Share the single authenticated link to your WhatsApp group.
- **Member:** sign into the existing Firebase account, link the correct traveller (use existing trip invitation/member linking), open the link, and select your request. If the recipient has shared a UPI ID in Profile, open the UPI app or scan the exact amount QR. Otherwise pay directly. Submit date, actual amount, method, reference and/or compressed screenshot. Cash can be recorded with explicit acknowledgment. A member can only submit their own requested payment; trip managers can record actual payments on behalf of unlinked travellers. The group link does not grant access or automatically invite a person.
- **Payment history:** recipient or authorized owner/admin verifies actual receipt; the balance updates only on confirmation. Reject incorrect proof with a reason. A manager may manually record and explicitly verify an offline receipt. Review payment history before paying again; a QR or mobile payment-app launch is not bank confirmation. Closed/stale requests cannot receive new submissions, but existing submitted receipts can still be reviewed. Confirmed transfers cannot be edited or deleted via the normal trip editor.
- **Final settlement:** record all actual expenses, review pending proofs and any legacy records, then Review & publish. The user can route via the handler, use direct suggestions, or edit the route list (it must reconcile every exact net balance without circular payments). Publishing closes prior requests; confirmed historical payments remain. A final payment can be requested after the trip is marked completed; archived/deleted trips remain read-only. Publishing a final settlement is a review of the recorded transactions, not a lock on the trip. Financial changes mark the round stale; review and republish before requesting further money. Pending proofs must be reviewed first.
- **Exports:** Excel/PDF for trip payment summaries and individual statements, member CSV, payment history and suggested transfers. Names rather than photos. Screenshots and bank references are not part of exports. Standalone UPI QR tool remains available under Payment history.

### Examples (10 travellers, budget INR 80,000)

- 9 travellers pay the handler INR 8,000 each. The handler's own estimated contribution is INR 8,000. The INR 72,000 of verified transfers is NOT an expense.
- Actual total INR 85,000 paid to vendors by the handler: equal actual share INR 8,500; each other traveller pays INR 500 to the handler.
- Actual total INR 75,000 paid by the handler: equal actual share INR 7,500; handler refunds INR 500 per other traveller.
- Member 1 contributed INR 8,000 and directly paid INR 2,000 of the group's expenses. Actual share INR 8,500: the member should receive INR 1,500. The remaining travellers' balances determine who pays whom.
- Different splits (e.g. alcohol member group, participation dates, manually selected travellers), expense refunds, already confirmed settlements, and exact paise remainders are respected.

Net member receivable = net group expenses paid on behalf of trip − actual allocated group expense share + confirmed transfers sent − confirmed transfers received. A negative net means money to pay. Advance and refund requests alone do not count, and pending proof does not change net balances. Private expenses remain outside this calculation.

### Historical records and privacy

Legacy `trip.funds` were previously tracked separately and were not part of settlement balances. This patch does not silently treat old fund records as new money. In Payment history → Legacy payment records, the manager reviews each deposit:
- **Count once** only if the money actually changed hands and is not already represented in settlement history.
- **Link** to a matching already-confirmed payment; no second transfer is added.
- **Exclude** if it was not an actual advance.

Pending legacy settlement records can be reviewed or rejected; confirmed legacy settlements continue to count. Do not reconcile the same payment twice. When a verified legacy fund is counted, the original record is preserved and one new ledger transfer is created with an audit link. The generic trip-edit endpoint does not allow altering money history after the payment center has been activated. Exception: an actual new refund or correction transfer may be recorded separately; if a confirmed receipt was entered in error, contact the operator for a reviewed accounting correction rather than deleting history or pretending money moved.

Payment request/proof state lives in the existing trip record (JSONB in Neon). New proof images are compressed to at most 200,000 encoded characters each, and total stored screenshot data is capped at 6,000,000 characters per trip. Use a UTR/reference if screenshot storage is full. Ordinary workspace sync excludes the private payment-center data, and both new and old screenshots/references are removed from ordinary trip responses. Proof retrieval requires existing trip authorization and is restricted to payer, recipient and managers. Old clients or downloaded backups may still contain historically exposed screenshots. Full private PostgreSQL backups preserve the payment-center records; generic trip JSON or Excel/PDF exports are not complete database backups.

No bank or UPI payment gateway, automated WhatsApp bot, webhook, auto debit or transfer verification is added. WhatsApp messages open for the sender to review and send. UPI app support depends on device; a QR or UPI ID can be used instead. Some payment providers may apply their own limits or fees. No new paid service is required by this upgrade; existing hosting/storage limits remain.

## Feature checklist

| No. | Implementation |
|---:|---|
| 1 | From/To date input intrinsic sizing and mobile stacking |
| 2 | Itinerary Date/Estimated cost sizing, stacked on narrow screens |
| 3 | Checklist URL wraps independently of delete button and opens safely |
| 4 | Native date/time controls constrained across app; date range message |
| 5 | Trip payment dashboard with advance/final/history |
| 6 | Handler and workflow settings |
| 7 | Budget share suggested per scheduled traveller |
| 8 | Custom amount per traveller, zero skips |
| 9 | Multiple collection rounds with explicit extra-round approval |
| 10 | Due dates and overdue labels |
| 11 | Common authenticated payment-request URL |
| 12 | Group WhatsApp share (manual sending) |
| 13 | Amount-specific UPI URI for linked payer |
| 14 | QR download/share and standalone QR tool |
| 15 | Compressed screenshot submission |
| 16 | Actual date, payment method and transfer reference |
| 17 | Cash recording, explicit actual-payment acknowledgement |
| 18 | Partial payments; verified amount capped by active request |
| 19 | Pending/submitted/partially paid/confirmed/rejected/closed/stale |
| 20 | Recipient or manager verifies actual receipt |
| 21 | Normalized duplicate reference and exact screenshot detection |
| 22 | Advance amounts, submitted proof and collection progress |
| 23 | Per-payer WhatsApp reminder (only unsent outstanding amount) |
| 24 | Actual shares based on existing group expense splits |
| 25 | Deduct verified advances |
| 26 | Credit direct group payments |
| 27 | Additional amounts after trip |
| 28 | Refund/reimbursement routes for net creditors |
| 29 | Hybrid, individual and centralized modes |
| 30 | Netting of suggested transfers (efficient greedy netting; not a globally optimal transfer-count solver) |
| 31 | Explicit payer, recipient and exact amount |
| 32 | User-edited routes validated against exact balances and checked for cycles |
| 33 | Individual request rows and individual reminders |
| 34 | Recipient UPI details where the profile opts in; fallback manual transfer |
| 35 | Final and refund submission proof |
| 36 | Receipt confirmation before balances change |
| 37 | Financial snapshot invalidation and recalculation; preserve verified transfers |
| 38 | Review and publish final requests, including zero-balance final review |
| 39 | Member settlement status and partial request status |
| 40 | Per-member payment statements |
| 41 | Transaction history with review date, actor, status and proof |
| 42 | WhatsApp current/final settlement summary |
| 43 | Excel, PDF, member CSV |
| 44 | Round and transfer review audit, existing trip activity log |
| 45 | Immutable verified ledger, no payment double count, idempotent ops/revisions |
| 46 | Authenticated proof retrieval and redaction from generic responses/caches |
| 47 | Private expenses excluded from group balances |
| 48 | Preserve legacy trips, expenses, settlements and fund records; reviewed legacy reconciliation |

## Test outcome

- TypeScript typecheck: PASS.
- Node test suite: 37 tests PASS (30 existing plus 7 new payments tests). New tests cover calculation examples, split credit and exact reconciliation, approvals/duplicate proof and ACL, stale snapshot, legacy deposits, completed-trip settlement, persistence and protected generic API mutations.
- Production Vite build: PASS.
- Added Playwright tests for multiple viewport widths, native date inputs, itinerary, long checklist links, advance creation/partial verification, authenticated request deep links and final recalculation. Browser execution could not complete in the build environment because its Chromium executable was missing. Verify the layout and payment flow on your actual iPhone Safari, Android and desktop before deploying. Native UPI and WhatsApp handoff must be manually tested with your device; do not send test money to real accounts.
- Existing production data and services were not accessed or modified.

## Production handoff (only after local confirmation)

1. Back up the current **production** Neon database using the unpooled connection + pg_dump, and validate via pg_restore --list. Use your existing backup procedure. Keep the dump private.
2. Confirm the Git working tree has only intended changes. Use v2-live; push it after reviewing the diff. Do not commit .env files, data, dumps, user screenshots or credentials.
3. Render v2-live: deploy latest commit manually (existing commands remain), check /api/health and /api/ready.
4. Fast-forward main to the tested v2-live commit, push main to trigger Vercel. Verify the new production deploy commit and refresh the page.
5. Test the group link and approval flow on an explicitly disposable trip first. Do not submit test transfers against real historical trips.

If rolling back server code after real payments are recorded, coordinate frontend and backend and preserve the full database. Old releases do not know the new private payment-center workflow; restoring an old database dump would discard transactions made after that dump. Do not restore automatically.
