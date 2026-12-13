"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const next = String(formData.get("next") ?? "/admin/interviewers");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/login?error=email");

  const supabase = await createClient();
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/admin/interviewers";
  await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false, // closed system: only invited people can sign in
      emailRedirectTo: `${env.siteUrl()}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });
  // Same answer whether or not the email exists, so the form cannot be used to probe who is registered.
  redirect("/login?sent=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
