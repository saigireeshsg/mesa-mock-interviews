"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { uploadInterviewerPhoto } from "@/lib/photos";
import { profilePayload, sentence } from "@/lib/profile-payload";

type Link = { interviewer_id: string; email: string; has_login: boolean };

export async function submitOnboarding(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const back = (msg: string) => redirect(`/onboard/${token}?error=${encodeURIComponent(msg)}`);
  const supabase = await createClient();

  // The token decides which roster row this is; resolve it before touching storage.
  const { data } = await supabase.rpc("onboarding_profile", { p_token: token });
  const link = data as Link | null;
  if (!link) back("This link has expired. Ask the placement team for a new one.");
  if (password && password.length < 8) back("Use at least 8 characters for your password.");

  let photo_url: string | null = null;
  try {
    photo_url = await uploadInterviewerPhoto(link!.interviewer_id, formData.get("photo"));
  } catch (e) {
    back((e as Error).message);
  }

  const { error } = await supabase.rpc("onboarding_submit", {
    p_token: token,
    p: { ...profilePayload(formData, photo_url), consent: formData.get("consent") === "on" },
  });
  if (error) back(sentence(error.message));

  // First submit can also create the login. The signup trigger links it to this roster row by email.
  if (password && !link!.has_login) {
    const { error: e } = await createServiceClient().auth.admin.createUser({ email: link!.email, password, email_confirm: true });
    if (e) back("Your profile is saved, but we could not create your login. Ask the placement team to set one up.");
    await supabase.auth.signInWithPassword({ email: link!.email, password });
    redirect("/interviewer?welcome=1");
  }
  redirect(`/onboard/${token}?done=1`);
}
