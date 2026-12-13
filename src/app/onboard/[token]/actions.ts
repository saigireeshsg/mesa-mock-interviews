"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { uploadInterviewerPhoto } from "@/lib/photos";
import { list } from "@/lib/availability";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const all = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);

export async function submitOnboarding(formData: FormData) {
  const token = str(formData, "token");
  const back = (msg: string) => redirect(`/onboard/${token}?error=${encodeURIComponent(msg)}`);
  const supabase = await createClient();

  // The token decides which roster row this is; resolve it before touching storage.
  const { data: link } = await supabase.rpc("onboarding_profile", { p_token: token });
  if (!link) back("This link has expired. Ask the placement team for a new one.");

  let photo_url: string | null = null;
  try {
    photo_url = await uploadInterviewerPhoto((link as { interviewer_id: string }).interviewer_id, formData.get("photo"));
  } catch (e) {
    back((e as Error).message);
  }

  const { error } = await supabase.rpc("onboarding_submit", {
    p_token: token,
    p: {
      full_name: str(formData, "full_name"),
      phone: str(formData, "phone"),
      linkedin_url: str(formData, "linkedin_url"),
      photo_url,
      city: str(formData, "city"),
      timezone: str(formData, "timezone"),
      organisation: str(formData, "organisation"),
      designation: str(formData, "designation"),
      years_experience: str(formData, "years_experience"),
      headline: str(formData, "headline"),
      bio: str(formData, "bio"),
      past_companies: list(str(formData, "past_companies")),
      functions: all(formData, "functions"),
      formats: all(formData, "formats"),
      levels: all(formData, "levels"),
      sectors: list(str(formData, "sectors")),
      target_companies: list(str(formData, "target_companies")),
      target_roles: list(str(formData, "target_roles")),
      highlights: all(formData, "highlights"),
      interview_approach: str(formData, "interview_approach"),
      languages: list(str(formData, "languages")),
      modes: all(formData, "modes"),
      max_sessions_per_month: str(formData, "max_sessions_per_month"),
      scheduling_link: str(formData, "scheduling_link"),
      weekly_availability: all(formData, "weekly_availability"),
      session_length_min: str(formData, "session_length_min"),
      min_notice_hours: str(formData, "min_notice_hours"),
      away_from: str(formData, "away_from"),
      away_until: str(formData, "away_until"),
      consent: formData.get("consent") === "on",
    },
  });
  if (error) back(error.message.charAt(0).toUpperCase() + error.message.slice(1) + ".");
  redirect(`/onboard/${token}?done=1`);
}

