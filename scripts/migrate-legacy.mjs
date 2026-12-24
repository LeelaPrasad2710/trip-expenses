console.error('The earlier migrate:legacy command is retired for production safety. Follow README-LIVE.md and use npm run migrate:live with verified Firebase owner, a passed dry-run report, backups, and an explicit cutover confirmation. No database connection attempted.');
process.exitCode=1;
