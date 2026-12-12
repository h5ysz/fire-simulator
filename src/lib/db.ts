import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

// One Prisma client for the whole server process. The same code path works
// locally (a libSQL file) and on Vercel (Turso), so nothing changes at deploy
// time except DATABASE_URL / TURSO_AUTH_TOKEN.
//
// Prisma CLI resolves `file:./…` against the schema folder (prisma/), while a
// running Node process resolves it against the working directory. Anchoring
// every relative file URL to prisma/ keeps both views on the same database.
function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? "file:./db/firesim.db";
  if (!raw.startsWith("file:")) return raw;
  const filePath = raw.slice("file:".length);
  if (path.isAbsolute(filePath)) return raw;
  const absolute = path.resolve(process.cwd(), "prisma", filePath.replace(/^\.\//, ""));
  return `file:${absolute}`;
}

const url = resolveDatabaseUrl();
const authToken = process.env.TURSO_AUTH_TOKEN;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaLibSQL({ url, authToken });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
