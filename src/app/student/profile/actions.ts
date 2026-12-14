"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 6);
const done = (err?: string | null) =>
  redirect(`/student/profile?${err ? `error=${encodeURIComponent(sentence(err))}` : "ok=Saved."}`);

export async function saveProfile(f: FormData) {
  const { supabase, user } = await requireStudent();
  const { data: me } = await supabase.from("students").select("id").eq("user_id", user.id).single();
  if (!me) return done("We could not find your student record");

  let resume_path: string | undefined;
  const file = f.get("resume");
  if (file instanceof File && file.size > 0) {
    if (file.type !== "application/pdf") return done("Resume must be a PDF");
    if (file.size > 5 * 1024 * 1024) return done("Resume must be under 5 MB");
    resume_path = `${me.id}/resume.pdf`;
    const { error } = await supabase.storage.from("resumes").upload(resume_path, file, { upsert: true, contentType: "application/pdf" });
    if (error) return done(error.message);
  }

  const months = Number(f.get("experience"));
  const career = {
    student_id: me.id,
    target_roles: list(f.get("roles")),
    target_sectors: list(f.get("sectors")),
    last_company: String(f.get("last_company") ?? "").trim() || null,
    work_experience_months: Number.isFinite(months) && months >= 0 ? Math.round(months) : null,
    ...(resume_path ? { resume_path } : {}),
  };
  const linkedin = String(f.get("linkedin") ?? "").trim() || null;
  const consent = {
    student_id: me.id,
    recording_ok: f.get("recording_ok") === "on",
    ai_analysis_ok: f.get("ai_analysis_ok") === "on",
    share_feedback_ok: f.get("share_feedback_ok") === "on",
    consented_at: new Date().toISOString(),
  };
  const results = await Promise.all([
    supabase.from("career_profiles").upsert(career),
    supabase.from("students").update({ linkedin_url: linkedin }).eq("id", me.id),
    supabase.from("consents").upsert(consent),
  ]);
  revalidatePath("/student", "layout");
  done(results.find((r) => r.error)?.error?.message);
}

/** Short-lived link so the student can check the file they uploaded. */
export async function openResume() {
  const { supabase, user } = await requireStudent();
  const { data: me } = await supabase.from("students").select("id").eq("user_id", user.id).single();
  const { data } = await supabase.storage.from("resumes").createSignedUrl(`${me?.id}/resume.pdf`, 120);
  redirect(data?.signedUrl ?? "/student/profile?error=No%20resume%20yet");
}
