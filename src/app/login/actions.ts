"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const next = String(formData.get("next") ?? "/admin");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/login?error=email");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/admin";
  const redirectTo = `${env.siteUrl()}/auth/callback?next=${encodeURIComponent(safeNext)}`;

  // Pre-approved staff who have never signed in have no auth user yet (sign-up is closed),
  // so send them an invite instead. Everyone else gets a normal magic link.
  const service = createServiceClient();
  const { data: staff } = await service.from("staff_invites").select("email").eq("email", email).maybeSingle();
  if (staff) {
    const { error } = await service.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (!error) redirect("/login?sent=1");
  }

  const supabase = await createClient();
  await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
  // Same answer whether or not the email exists, so the form cannot be used to probe who is registered.
  redirect("/login?sent=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
