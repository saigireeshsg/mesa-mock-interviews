import { list } from "@/lib/availability";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const all = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);

/** The profile fields the shared ProfileForm posts, shaped for app.apply_profile. */
export function profilePayload(f: FormData, photo_url: string | null) {
  return {
    full_name: str(f, "full_name"),
    phone: str(f, "phone"),
    linkedin_url: str(f, "linkedin_url"),
    photo_url,
    city: str(f, "city"),
    timezone: str(f, "timezone"),
    organisation: str(f, "organisation"),
    designation: str(f, "designation"),
    years_experience: str(f, "years_experience"),
    headline: str(f, "headline"),
    bio: str(f, "bio"),
    past_companies: list(str(f, "past_companies")),
    education: list(str(f, "education")),
    functions: all(f, "functions"),
    formats: all(f, "formats"),
    levels: all(f, "levels"),
    sectors: list(str(f, "sectors")),
    target_companies: list(str(f, "target_companies")),
    target_roles: list(str(f, "target_roles")),
    highlights: all(f, "highlights"),
    interview_approach: str(f, "interview_approach"),
    languages: list(str(f, "languages")),
    modes: all(f, "modes"),
    max_sessions_per_month: str(f, "max_sessions_per_month"),
    scheduling_link: str(f, "scheduling_link"),
    weekly_availability: all(f, "weekly_availability"),
    session_length_min: str(f, "session_length_min"),
    min_notice_hours: str(f, "min_notice_hours"),
    away_from: str(f, "away_from"),
    away_until: str(f, "away_until"),
  };
}

export const sentence = (m: string) => m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".");
