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

## Staff accounts

The seed creates an administrator (ياسر الزهراني), a trainer, and a technical reviewer. For local setup, customize the administrator login in the private `.env` file:

```env
ADMIN_EMAIL="your-email@example.com"
ADMIN_ACCOUNT_PASSWORD="use-a-unique-password-of-at-least-16-characters"
```

`ADMIN_EMAIL` defaults to `admin@gcclab.com`. If `ADMIN_ACCOUNT_PASSWORD` is omitted, the seed preserves an existing administrator password; on a fresh local database it uses the local seed password. The administrator role includes access to trainer functions. Never commit `.env` or share its password values.

Trainees do not have accounts and never sign in; they enter only through their test link.

Before running the seed in production, set `DEMO_ACCOUNT_PASSWORD` to a unique value of at least 16 characters for trainer/reviewer accounts. Set a unique `AUTH_SECRET` of at least 32 characters before exposing the app to a network.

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

The simulator currently uses seven scenario-specific observe, escalation and
controlled clips under `public/media/incident-scenes/`. They are six-second
camera moves over AI-generated still images, not recorded footage, animated
fire physics or a true VR scene. Read [public/media/SOURCES.md](public/media/SOURCES.md)
for sources and licences. The scene editor accepts JPEG, PNG, WebP, MP4, WebM
and audio uploads. SVG upload is disabled because active SVG content can execute
in the browser; existing authored diagrams remain supported where already stored.
