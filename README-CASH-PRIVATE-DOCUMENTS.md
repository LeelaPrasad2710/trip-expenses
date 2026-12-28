# Cash tracker, private profile documents and UI fixes

## Payment sharing
WhatsApp shares direct `upi://pay?pa=...&pn=...&am=...&cu=INR&tn=...` payment links, including an individual link for each available amount and recipient in a group share. The recipient's shared profile UPI ID, recipient name, trip name and exact INR amount are filled in. No TripLedger tracking URL, including localhost, is included in these WhatsApp messages. If no valid shared UPI ID is available or the trip is not INR, provide manual payment instructions instead.

The **Direct UPI payment link** can also be copied or opened. Depending on the messaging app, device and browser, a raw UPI link may not become clickable. Copy the UPI ID and amount manually in that case; in production an optional browser-compatible, no-login HTTPS payment link is available separately inside the request dialog. It is not the default shared link. The link is a static payment instruction, not a live balance or payment gateway; verify the current amount and recipient, and do not pay twice. A separate authenticated tracking link remains available for recording proof and confirming receipt. Local demo WhatsApp messages carry a prominent test-data warning and must not be used to make real payments; they contain no local URL. Local tracking records do not exist on the production server. VITE_PUBLIC_APP_ORIGIN optionally configures the canonical HTTPS website for cloud builds.

## Private documents
Up to three PDF/JPG/PNG/WebP files, maximum 2 MiB each. Owner-account access only (not trip owner or admins); separate encrypted table, AES-256-GCM, no trip sync, no shared Drive or public links. Only download original file; no embedded previews. File signature and size validation is not malware scanning. Use masked/redacted ID copies and avoid real ID documents in demo. Database backups retain encrypted historical data. Keep the key securely separate from DB backups; if key is lost, documents cannot be decrypted.

**Before production deployment:** Generate a random key in PowerShell using Node and copy directly into the clipboard:

    node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))" | Set-Clipboard

In Render → Environment add PROFILE_DOCUMENT_KEY with the copied value. Save the key in a secure password manager and never commit it or paste it into chat. Do not generate a replacement key after documents have been stored. Existing trips and profiles remain unchanged; backend creates the new table on startup. The demo generates its own local key. Until the production key is configured, document operations fail closed without affecting other website features.

## Cash tracker
**Edit trip → Estimated trip budget → Cash portion of total budget.** Set the total to 71500 and the cash portion to 21500, and the online / non-cash allocation automatically becomes 50000. Overall budget stays 71500, not 93000. Leave blank to keep older trips unallocated; zero is a valid all-online budget. All values are integer minor units and the cash portion cannot exceed total budget. Overview shows planned budget, net active spending and remaining amount for cash, online/non-cash and overall. Cash and online remaining always sum to overall remaining. Cash refunds reduce cash spending, and other payment methods are considered non-cash. Category budgets and per-person estimates still use the one existing total budget.

**Actual cash on hand:** On each trip Overview, Add cash records opening cash and top-ups. Cash expenses and refunds are derived from the existing active expense ledger. Cash spent already reduces total budget; cash in/out movements only change cash on hand. Internal member advances/settlements do not count as expenses and do not automatically change physical trip cash. Record actual money entering/leaving the pool separately to avoid double-counting. Cash withdrawals cannot exceed the recorded available amount; actual cash spending above recorded opening funds displays a negative balance warning. Owners and admins can record changes; all trip members can view totals. Cash history is append-only, with a downloadable CSV; use an opposite movement and reason to correct an entry. Old trips default to no recorded opening cash — add their actual cash funds if required. When first adding cash, the planned cash amount is suggested for convenience, but must be confirmed and recorded. No physical cash is inferred from budget amounts or payment screenshots.

## Local verification

    npm run typecheck
    npm test
    npm run build
    npm run test:e2e
    npm run dev
