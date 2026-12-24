Extract import-old-data.mjs into the v2 trip-expenses folder next to package.json.
Stop npm run dev (Ctrl+C).
Run: node import-old-data.mjs
Enter the path to the original trip-expenses ZIP or old backend/.env.
Start npm run dev again.
The script reads the old database and creates local data and backups only. Review import report for skipped records and verify provisional historical payer details.
