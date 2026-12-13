"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Email + password sign-in. Accounts are created from the backend (admins) or by admins (interviewers); sign-up is closed. */
export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "placement");
  const next = String(formData.get("next") ?? "/admin");
  const back = (error: string) => redirect(`/?role=${encodeURIComponent(role)}&error=${error}`);
  if (!email || !password) back("missing");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) back("invalid");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user!.id).maybeSingle();
  if (role === "placement" && profile?.role !== "admin") {
    await supabase.auth.signOut();
    back("not_admin");
  }
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/admin");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
