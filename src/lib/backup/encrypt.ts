// The backup repository is public, so the snapshot is encrypted before it
// leaves Vercel. The key lives only in the Vercel environment; GitHub stores
// a JSON envelope containing ciphertext, never plain rows.

import { createCipheriv, randomBytes } from "node:crypto";

export function encryptBackup(payload: string): string {
  const encoded = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("BACKUP_ENCRYPTION_KEY is not configured");

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("BACKUP_ENCRYPTION_KEY must be base64 of 32 bytes");

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);

  return JSON.stringify(
    {
      format: "gcc-lab-encrypted-backup-v1",
      algorithm: "aes-256-gcm",
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    },
    null,
    2,
  );
}
