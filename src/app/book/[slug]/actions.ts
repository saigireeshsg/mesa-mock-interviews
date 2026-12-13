"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { createMeetEvent, googleConfigured } from "@/lib/google";
import { sentence } from "@/lib/profile-payload";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Placement team books a student into an open time. Students book themselves once their sign-in is live. */
export async function bookSlot(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const slug = str(f, "slug");
  const back = (q: Record<string, string>) => redirect(`/book/${slug}?${new URLSearchParams(q)}`);
  const { data: session, error } = await supabase.rpc("book_session", {
    p_slot: str(f, "slot"), p_student: str(f, "student"), p_format: str(f, "format"),
  });
  if (error || !session) back({ error: sentence(error?.message ?? "Could not book") });

  const s = session as { id: string; interviewer_id: string; student_id: string; scheduled_at: string; duration_min: number; format: string };
  let meet = false;
  if (googleConfigured()) {
    // Event goes on the interviewer's calendar when connected, otherwise on the admin's, so a Meet link always exists if anyone is connected.
    const svc = createServiceClient();
    const [{ data: iv }, { data: st }] = await Promise.all([
      svc.from("interviewers").select("full_name, email, user_id, is_demo").eq("id", s.interviewer_id).single(),
      svc.from("students").select("full_name, email, is_demo").eq("id", s.student_id).single(),
    ]);
    const owners = [iv?.user_id, user.id].filter(Boolean) as string[];
    const { data: conns } = await svc.from("calendar_connections").select("user_id").in("user_id", owners);
    const owner = owners.find((o) => conns?.some((c) => c.user_id === o));
    if (owner && iv && st) {
      try {
        const end = new Date(Date.parse(s.scheduled_at) + s.duration_min * 60e3).toISOString();
        const ev = await createMeetEvent(owner, {
          summary: `Mesa mock interview: ${st.full_name} with ${iv.full_name}`,
          description: `Format: ${s.format.replace(/_/g, " ")}\nBooked through Mesa Mock Interviews.`,
          start: s.scheduled_at, end, // Demo people never get calendar invites: their addresses are made up.
          attendees: [iv.is_demo ? null : iv.email, st.is_demo ? null : st.email].filter(Boolean) as string[],
        });
        await svc.from("sessions").update({ meeting_url: ev.meetUrl, calendar_event_id: ev.eventId }).eq("id", s.id);
        meet = Boolean(ev.meetUrl);
      } catch { /* booking stands; Meet can be added later */ }
    }
  }
  back({ booked: meet ? "meet" : "1" });
}
