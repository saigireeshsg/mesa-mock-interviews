"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";
import { cancelBot } from "@/lib/recall";

export async function rateMock(f: FormData) {
  const { supabase } = await requireStudent();
  const back = String(f.get("back") ?? "/student/mocks");
  const n = (k: string) => Math.min(5, Math.max(1, Number(f.get(k)) || 0));
  const { error } = await supabase.from("student_ratings").insert({
    session_id: String(f.get("session")), interviewer_rating: n("rating"), usefulness: n("useful"),
    comment: String(f.get("comment") ?? "").trim() || null,
  });
  revalidatePath("/student", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Thanks, that helps the placement team."}`);
}

export async function cancelMock(f: FormData) {
  const { supabase } = await requireStudent();
  const reason = String(f.get("reason") ?? "").trim();
  const { error } = await supabase.rpc("cancel_session", { p_session: String(f.get("session")), p_reason: reason || "Student cancelled" });
  if (!error) await cancelBot(String(f.get("session"))).catch(() => {});
  revalidatePath("/student", "layout");
  redirect(`/student/mocks?${error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Cancelled. The slot is open for someone else now."}`);
}

/** What the student wants from a booked mock. The interviewer sees it on their prep page. */
export async function savePrep(f: FormData) {
  const { supabase } = await requireStudent();
  const { error } = await supabase.rpc("set_session_prep", {
    p_session: String(f.get("session")), p_focus: String(f.get("focus") ?? "").trim(), p_questions: String(f.get("questions") ?? "").trim(),
  });
  revalidatePath("/student", "layout");
  redirect(`/student/mocks?${error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Sent. Your interviewer sees it on their prep page."}`);
}

/** Builds the AI prep kit for one of the student's upcoming mocks. */
export async function buildKit(f: FormData) {
  const { supabase, user } = await requireStudent();
  const id = String(f.get("session") ?? "");
  const back = String(f.get("back") ?? "/student");
  const [{ data: home }, { data: me }] = await Promise.all([
    supabase.rpc("student_home"),
    supabase.from("students").select("id").eq("user_id", user.id).single(),
  ]);
  const mine = (home as { sessions: { id: string; status: string }[] } | null)?.sessions.some((s) => s.id === id && s.status === "scheduled");
  let q = "ok=Your prep kit is ready.";
  if (!mine || !me) q = "error=That mock is not yours or is no longer booked.";
  else {
    try { await (await import("@/lib/prepkit")).buildPrepKit(id, me.id); }
    catch (e) { q = `error=${encodeURIComponent(`Could not build the prep kit: ${(e as Error).message}`)}`; }
  }
  revalidatePath("/student", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${q}#kit`);
}
