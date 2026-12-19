// Fixed entry QR per trainer: /simulate?trainer=<code> attributes every
// trainee who registers through it to that trainer. The code is a public
// identifier (printed on a QR), not a secret — it grants no data access,
// it only stamps attribution, and the server validates it against an
// active trainer/admin account before stamping anything.
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ENTRY_CODE_LENGTH = 10;

export function generateEntryCode(): string {
  const bytes = randomBytes(ENTRY_CODE_LENGTH);
  return [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

export function isEntryCodeFormat(code: string | null | undefined): code is string {
  return typeof code === "string" && new RegExp(`^[${CODE_ALPHABET}]{${ENTRY_CODE_LENGTH}}$`).test(code);
}

/** The trainer's stable entry code, generated once and kept forever. */
export async function ensureTrainerEntryCode(user: { id: string; role: string }): Promise<string | null> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") return null;
  const existing = await db.user.findUnique({ where: { id: user.id }, select: { entryCode: true } });
  if (existing?.entryCode) return existing.entryCode;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const updated = await db.user.update({
        where: { id: user.id },
        data: { entryCode: generateEntryCode() },
        select: { entryCode: true },
      });
      return updated.entryCode;
    } catch {
      // Unique collision or a concurrent generate: re-read and retry.
      const reread = await db.user.findUnique({ where: { id: user.id }, select: { entryCode: true } });
      if (reread?.entryCode) return reread.entryCode;
    }
  }
  return null;
}

/**
 * Server-side validation of a scanned entry code. Only an active trainer
 * or admin account resolves; anything else attributes to nobody (the
 * administration pool), never to a spoofed trainer.
 */
export async function resolveTrainerEntryCode(
  code: string | null | undefined,
): Promise<{ id: string; fullName: string; role: string } | null> {
  if (!isEntryCodeFormat(code)) return null;
  const user = await db.user.findUnique({
    where: { entryCode: code },
    select: { id: true, fullName: true, role: true, isActive: true },
  });
  if (!user || !user.isActive || (user.role !== "TRAINER" && user.role !== "ADMIN")) return null;
  return { id: user.id, fullName: user.fullName, role: user.role };
}

/**
 * Rotate the entry code: the old QR/link immediately stops attributing new
 * registrations; existing sessions/results keep their trainerId stamp.
 */
export async function regenerateTrainerEntryCode(user: { id: string; role: string }): Promise<string | null> {
  if (user.role !== "TRAINER" && user.role !== "ADMIN") return null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const updated = await db.user.update({
        where: { id: user.id },
        data: { entryCode: generateEntryCode() },
        select: { entryCode: true },
      });
      return updated.entryCode;
    } catch {
      // Unique collision: retry with a fresh code.
    }
  }
  return null;
}
