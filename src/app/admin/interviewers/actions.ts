"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAuthAdmin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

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
  back(`/admin/interviewers/${data.id}`, id ? "Saved." : "Interviewer added. Send them an invite when ready.", "ok");
}

export async function setStatus(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const { error } = await supabase.rpc("admin_update_interviewer", { p_id: id, p_status: str(formData, "status") });
  if (error) back(`/admin/interviewers/${id}`, error.message);
  revalidatePath("/admin/interviewers");
  back(`/admin/interviewers/${id}`, "Status updated.", "ok");
}

/** Paid terms: commercial details, per-format rates, then the paid flag (which requires a rate). */
export async function saveCommercials(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}`;
  const isPaid = str(formData, "is_paid") === "true";
  const pan = str(formData, "pan").toUpperCase();
  const gst = str(formData, "gst_no").toUpperCase();
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) back(here, "PAN must look like ABCDE1234F.");

  const { error: cErr } = await supabase.from("interviewer_commercials").upsert({
    interviewer_id: id,
    pan: pan || null,
    gst_no: gst || null,
    finance_vendor_id: str(formData, "finance_vendor_id") || null,
    contract_signed_on: str(formData, "contract_signed_on") || null,
  });
  if (cErr) back(here, cErr.message);

  const rates = [["*", str(formData, "rate_default")], ...all(formData, "rate_format").map((f, i) => [f, all(formData, "rate_amount")[i] ?? ""])]
    .filter(([, a]) => a !== "")
    .map(([format, amount]) => ({ interviewer_id: id, format, amount: Number(amount) }));
  if (rates.some((r) => !Number.isFinite(r.amount) || r.amount < 0)) back(here, "Rates must be positive numbers.");
  await supabase.from("interviewer_rates").delete().eq("interviewer_id", id);
  if (rates.length) {
    const { error } = await supabase.from("interviewer_rates").insert(rates);
    if (error) back(here, error.message);
  }

  const { error } = await supabase.rpc("admin_update_interviewer", { p_id: id, p_is_paid: isPaid });
  if (error) back(here, error.message);
  revalidatePath("/admin/interviewers");
  back(here, "Paid terms saved.", "ok");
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

/** Sends the Supabase invite email; the interviewer's first sign-in links the account to this roster row. */
export async function inviteInterviewer(formData: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(formData, "id");
  const here = `/admin/interviewers/${id}`;
  const { data: iv } = await supabase.from("interviewers").select("email, user_id").eq("id", id).single();
  if (!iv) back(here, "Interviewer not found.");
  if (iv!.user_id) back(here, "This interviewer already has an account.");
  const { error } = await createAuthAdmin().inviteUserByEmail(iv!.email, {
    redirectTo: `${env.siteUrl()}/auth/callback`,
  });
  if (error) back(here, error.message);
  back(here, `Invite sent to ${iv!.email}.`, "ok");
}
