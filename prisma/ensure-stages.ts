// Deployment-safe entry point.
// Repairs built-in scenario stages (including the extinguisher question) in
// whatever database DATABASE_URL points to, without changing accounts,
// passwords, rooms, media, attempts or frozen snapshots.
process.env.SEED_MODE = "ensure-stages";

import("./seed").catch((error) => {
  console.error(error);
  process.exit(1);
});
