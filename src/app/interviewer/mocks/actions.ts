"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireInterviewer } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q: Record<string, string>) => redirect(`/interviewer/mocks/${id}?${new URLSearchParams(q)}`);

/** Closes the mock as done (if it is still open) and saves the scorecard. Editable for 72 hours. */
export async function submitFeedback(f: FormData) {
  const { supabase, user } = await requireInterviewer();
  const id = str(f, "session");
  const { data: s } = await supabase.from("sessions").select("status").eq("id", id).single();
  if (s?.status === "scheduled") {
    const { error } = await supabase.rpc("mark_session", { p_session: id, p_status: "completed" });
    if (error) back(id, { error: sentence(error.message) });
  }
  const n = (k: string) => Number(f.get(k));
  const row = {
    session_id: id, submitted_by: user.id,
    communication: n("communication"), structure: n("structure"), role_knowledge: n("role_knowledge"),
    problem_solving: n("problem_solving"), self_presentation: n("self_presentation"),
    strengths: str(f, "strengths"),
    top_fixes: [str(f, "fix1"), str(f, "fix2"), str(f, "fix3")].filter(Boolean),
    verdict: str(f, "verdict"),
    raw_notes: str(f, "raw_notes") || null,
    source: str(f, "source") === "dictation" ? "dictation" : "typed",
  };
  const { error } = await supabase.from("feedback").upsert(row);
  revalidatePath("/interviewer", "layout");
  if (error) back(id, { error: sentence(error.message) });
  back(id, { ok: "Feedback sent. The student can see it now." });
}

export async function markNoShow(f: FormData) {
  const { supabase } = await requireInterviewer();
  const id = str(f, "session");
  const { error } = await supabase.rpc("mark_session", { p_session: id, p_status: "no_show_student" });
  revalidatePath("/interviewer", "layout");
  back(id, error ? { error: sentence(error.message) } : { ok: "Marked as a no-show." });
}

export async function openResume(f: FormData) {
  const { supabase } = await requireInterviewer();
  const { data } = await supabase.storage.from("resumes").createSignedUrl(str(f, "path"), 300);
  redirect(data?.signedUrl ?? `/interviewer/mocks/${str(f, "session")}?error=Could%20not%20open%20the%20resume`);
}

export async function approveNotes(f: FormData) {
  const { supabase } = await requireInterviewer();
  const id = str(f, "session");
  const { error } = await supabase.rpc("approve_notes", { p_session: id });
  revalidatePath("/interviewer", "layout");
  back(id, error ? { error: sentence(error.message) } : { ok: "Sent to the student." });
}
