"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";

/** Sends a reset link. The reply is the same whether or not the email exists. */
export async function sendReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const r = String(formData.get("role") ?? "interviewer");
  const role = r === "placement" || r === "student" ? r : "interviewer";
  if (!email) redirect(`/forgot?role=${role}`);
  // First time: people on the roster have no login yet. Create one (no password) so the email link can set it.
  const svc = createServiceClient();
  const table = role === "student" ? "students" : role === "interviewer" ? "interviewers" : null;
  if (table) {
    const { data: row } = await svc.from(table).select("user_id").eq("email", email).maybeSingle();
    if (row && !row.user_id) await svc.auth.admin.createUser({ email, email_confirm: true });
  }
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${env.siteUrl()}/auth/callback?next=/reset` });
  redirect(`/forgot?role=${role}&sent=1`);
}
