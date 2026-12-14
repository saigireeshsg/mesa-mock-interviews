import { FORMATS } from "@/lib/taxonomy";

export type Target = { id: string; company: string; role: string; rounds: string[]; interview_on: string | null; stage: string; created_at: string };
export type Iv = {
  id: string; booking_slug: string; full_name: string; designation: string | null; organisation: string | null; photo_url: string | null;
  headline: string | null; kind: string; functions: string[]; formats: string[]; past_companies: string[]; target_companies: string[];
  sectors: string[]; years_experience: number | null; fit: number; met: number; next_slot: string | null; open_count: number; interview_approach: string | null;
};

export const STAGES = [["applied", "Applied"], ["shortlisted", "Shortlisted"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["closed", "Closed"]] as const;

/** Role words to the function an interviewer lists. Loose on purpose: "APM", "Product Analyst" both mean Product. */
const ROLE_FN: [RegExp, string][] = [
  [/product|apm|\bpm\b/i, "Product"], [/founder|chief of staff|\bfo\b|ceo office/i, "Founder's Office"], [/growth/i, "Growth"],
  [/sales|bd|business development|account/i, "Sales"], [/market|brand/i, "Marketing"], [/strateg/i, "Strategy"],
  [/ops|operation|supply/i, "Ops"], [/financ|ib\b|banking|analyst/i, "Finance"], [/\bvc\b|venture|invest/i, "VC"], [/consult/i, "Consulting"],
];
export const roleFunction = (role: string) => ROLE_FN.find(([r]) => r.test(role))?.[1] ?? null;

/** Rounds a role usually has, so a student who skips the round picker still gets sensible targeted mocks. */
export function likelyRounds(role: string): string[] {
  const fn = roleFunction(role);
  if (fn === "Product") return ["product_sense", "guesstimate", "behavioural"];
  if (fn === "Founder's Office" || fn === "Strategy" || fn === "Consulting") return ["case", "guesstimate", "behavioural"];
  if (fn === "Sales") return ["sales_roleplay", "behavioural"];
  if (fn === "VC") return ["case", "resume_deep_dive"];
  return ["behavioural", "resume_deep_dive"];
}

const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const fmt = (k: string) => FORMATS.find(([v]) => v === k)?.[1] ?? k;

/** Scores an interviewer for one internship and says why in plain words. */
export function matchFor(t: Target, iv: Iv) {
  const why: string[] = [];
  let score = 0;
  if (iv.organisation && eq(iv.organisation, t.company)) { score += 6; why.push(`Works at ${iv.organisation}`); }
  else if (iv.past_companies.some((c) => eq(c, t.company))) { score += 5; why.push(`Ex-${t.company}`); }
  else if (iv.target_companies.some((c) => eq(c, t.company))) { score += 4; why.push(`Hires for roles like ${t.company}'s`); }
  const fn = roleFunction(t.role);
  if (fn && iv.functions.includes(fn)) { score += 2; why.push(`Interviews for ${fn}`); }
  const rounds = t.rounds.length ? t.rounds : likelyRounds(t.role);
  const hit = rounds.filter((r) => iv.formats.includes(r));
  if (hit.length) { score += hit.length; why.push(`Runs ${hit.slice(0, 2).map(fmt).join(" and ")} rounds`); }
  return { score, why, rounds: hit };
}

export function bestFor(t: Target, ivs: Iv[], n = 3) {
  return ivs.map((iv) => ({ iv, ...matchFor(t, iv) })).filter((m) => m.score >= 3).sort((a, b) => b.score - a.score || (a.iv.next_slot ?? "z").localeCompare(b.iv.next_slot ?? "z")).slice(0, n);
}

export const daysTo = (d: string | null) => (d ? Math.ceil((Date.parse(`${d}T23:59:59+05:30`) - Date.now()) / 86400e3) : null);
