// Daily database backup. Vercel Cron calls this with the CRON_SECRET bearer
// token; the snapshot is encrypted and committed to the db-backup branch.

import { NextResponse } from "next/server";
import { buildBackupSnapshot } from "@/lib/backup/snapshot";
import { encryptBackup } from "@/lib/backup/encrypt";
import { uploadBackup } from "@/lib/backup/github";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const snapshot = await buildBackupSnapshot();
    const encrypted = encryptBackup(JSON.stringify(snapshot));
    const fileName = `${new Date().toISOString().slice(0, 10)}.json`;
    const uploaded = await uploadBackup(fileName, encrypted);

    return NextResponse.json({
      success: true,
      file: uploaded.path,
      url: uploaded.url,
      commit: uploaded.commit,
      tables: Object.keys(snapshot.rowCounts).length,
      rows: Object.values(snapshot.rowCounts).reduce((total, count) => total + count, 0),
      encrypted: true,
    });
  } catch (error) {
    console.error("[backup]", error);
    return NextResponse.json({ success: false, error: "Backup failed" }, { status: 500 });
  }
}
