# TripLedger — five UI and performance fixes

Overlay patch for the gallery, bill inbox and group invitation release (Git commit ca7aa94). Extract into the root of the existing trip-expenses clone, replacing the matching files while leaving every other file in place.

## What changed

1. Trip cards: responsive two-column Spent/Budget layout, non-clipping financial values, utilization, dates, member row and View trip button. Large amounts may wrap inside their column rather than overflow.
2. Overview and My trips: ongoing first, upcoming (nearest start date first), completed (latest end date first). Archived and deleted trips remain governed by their existing visibility rules.
3. Expense history: dedicated mobile heading and actions, full-width search, labelled category/member/payment/status/sort/group/date inputs, two-column mobile filter layout, scrollable expense table, and Clear resets the sorting/grouping as well.
4. Profile images: fixed circular frames, portrait-safe crop, initials fallback and initials badge within the frame. Name-only exports are unchanged.
5. Contact/avatar speed: one in-memory account-scoped contacts cache, concurrent requests coalesced, first active trip prefetch on capable online connections plus hover/open prefetch, shared contacts for header/members/settlements, 25-second refresh while visible, 192px compressed new profile uploads. Existing images do not need re-upload, but older large uploads can be re-uploaded optionally for smaller size. A cold start on the free Render plan or an external image server can still cause a first-load delay.

No changes to existing trip/expense/payment data, database schema, backend routes, dependency versions, Google Drive or Firebase credentials, or hosting environment variables. No migration required. Offline/demo tests use temporary sample data.

## Apply locally (PowerShell)

Before extracting, confirm any existing work is committed or backed up:
```powershell
git status --short
git fetch origin
git switch v2-live
git pull --ff-only origin v2-live
git merge --ff-only origin/main
```

Extract the contents of the patch ZIP into the repository root (the folder containing package.json), replacing matching files. Do not delete the existing repository or its .git folder.

```powershell
npm run typecheck
npm test
npm run build
npm run dev
```

Open the local URL printed in the terminal. Check the Overview/My trips screen with narrow cards and large rupee totals, upcoming/ongoing order, the Expenses filters at mobile widths, portrait images, and switching between Expenses / Members / Settlements. Stop the dev server with Ctrl+C.

Optional automated browser regression test:
```powershell
npx playwright install chromium
npm run test:e2e -- tests/e2e/ui-fixes.spec.ts
```

## Verification in the patch workspace

- TypeScript: passed.
- Node unit/API tests: 27 passed, 0 failed.
- Production Vite build: passed.
- New Playwright regression spec: collected successfully. Browser launch blocked by missing Chromium executable in this environment; actual responsive rendering must be verified locally before deployment.

## Release

After local visual confirmation, commit and push the patch to your existing branches using the normal Git workflow. Vercel must deploy the updated frontend. There is no new backend API or database migration, so a separate Render redeploy is not required for the Vercel frontend fixes. Do not upload secrets or backups to Git.
