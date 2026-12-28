# TripLedger – simpler trip handling, member payments and navigation
Overlay update for the production baseline **57d2624** (120 improvements). Website only. No new service, database table, paid integration or credentials are needed.

## Install on the existing project
1. Check out `v2-live`. Ensure `git status --short` is clean before extracting.
2. Extract this ZIP directly into the repository root, allowing replacement of the included files. Do not delete existing project files or overwrite environment files.
3. Run:
   - `npm ci`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npx playwright install chromium` (only if not already installed)
   - `npm run test:e2e`
   - `npm run dev` for manual testing.
4. Test with disposable trips before releasing. Take a fresh Neon production backup, then commit/push, deploy Render first, verify health and readiness, and merge to main for Vercel.

## How to use
- **Member list → Remove member → Remove and resplit.** Owner only. The preview shows the new balances. Ordinary shared expenses can be spread across all remaining participating travellers; manual/custom groups preserve their remaining participants and weights where possible. When the departing traveller is a real payer, a payment participant or otherwise required by ledger references, they remain inactive in the historical ledger; actual payments and spending are preserved. Draft/deleted entries are kept for audit but their split references are repaired. Locked expenses containing this member must be unlocked first. Existing requests involving a removed member are closed; other unpaid members in the same closed round may need fresh requests. Access to the removed linked account is revoked. The owner and money handler cannot be removed directly.
- **Member list → Request advance / record paid:** select an amount, create a request link, open WhatsApp to send it, or choose Already received this advance and record the method, date and proof. Existing request amounts can be recorded against that request. A QR code or screenshot does not independently verify payment.
- **Member balances → Request money:** negative balances offer a debtor-specific request. The suggested recipient is preselected when available; choose another eligible creditor if desired. Amount is capped at both parties' outstanding balances, and live open requests cannot over-reserve a balance. If a final plan already exists use its existing requests. Changed financial balances may make individual requests outdated, requiring a fresh review.
- **Members → Groups, vehicles & couples:** set vehicle names and passengers, and pair two travellers as partners. Opposite balances are matched within a couple first; residual or same-sign balances are matched with the wider group. No assumed payment is recorded. General PDF suggested routes and the payment dashboard use the same logic. Attendance is removed from the UI, but old attendance data is retained for compatibility.
- **Add expense → Transport → Vehicle:** select the saved vehicle. Choose Split among vehicle passengers if that is what the expense applies to. The saved vehicle name is shown in expense history and exports. The actual payer still must be selected correctly.
- **Payments → Pay someone:** select payer, recipient and amount. Generate a real UPI QR using the recipient's shared UPI ID (INR only). Pay in the UPI app; then record the actual transfer, or submit proof for recipient verification. Use an existing payment request when one is open for this pair. Only the actual recipient or a trip manager can confirm receipt. Cash, UPI and agreed old-credit offset are supported; an offset needs a reference and genuine agreement. Verified transfers update balances but never count as trip expenses.
- **Payment requests:** Mark received and select payment date/method. Past / cancelled requests are inactive collections; their verified transfers still appear in the history. Requests are only links, not actual payments. WhatsApp opens a message composer for the user to send; there is no automatic bank or WhatsApp verification.
- **Overview:** five compact cards, one row on wide displays and responsive wrapping on phones; inline digital departure countdown; active traveller profile hover/tap balance and confirmed transfer details. Individual expense share versus estimated budget is shown in the Member list and Member balances.
- **Expense deletion:** only the owner can delete or restore expenses. Non-owners can still enter permitted expenses. Deletion hides the record from active totals and preserves it in Deleted status plus an explicit change log. Drafts remain excluded until posted.
- **Resplit:** disabled when no posted expenses or no earlier usual shared expenses omit a current traveller. Historical-review notifications only appear if a linked join actually follows an existing posted expense not including that member.
- **Edit trip:** status buttons for completed / reopen, archive / restore, and owner-only move to recycle bin. The old scattered controls are removed from Reports & settings. Use the Member list for removal, not the traveller editor.
- **Notifications:** actual activity newest first, time shown in IST; completed-trip budget warnings removed. Remaining actionable alerts still appear. Reload retains the last trip/tab in the same browser session; incoming payment links retain priority.
- Quick actions no longer duplicate Invite people.

## Verification
48 unit/API tests passed, TypeScript check passed and production build passed. Updated browser tests cover navigation after reload and new member removal/vehicle flow. Browser test run in the build environment could not start because its Chromium executable is missing; run the 13 browser tests locally before production. No real production accounts, bank transfers or database rows have been modified.
