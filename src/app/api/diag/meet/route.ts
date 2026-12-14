import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { meetCheck } from "@/lib/google";
import { upgradeToOpenMeet } from "@/lib/recall";

export const dynamic = "force-dynamic";

/** Support-only check of a booked Meet. Gated by a short-lived key whose hash sits in app_diag_keys. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const key = u.searchParams.get("key") ?? "";
  const id = u.searchParams.get("session") ?? "";
  const svc = createServiceClient();
  const hash = createHash("sha256").update(key).digest("hex");
  const { data: ok } = await svc.from("app_diag_keys").select("hash").eq("hash", hash).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!key || !ok) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { data: s } = await svc.from("sessions").select("calendar_owner, calendar_event_id, meeting_url").eq("id", id).maybeSingle();
  if (!s?.calendar_owner) return NextResponse.json({ error: "no calendar owner" }, { status: 404 });
  try {
    if (u.searchParams.get("coach") === "1") {
      const { data: row } = await svc.from("sessions").select("student_id").eq("id", id).single();
      const c = await (await import("@/lib/coach")).buildCoach(row!.student_id);
      return NextResponse.json({ coach: c ? { headline: c.headline, mistakes: c.mistakes.length } : null });
    }
    if (u.searchParams.get("kit") === "1") {
      const { data: row } = await svc.from("sessions").select("student_id").eq("id", id).single();
      const t = Date.now();
      const kit = await (await import("@/lib/prepkit")).buildPrepKit(id, row!.student_id);
      return NextResponse.json({ ms: Date.now() - t, questions: kit.questions.length, angle: kit.angle });
    }
    if (u.searchParams.get("repair") === "1") return NextResponse.json({ repaired: await upgradeToOpenMeet(id) });
    return NextResponse.json({ meeting_url: s.meeting_url, ...(await meetCheck(s.calendar_owner, s.calendar_event_id)) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
