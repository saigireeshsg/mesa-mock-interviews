"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { uploadInterviewerPhoto } from "@/lib/photos";
import { profilePayload, sentence } from "@/lib/profile-payload";
import { passwordProblem } from "@/lib/password";

type Link = { interviewer_id: string; email: string; has_login: boolean } & Record<string, unknown>;

async function resolve(token: string, back: (m: string) => never) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("onboarding_profile", { p_token: token });
  if (!data) back("This link has expired. Ask the placement team for a new one.");
  return { supabase, link: data as Link };
}

/** Creates the login for this roster email and signs the person in. */
async function createLogin(supabase: Awaited<ReturnType<typeof createClient>>, email: string, password: string, back: (m: string) => never) {
  const { error } = await createServiceClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) back("Your profile is saved, but we could not create your login. Ask the placement team to set one up.");
  await supabase.auth.signInWithPassword({ email, password });
  redirect("/interviewer?welcome=1");
}

/** Full form submit (onboarding link). */
export async function submitOnboarding(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const back = (msg: string): never => redirect(`/onboard/${token}?edit=1&error=${encodeURIComponent(msg)}`);
  const { supabase, link } = await resolve(token, back);
  if (password) { const p = passwordProblem(password, String(formData.get("confirm") ?? "")); if (p) back(p); }

  let photo_url: string | null = null;
  try {
    photo_url = await uploadInterviewerPhoto(link.interviewer_id, formData.get("photo"));
  } catch (e) {
    back((e as Error).message);
  }

  const { error } = await supabase.rpc("onboarding_submit", {
    p_token: token,
    p: { ...profilePayload(formData, photo_url), consent: formData.get("consent") === "on" },
  });
  if (error) back(sentence(error.message));
  if (password && !link.has_login) await createLogin(supabase, link.email, password, back);
  redirect(`/onboard/${token}?done=1`);
}

/** Quick path when the placement team already filled the profile: confirm it, agree, pick how to sign in. */
export async function activate(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const how = String(formData.get("how") ?? "password");
  const back = (msg: string): never => redirect(`/onboard/${token}?error=${encodeURIComponent(msg)}`);
  const { supabase, link } = await resolve(token, back);
  if (formData.get("consent") !== "on") back("Tick the box to agree before you continue.");
  const password = String(formData.get("password") ?? "");
  if (how === "password" && !link.has_login) { const p = passwordProblem(password, String(formData.get("confirm") ?? "")); if (p) back(p); }

  // Re-submit the profile exactly as the placement team saved it, plus consent.
  const { interviewer_id, email, has_login, submitted_at, expires_at, ...fields } = link;
  void interviewer_id; void email; void has_login; void submitted_at; void expires_at;
  const { error } = await supabase.rpc("onboarding_submit", { p_token: token, p: { ...fields, consent: true } });
  if (error) redirect(`/onboard/${token}?edit=1&error=${encodeURIComponent(sentence(error.message))}`);

  if (how === "google") redirect("/api/google/login");
  if (link.has_login) redirect("/?role=interviewer");
  await createLogin(supabase, link.email, password, back);
}
