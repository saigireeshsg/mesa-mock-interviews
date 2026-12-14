"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";
import { FORMATS } from "@/lib/taxonomy";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (q: string) => { revalidatePath("/student", "layout"); redirect(`/student/targets?${q}`); };

export async function addTarget(f: FormData) {
  const { supabase, user } = await requireStudent();
  const { data: me } = await supabase.from("students").select("id").eq("user_id", user.id).single();
  const rounds = f.getAll("rounds").map(String).filter((r) => FORMATS.some(([v]) => v === r));
  const { error } = await supabase.from("student_targets").insert({
    student_id: me!.id, company: s(f, "company"), role: s(f, "role"), rounds, interview_on: s(f, "interview_on") || null, stage: s(f, "stage") || "applied",
  });
  done(error ? `error=${encodeURIComponent(sentence(error.message))}` : `ok=${encodeURIComponent(`Added. See who can mock you for ${s(f, "company")}.`)}`);
}

export async function updateTarget(f: FormData) {
  const { supabase } = await requireStudent();
  const { error } = await supabase.from("student_targets").update({ stage: s(f, "stage"), interview_on: s(f, "interview_on") || null }).eq("id", s(f, "id"));
  done(error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Updated.");
}

export async function removeTarget(f: FormData) {
  const { supabase } = await requireStudent();
  await supabase.from("student_targets").delete().eq("id", s(f, "id"));
  done("ok=Removed.");
}
