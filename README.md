# GCCLAB Fire Simulator

Independent bilingual (Arabic / English) interactive fire-safety training simulator.

## Stack

- Next.js 16 App Router + React 19 + TypeScript
- Tailwind CSS 4
- Prisma 6 + SQLite/libSQL local database
- Vitest unit tests
- Arabic RTL / English LTR

## Run locally

```powershell
npm install
npm run db:push
npm run db:seed
npm run dev
```

Open `http://localhost:3100`.

## How a test works (no trainee accounts)

1. An administrator opens **Simulation Tests** (`/admin/tests`), picks one published fire scenario and enters the trainee name, national ID / Iqama, company and course.
2. The system creates a test link such as `http://localhost:3100/t/<64-hex-token>`. The token is random and contains no personal data.
3. The trainee opens the link without signing in, confirms the pre-filled details and runs that one scenario. They cannot switch to another scenario.
4. The result is graded on the server and stored with the trainee data, score, critical errors and timestamps. The printable report stays at the same link.
5. Administrators see every attempt in **Trainee Results** and can export a CSV that includes the national ID, test-link reference and source.

Links can be revoked or given an expiry date. A critical safety error fails the attempt automatically even when the percentage is high.

### External integration

Any exam system can mint a link with the integration key shown on the Simulation Tests page:

```powershell
POST /api/integration/tests
x-api-key: <key>
{
  "scenario": "KITCHEN_OIL_FIRE",
  "traineeName": "…",
  "nationalId": "…",
  "companyName": "…",
  "courseName": "…"
}
```

The response returns the ready-to-share `url` and `token`. The trainee data travels in the request body, never in the URL.

## Demo accounts

Password for all staff accounts: `GCCLab@2026`

- `admin@gcclab.com` — System Administrator (ياسر الزهراني)
- `trainer@gcclab.com` — Trainer
- `reviewer@gcclab.com` — Technical Reviewer

Trainees do not have accounts and never sign in; they enter only through their test link.

## Quality checks

```powershell
npm test
npm run typecheck
npm run build
```

## Local database

The development database is `prisma/db/firesim.db`. It is local SQLite/libSQL data and is separate from every other project.

## Future Turso / Vercel deployment

1. Create a Turso database and generate a database token.
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in Vercel.
3. Set a production `SESSION_SECRET` (at least 32 random characters).
4. Keep `DATABASE_URL=file:./db/firesim.db` for local development.
5. Adapt `src/lib/db.ts` / the Prisma LibSQL adapter only when production migration is explicitly started.
6. Run database migration/seed against the selected production database.
7. Upload licensed photos or videos through the scenario editor; `coverImageUrl` and `sceneVideoUrl` are designed for that content.

## Media mode

The first implementation uses original procedural SVG scene art for seven fire environments, with animated smoke, flame, ember and escalation layers. The database and editor retain media slots for future licensed photographs or videos.
