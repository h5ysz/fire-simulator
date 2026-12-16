// Restore helper: decrypts a backup file downloaded from the db-backup branch.
// Usage:
//   node scripts/decrypt-backup.mjs backups/2026-12-16.json restored.json
// The key is read from BACKUP_ENCRYPTION_KEY (never passed on the command line).

import { readFileSync, writeFileSync } from "node:fs";
import { createDecipheriv } from "node:crypto";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage: node scripts/decrypt-backup.mjs <encrypted.json> <restored.json>");
  process.exit(1);
}

const encoded = process.env.BACKUP_ENCRYPTION_KEY?.trim();
if (!encoded) {
  console.error("Set BACKUP_ENCRYPTION_KEY in your environment first.");
  process.exit(1);
}

const key = Buffer.from(encoded, "base64");
if (key.length !== 32) {
  console.error("BACKUP_ENCRYPTION_KEY must be base64 of 32 bytes.");
  process.exit(1);
}

try {
  const envelope = JSON.parse(readFileSync(input, "utf8"));
  if (envelope.format !== "gcc-lab-encrypted-backup-v1" || envelope.algorithm !== "aes-256-gcm") {
    throw new Error("Unsupported backup format");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(envelope.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]);

  writeFileSync(output, plain);
  const snapshot = JSON.parse(plain.toString("utf8"));
  console.log(`Restored ${output} — ${Object.keys(snapshot.tables ?? {}).length} tables`);
} catch (error) {
  console.error("Decryption failed:", error.message);
  process.exit(1);
}
