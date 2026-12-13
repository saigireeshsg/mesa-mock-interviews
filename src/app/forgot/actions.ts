"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

/** Sends a reset link. The reply is the same whether or not the email exists. */
export async function sendReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "interviewer") === "placement" ? "placement" : "interviewer";
  if (!email) redirect(`/forgot?role=${role}`);
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${env.siteUrl()}/auth/callback?next=/reset` });
  redirect(`/forgot?role=${role}&sent=1`);
}
