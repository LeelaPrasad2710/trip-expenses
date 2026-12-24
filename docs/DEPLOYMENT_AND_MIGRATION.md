> **Live upgrade notice:** For the production cutover use the root README-LIVE.md and the guarded npm run migrate:live workflow. The original migrate:legacy command is retired in this patch. The original database stays untouched except for the new V2 table.

# Cloud configuration and migration

## Separate local test from cloud

Demo mode is the default and only binds to loopback. For a public deployment, set APP_MODE=production, DATABASE_URL, FIREBASE_PROJECT_ID, APP_ORIGIN (exact HTTPS origin), and PORT in the host environment. At Vite build time set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID. Use the Firebase web configuration for your project; enable Google sign-in and authorize the exact production domain. Only public Firebase web configuration goes to the browser. Never put DATABASE_URL or service credentials in a VITE_ variable.

Build with npm ci && npm run build. Start with npm start. The Node server serves dist and /api on one origin; no separate cross-origin API URL or Railway/Render mix required. Set your host's health and readiness probes to /api/health and /api/ready. DB connections have bounded pool, connection timeout and statement timeouts. Back up and verify TLS config with your database provider; use their secure connection URI and certificate requirements. Do not disable certificate verification merely to connect.

The supplied Firebase JWT verifier validates token signature, issuer, audience, expiration and time claims with Google public certificates; it does not query revocation state. Role ACL is enforced per API operation. In production, use a trusted admin provisioning process; monitor auth failures, rotate credentials, and consider Firebase Admin SDK revocation checks, distributed rate limiting, and penetration tests. Share invitations are hashed, expire in seven days, and are one-time. Viewers must sign in; no anonymous public links. Approvals/settlement confirmations are owner/admin controlled, not verified bank events.

## Sleeping issue

A browser frontend cannot stop a sleeping hosting service. The new design reduces cold-start impact through small initial bundle, local cache and pending offline saves. The backend has /api/health (process is serving) and /api/ready (database query). A host-managed health check is not a guarantee against free-tier inactivity suspension.

- Simplest local test: no hosting fee and no sleeping service; browser and local server must be running.
- Always-on host: choose a host subscription with explicit always-on service for the API and PostgreSQL; costs and availability depend on provider. We have not changed your actual plan or deployed.
- Serverless evaluation: possible, but the current Node HTTP process and local demo file adapter cannot simply run as an ephemeral/serverless function. Adapt the handler, use pooled managed Postgres, externalize rate limiting and jobs, and test cold starts and timeouts. Do not deploy a demo filesystem on ephemeral hosting.
- Do not bypass provider inactivity limits using artificial traffic; configure allowed health monitoring and real uptime alerts. Use a provider-supported health monitor and incident notifications; never expose credentials or data.
- Scheduled backups, recurring jobs and Web Push require host services/scheduler, delivery credentials, and monitoring. None are activated from this ZIP.

## Migrate legacy PostgreSQL (after local testing and password rotation)

Use a staging database clone, not the only production database. Make a full database backup using your provider or pg_dump first. Verify you can restore it. Keep old production app running unchanged.

1. Map each old trip_id to the correct **Firebase UID**, using verified owner records, not display names. The old created_by field could be ambiguous; never grant access solely from a name. Example file, owner-map.json (not committed):
   {"TRIP-001":"verified-owner-firebase-uid"}
2. Configure a secure DATABASE_URL in a local .env or environment. Do not paste into shared logs.
3. Run a dry run, which reads the three legacy tables and writes a private local JSON backup and validation report under data/:
   npm run migrate:legacy -- owner-map.json
4. Review data/legacy-migration-report.json and the private backup. Any malformed trips (invalid splits, missing handler, invalid dates, missing owner mapping) are rejected, not silently corrected.
5. Once reviewed, run:
   npm run migrate:legacy -- owner-map.json --apply
   V2 writes new trip IDs prefixed legacy- into trip_workspace_v2. It skips preexisting IDs rather than overwriting. Old rows are never updated/deleted.
6. IMPORTANT: Old expense entries have member_amounts (treated as expense shares) but no explicit payer allocation or payment method. Migrated rows provisionally assign the old money handler as payer and method Other, with a visible review warning. Confirm every legacy payer and settlement independently, correct amounts/payers, then reconcile opening and closing balances. No actual settlement records can be inferred from the original schema. Imported owner must re-invite users deliberately. This may change balances if original money handler was not the payer.
7. Compare counts/sums and historical logs, verify in staging using real Firebase accounts, and have users approve the cutover. This migration has not been executed against your live schema; the uploaded ZIP did not contain the database itself.

## Local/private database backup and restore

npm run backup creates a private JSON snapshot under data/backups. In production mode it backs up V2 rows including ACL/login IDs and invitation hashes. Treat as sensitive. Configure an encrypted off-site retention policy plus host-scheduled backups. Use provider-native PostgreSQL backup for actual production recovery.

node scripts/restore.mjs data/backups/<file>.json
validates a backup in dry-run. Add --apply only after inspection. It never overwrites an existing trip ID. If one row conflicts, previously inserted rows stay inserted; restore into a fresh staging database instead. Stop the server when restoring local files to avoid concurrent updates. Browser JSON exports are different: use UI Settings / Restore from JSON, which creates new copies.

## Operational limits / approval gates

- Offline cache and receipt attachments are device-local, not encrypted separately. Clear site data on shared devices. Storage quotas can block saves; export or remove unneeded data.
- Offline pending changes are optimistic, retried idempotently. Revision conflicts require manual reconciliation/export/discard. Whole-document synchronization is suitable for moderate-size trips; use server-side expense pagination/normalized tables and object storage for much larger trips.
- Live collaboration currently polls while visible (25 seconds), not WebSockets. Distributed rate limiting and background sync require infrastructure.
- Receipt OCR and voice availability depend on browser support, connectivity and permissions; OCR output must be reviewed. Microphone processing behavior depends on browser service. Avoid scanning sensitive data on shared devices.
- UPI links/QR do not pay automatically. Verify recipient and amount in your payment app, and independently verify receipt.
- No automatic email invites, background Web Push, unattended recurring charges or real-time bank integration in this release.
- Actual production database, Firebase multi-account access, host cold-start timings, backup disaster recovery, large-scale loads, Lighthouse score and browser/OS matrix need staging validation.
