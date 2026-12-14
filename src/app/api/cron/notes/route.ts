import { after, NextResponse } from "next/server";
import { syncAllDue } from "@/lib/recall";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Called every 10 minutes by Supabase pg_cron, so the scorecard is filled in and the interviewer is emailed
 * soon after every mock ends, without anyone opening a page first. Safe to call by anyone: it only processes
 * ended mocks whose notes are still missing, at most 3 per run, and each recording is processed once.
 */
export async function GET() {
  after(() => syncAllDue().catch(() => {}));
  return NextResponse.json({ ok: true });
}
