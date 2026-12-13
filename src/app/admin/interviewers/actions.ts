"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAuthAdmin } from "@/lib/supabase/admin";

const all = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (path: string, msg: string, kind: "ok" | "error" = "error") =>
  redirect(`${path}?${kind}=${encodeURIComponent(msg)}`);

export async function saveInterviewer(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id") || null;
  const payload = {
    full_name: str(formData, "full_name"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    linkedin_url: str(formData, "linkedin_url"),
    organisation: str(formData, "organisation"),
    designation: str(formData, "designation"),
    years_experience: str(formData, "years_experience"),
    city: str(formData, "city"),
    kind: str(formData, "kind"),
    is_internal: str(formData, "is_internal") === "true",
    functions: all(formData, "functions"),
    formats: all(formData, "formats"),
    levels: all(formData, "levels"),
    sectors: str(formData, "sectors").split(",").map((s) => s.trim()).filter(Boolean),
    languages: str(formData, "languages").split(",").map((s) => s.trim()).filter(Boolean),
    modes: all(formData, "modes"),
    max_sessions_per_month: str(formData, "max_sessions_per_month"),
    source: str(formData, "source"),
  };
  const { data, error } = await supabase.rpc("admin_save_interviewer", {
    p_id: id,
    p: payload,
    p_program_ids: all(formData, "programs"),
  });
  const here = id ? `/admin/interviewers/${id}` : "/admin/interviewers/new";
  if (error) back(here, error.message);
  revalidatePath("/admin/interviewers");
  back(`/admin/interviewers/${data.id}`, id ? "Saved." : "Interviewer added. Create their login below when ready.", "ok");
}

export async function setStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const { error } = await supabase.rpc("admin_update_interviewer", { p_id: id, p_status: str(formData, "status") });
  if (error) back(`/admin/interviewers/${id}`, error.message);
  revalidatePath("/admin/interviewers");
  back(`/admin/interviewers/${id}`, "Status updated.", "ok");
}

export async function addSlot(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}`;
  const date = str(formData, "date");
  const time = str(formData, "time");
  const minutes = Number(str(formData, "duration") || 45);
  if (!date || !time) back(here, "Pick a date and time.");
  const starts = new Date(`${date}T${time}:00+05:30`); // admin enters IST
  const ends = new Date(starts.getTime() + minutes * 60_000);
  const { error } = await supabase.from("availability_slots").insert({
    interviewer_id: id,
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString(),
    mode: str(formData, "mode") || "online",
  });
  if (error) back(here, error.message.includes("slots_no_overlap") ? "That slot overlaps an existing one." : error.message);
  revalidatePath(here);
  back(here, "Slot added.", "ok");
}

export async function withdrawSlot(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  await supabase.from("availability_slots").update({ status: "withdrawn" }).eq("id", str(formData, "slot_id")).eq("status", "open");
  revalidatePath(`/admin/interviewers/${id}`);
  back(`/admin/interviewers/${id}`, "Slot withdrawn.", "ok");
}

/**
 * Creates the interviewer's login with a password the admin chose (sign-up stays closed), or resets it.
 * The auth trigger links a new user to this roster row by email.
 */
export async function setLoginPassword(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}`;
  const password = String(formData.get("password") ?? "");
  if (password.length < 10) back(here, "Use a password of at least 10 characters.");
  const { data: iv } = await supabase.from("interviewers").select("email, user_id").eq("id", id).single();
  if (!iv) back(here, "Interviewer not found.");
  const auth = createAuthAdmin();
  const { error } = iv!.user_id
    ? await auth.updateUserById(iv!.user_id, { password })
    : await auth.createUser({ email: iv!.email, password, email_confirm: true });
  if (error) back(here, error.message);
  revalidatePath("/admin/interviewers");
  back(here, iv!.user_id ? "Password reset. Share it with them privately." : `Login created for ${iv!.email}. Share the password privately.`, "ok");
}
