"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createAuthAdmin } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export async function decide(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const id = String(formData.get("id"));
  const approve = formData.get("decision") === "approve";
  const role = formData.get("role") === "leadership" ? "leadership" : "admin";

  const { data: req } = await supabase.from("access_requests").select("email, full_name, status").eq("id", id).single();
  if (!req || req.status !== "pending") redirect("/admin/access?error=Request%20already%20handled");

  if (approve) {
    const { error } = await supabase.from("staff_invites").upsert({ email: req!.email, role, full_name: req!.full_name, invited_by: user.id });
    if (error) redirect(`/admin/access?error=${encodeURIComponent(error.message)}`);
    const { error: invErr } = await createAuthAdmin().inviteUserByEmail(req!.email, { redirectTo: `${env.siteUrl()}/auth/callback?next=/admin` });
    // An existing account (e.g. a former interviewer) cannot be re-invited; they can sign in normally.
    if (invErr && !/already/i.test(invErr.message)) redirect(`/admin/access?error=${encodeURIComponent(invErr.message)}`);
  }
  await supabase.from("access_requests")
    .update({ status: approve ? "approved" : "rejected", granted_role: approve ? role : null, decided_by: user.id, decided_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/admin", "layout");
  redirect(`/admin/access?ok=${encodeURIComponent(approve ? `Approved. Invite sent to ${req!.email}.` : "Request rejected.")}`);
}

export async function inviteStaff(formData: FormData) {
  const { supabase, user } = await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const full_name = String(formData.get("full_name") ?? "").trim() || null;
  const role = formData.get("role") === "leadership" ? "leadership" : "admin";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/admin/access?error=Enter%20a%20valid%20email");
  const { error } = await supabase.from("staff_invites").upsert({ email, role, full_name, invited_by: user.id });
  if (error) redirect(`/admin/access?error=${encodeURIComponent(error.message)}`);
  const { error: invErr } = await createAuthAdmin().inviteUserByEmail(email, { redirectTo: `${env.siteUrl()}/auth/callback?next=/admin` });
  if (invErr && !/already/i.test(invErr.message)) redirect(`/admin/access?error=${encodeURIComponent(invErr.message)}`);
  revalidatePath("/admin/access");
  redirect(`/admin/access?ok=${encodeURIComponent(`Invite sent to ${email}.`)}`);
}
