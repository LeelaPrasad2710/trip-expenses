# TripLedger V2 — smart invitations update

Apply this small overlay to the **existing V2 source project**. Do not extract the original full V2 archive again or overwrite private local data. This ZIP contains only source files, tests and instructions; no database credentials, snapshots, Firebase secrets or data files.

## What changed

- Open a trip → Sharing → Invite travellers. Select Contributor, Admin or Read-only viewer.
- **Add automatically on joining:** the recipient signs in with Google, accepts the single-use invitation, and their verified account profile name (or a distinct nickname they supply) becomes a new traveller for future expense splits.
- **Link existing:** choose a previously created manual traveller name. The recipient joins and is securely linked to that exact expense-splitting name. This is preferable for old trips where the person's name already exists. The invitation grants account access; it does not recalculate historical expenses.
- **Access only:** grant access without adding a traveller. This is the default when choosing Read-only viewer.
- Each link expires in seven days and can be revoked before use. Create a separate one-time link for each recipient; the owner cannot accidentally consume their own link.
- Copy or share directly through WhatsApp. The secret token is stored hashed on the backend; unused links cannot be recovered from the list, so copy the link when created or revoke it and create another.
- The owner's Sharing panel lists linked/manual travellers, pending invitations and account access, with Google display names and available profile photos rather than raw UID text. Existing users who joined before the update are shown as unlinked until they accept a new explicit invitation to link an existing traveller.
- Existing traveller names cannot be silently claimed just by using the same Google display name. A duplicate name is rejected without consuming the link; the owner can choose the existing traveller explicitly, or a *different* person can supply a distinct nickname.
- Revoking someone's account access keeps their traveller name and all historical expense splits. Names used by historical expenses must not be removed. Reopening a closed trip is required before adding new travellers.
- New trips initially use the signed-in user's profile name as their first traveller; other manual travellers remain supported.

## Compatibility and data protection

No SQL schema change, new database, hosting account, credential rotation or historical migration is required. The existing Neon table stores JSON trip records; the new server stores account/invitation metadata alongside the existing trip. Existing legacy invitations remain access-only to preserve their original meaning. The enhanced invitation action logs a join and increments the trip revision, so stale saves cannot overwrite new members. If a device has offline changes during a join, review the conflict; export pending changes before discarding/re-entering them. All prior splits, payment records and amounts are retained.

The old server understands access-only invitations, but **after linked users join, rolling back to the old server can remove profile-link metadata on subsequent trip edits**. Fix forward or preserve a database backup and reconcile before rollback. Do not re-run the historical migration.

## Apply and test locally (Windows PowerShell)

Use your Git-linked folder, not the earlier ZIP folder:

    cd "C:\Users\Vinayaka\Documents\Projects\abc\trip-expenses-live"
    git status --short
    git fetch origin
    git switch v2-live
    git pull --ff-only origin v2-live
    git merge --ff-only origin/main

If git status is not clean, or any command fails, stop and review before extracting the patch. Do not force push. The original live Git setup is Render on v2-live, Vercel on main.

Extract the ZIP *contents* into trip-expenses-live, accepting file replacements. The existing private files, data directory, and environment settings are not part of the ZIP. To test:

    npm ci
    npm run typecheck
    npm test
    npm run build
    npm run dev

Open http://localhost:5173. Local demo mode uses a single identity; you can create/revoke invitations and see the sharing panel, but real two-Google-account joining must be tested online. The local demo must not use production credentials. If the original trip-expenses folder is your preferred demo project, the same patch can also be applied there without replacing its existing data.

## Deploy backend first

In the trip-expenses-live folder on v2-live, stage only the files from this overlay:

    git add backend/auth.mjs backend/invitations.mjs backend/server.js src/App.tsx src/components/TripDetail.tsx src/components/TripSharing.tsx src/index.css src/lib/useWorkspace.ts tests/api.test.mjs tests/invitations.test.mjs tests/e2e/sharing.spec.ts README-INVITATIONS.md
    git status --short
    git commit -m "Add smart traveller invitations and sharing status"
    git push origin v2-live

Do not stage data/, .env files or ZIPs. In Render, retain existing 10 environment variables, build command, start command and database. The deployed branch remains v2-live and Auto-Deploy is Off. Use Manual Deploy → Deploy latest commit. Verify the expected new commit is Live:

    Invoke-RestMethod "https://trip-expenses.onrender.com/api/health"
    Invoke-RestMethod "https://trip-expenses.onrender.com/api/ready"

Both should return ok=True; health mode must be production. If the Render domain is authorized in Firebase, you may also open that site and verify the new Sharing interface. Do not invite real users yet.

## Deploy frontend on existing Vercel domain

Only after the new Render backend is live:

    git switch main
    git pull --ff-only origin main
    git merge --ff-only v2-live
    git push origin main

Vercel will build production from main. Wait for Ready. Do not change Vercel's production branch, Neon integration, existing environment variables, or site domain. If Git reports divergence, stop rather than force a merge. Reload the existing site (Ctrl+F5 if needed):

    https://trip-expenses-three.vercel.app

## Live acceptance checks

1. Sign in with the original owner account and confirm all four historical trips are still present; do not edit a real historical expense for testing.
2. Create a small TEST trip. Confirm your own traveller name appears.
3. Choose Contributor → Add automatically on joining → Create link. Copy or share through WhatsApp.
4. On a separate browser/incognito session, have a second authorized Google account open the link, sign in, and click Join trip. The account displays as Joined in the owner's Sharing panel and the travel name appears for future expense splits.
5. Refresh owner view. Add a test expense and verify the new traveller is included in split choices.
6. For an existing named traveller, issue a Link existing invitation; verify the count does not increase. Old splits remain identical.
7. Test viewer access-only, duplicate-name error, rejected re-use of a link, pending link revocation and revoking joined access.
8. Remove the TEST trip through normal soft deletion.

## Verification performed locally

- Strict TypeScript: passed.
- 16/16 automated unit/API tests passed, including distinct simulated authenticated users, exact historical expense preservation, role enforcement, duplicate names and invite replay/revocation.
- Demo production build and Firebase-configured live build passed.
- Browser acceptance test added at tests/e2e/sharing.spec.ts. Browser tests were attempted, but Chromium could not launch because its actual executable is missing from this workspace; the UI and real Google OAuth require user acceptance testing.
- No live database, provider accounts or Git remote were changed by creating this patch.
