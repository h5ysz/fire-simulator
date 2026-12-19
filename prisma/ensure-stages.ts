// Deployment-safe entry point.
// Repairs built-in scenario stages (including the extinguisher question)
// and syncs built-in scenario/room display texts (title/description/
// name only, all seven rooms) in whatever database DATABASE_URL points
// to, without changing accounts, passwords, media, attempts, results
// or frozen snapshots. Production run needs Yaser's explicit approval:
//   npm run db:prod:ensure-stages
process.env.SEED_MODE = "ensure-stages";

import("./seed").catch((error) => {
  console.error(error);
  process.exit(1);
});
