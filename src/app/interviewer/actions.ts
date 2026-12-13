"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireInterviewer } from "@/lib/auth";
import { disconnect } from "@/lib/google";
import { uploadInterviewerPhoto } from "@/lib/photos";
import { profilePayload, sentence } from "@/lib/profile-payload";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const AV = "/interviewer/availability";
const go = (path: string, q: Record<string, string>) => redirect(`${path}?${new URLSearchParams(q)}`);

export async function saveAvailability(f: FormData) {
  const { supabase } = await requireInterviewer();
  let hours: unknown = {};
  try { hours = JSON.parse(str(f, "weekly_hours") || "{}"); } catch { go(AV, { error: "Could not read your hours. Try again." }); }
  const { data, error } = await supabase.rpc("interviewer_save_availability", {
    p: {
      weekly_hours: hours,
      session_length_min: str(f, "session_length_min"),
      min_notice_hours: str(f, "min_notice_hours"),
      max_sessions_per_month: str(f, "max_sessions_per_month"),
      away_from: str(f, "away_from"),
      away_until: str(f, "away_until"),
    },
  });
  if (error) go(AV, { error: sentence(error.message) });
  revalidatePath(AV);
  go(AV, { ok: `Saved. ${data} open time${data === 1 ? "" : "s"} in the next 4 weeks.` });
}

export async function setOverride(f: FormData) {
  const { supabase } = await requireInterviewer();
  const blocked = str(f, "kind") !== "hours";
  const ranges = blocked ? [] : [[str(f, "from"), str(f, "to")]];
  const { error } = await supabase.rpc("interviewer_set_override", { p_date: str(f, "on_date"), p_blocked: blocked, p_ranges: ranges });
  if (error) go(AV, { error: sentence(error.message) });
  revalidatePath(AV);
  go(AV, { ok: blocked ? "Day blocked." : "Hours for that day saved." });
}

export async function clearOverride(f: FormData) {
  const { supabase } = await requireInterviewer();
  const { error } = await supabase.rpc("interviewer_clear_override", { p_date: str(f, "on_date") });
  if (error) go(AV, { error: sentence(error.message) });
  revalidatePath(AV);
  go(AV, { ok: "Back to your weekly hours for that day." });
}

export async function toggleSlot(f: FormData) {
  const { supabase } = await requireInterviewer();
  const restore = str(f, "restore") === "1";
  const { error } = await supabase.rpc(restore ? "interviewer_restore_slot" : "interviewer_withdraw_slot", { p_slot: str(f, "slot") });
  if (error) go(AV, { error: sentence(error.message) });
  revalidatePath(AV);
  go(AV, { ok: restore ? "Time reopened." : "Time removed. Students can no longer book it." });
}

export async function updateProfile(f: FormData) {
  const { supabase, user } = await requireInterviewer();
  const back = (q: Record<string, string>) => go("/interviewer/profile", q);
  const { data: me } = await supabase.from("interviewers").select("id").eq("user_id", user.id).single();
  let photo_url: string | null = null;
  try { photo_url = await uploadInterviewerPhoto(me!.id, f.get("photo")); } catch (e) { back({ error: (e as Error).message }); }
  // Availability lives on its own page, so those keys are left out and stay as they are.
  const { weekly_availability: _w, away_from: _a, away_until: _u, session_length_min: _s, min_notice_hours: _n, ...p } = profilePayload(f, photo_url);
  const { error } = await supabase.rpc("interviewer_update_profile", { p });
  if (error) back({ error: sentence(error.message) });
  revalidatePath("/interviewer", "layout");
  back({ ok: "Profile saved." });
}

export async function changePassword(f: FormData) {
  const { supabase } = await requireInterviewer();
  const pw = str(f, "password");
  if (pw.length < 8) go("/interviewer/profile", { error: "Use at least 8 characters." });
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) go("/interviewer/profile", { error: sentence(error.message) });
  go("/interviewer/profile", { ok: "Password changed." });
}

export async function disconnectCalendar() {
  const { user } = await requireInterviewer();
  await disconnect(user.id);
  go("/interviewer", { ok: "calendar_disconnected" });
}

/** Calendar taps: no redirect, the client refreshes in place. */
export async function setSlotOpen(slot: string, open: boolean): Promise<string | null> {
  const { supabase } = await requireInterviewer();
  const { error } = await supabase.rpc(open ? "interviewer_restore_slot" : "interviewer_withdraw_slot", { p_slot: slot });
  revalidatePath(AV);
  return error ? sentence(error.message) : null;
}

export async function setDayBlocked(day: string, blocked: boolean): Promise<string | null> {
  const { supabase } = await requireInterviewer();
  const { error } = blocked
    ? await supabase.rpc("interviewer_set_override", { p_date: day, p_blocked: true, p_ranges: [] })
    : await supabase.rpc("interviewer_clear_override", { p_date: day });
  revalidatePath(AV);
  return error ? sentence(error.message) : null;
}
