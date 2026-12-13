"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAuthAdmin } from "@/lib/supabase/admin";
import { uploadInterviewerPhoto } from "@/lib/photos";
import { list } from "@/lib/availability";

const all = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (path: string, msg: string, kind: "ok" | "error" = "error") =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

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
    sectors: list(str(formData, "sectors")),
    languages: list(str(formData, "languages")),
    modes: all(formData, "modes"),
    max_sessions_per_month: str(formData, "max_sessions_per_month"),
    source: str(formData, "source"),
  };
  const { data, error } = await supabase.rpc("admin_save_interviewer", {
    p_id: id,
    p: payload,
    p_program_ids: all(formData, "programs"),
  });
  const here = id ? `/admin/interviewers/${id}?tab=settings` : "/admin/interviewers/new?tab=manual";
  if (error) back(here, error.message);

  let photo_url: string | undefined;
  try {
    photo_url = (await uploadInterviewerPhoto(data.id, formData.get("photo"))) ?? undefined;
  } catch (e) {
    back(here, (e as Error).message);
  }
  const { error: xErr } = await supabase.rpc("admin_update_profile_extras", {
    p_id: data.id,
    p: {
      headline: str(formData, "headline"),
      bio: str(formData, "bio"),
      interview_approach: str(formData, "interview_approach"),
      scheduling_link: str(formData, "scheduling_link"),
      past_companies: list(str(formData, "past_companies")),
      education: list(str(formData, "education")),
      target_companies: list(str(formData, "target_companies")),
      target_roles: list(str(formData, "target_roles")),
      highlights: all(formData, "highlights"),
      timezone: str(formData, "timezone"),
      weekly_availability: all(formData, "weekly_availability"),
      session_length_min: str(formData, "session_length_min"),
      min_notice_hours: str(formData, "min_notice_hours"),
      away_from: str(formData, "away_from"),
      away_until: str(formData, "away_until"),
      ...(photo_url ? { photo_url } : {}),
    },
  });
  if (xErr) back(here, xErr.message);
  revalidatePath("/admin/interviewers");
  back(`/admin/interviewers/${data.id}?tab=settings`, "Saved.", "ok");
}

/** Name + email is enough to start; the interviewer fills the rest through their onboarding link. */
export async function quickAddInterviewer(formData: FormData) {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_save_interviewer", {
    p_id: null,
    p: {
      full_name: str(formData, "full_name"),
      email: str(formData, "email"),
      kind: str(formData, "kind"),
      is_internal: str(formData, "is_internal") === "true",
      functions: [], formats: [], levels: [], sectors: [], languages: [], modes: ["online"],
    },
    p_program_ids: [],
  });
  if (error) back("/admin/interviewers/new", error.message);
  const { data: token, error: tErr } = await supabase.rpc("admin_create_onboarding_link", { p_interviewer: data.id });
  if (tErr) back(`/admin/interviewers/${data.id}?tab=settings`, tErr.message);
  revalidatePath("/admin/interviewers");
  redirect(`/admin/interviewers/${data.id}?tab=settings&link=${token}`);
}

export async function sendOnboardingLink(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const { data: token, error } = await supabase.rpc("admin_create_onboarding_link", { p_interviewer: id });
  if (error) back(`/admin/interviewers/${id}?tab=settings`, error.message);
  redirect(`/admin/interviewers/${id}?tab=settings&link=${token}`);
}

export async function setStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const { error } = await supabase.rpc("admin_update_interviewer", { p_id: id, p_status: str(formData, "status") });
  if (error) back(`/admin/interviewers/${id}?tab=settings`, error.message);
  revalidatePath("/admin/interviewers");
  back(`/admin/interviewers/${id}?tab=settings`, "Status updated.", "ok");
}

export async function addSlot(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}?tab=availability`;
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
  revalidatePath(`/admin/interviewers/${id}`);
  back(here, "Slot added.", "ok");
}

export async function withdrawSlot(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  await supabase.from("availability_slots").update({ status: "withdrawn" }).eq("id", str(formData, "slot_id")).eq("status", "open");
  revalidatePath(`/admin/interviewers/${id}`);
  back(`/admin/interviewers/${id}?tab=availability`, "Slot withdrawn.", "ok");
}

/**
 * Creates the interviewer's login with a password the admin chose (sign-up stays closed), or resets it.
 * The auth trigger links a new user to this roster row by email.
 */
export async function setLoginPassword(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}?tab=settings`;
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
