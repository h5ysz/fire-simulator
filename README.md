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

## Demo accounts

Password for all accounts: `GCCLab@2026`

- `admin@gcclab.com` — System Administrator
- `trainer@gcclab.com` — Trainer
- `reviewer@gcclab.com` — Technical Reviewer
- `trainee@gcclab.com` — Trainee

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
