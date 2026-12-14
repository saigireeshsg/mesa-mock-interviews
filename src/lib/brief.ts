import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { gemini, geminiConfigured } from "@/lib/gemini";
import type { Coach } from "@/lib/coach";

/** What the interviewer needs in the 60 seconds before the call. Facts are computed live; pointers come from AI and are cached. */
export type Facts = {
  target: { company: string; role: string; interview_on: string | null; stage: string } | null;
  recent: number; // mocks held in the last 30 days
  lastAt: string | null;
  trend: "up" | "down" | "flat" | null; // average of the last mock vs the one before
  weakest: { skill: string; avg: number } | null;
  faults: { theme: string; status: string; quote: string }[]; // open repeated mistakes, only with the student's consent
  shared: boolean;
};
export type Pointers = { opener: string; pointers: { probe: string; why: string; ask: string }[]; watch: string };

const SKILL: Record<string, string> = { communication: "communication", structure: "structure", role_knowledge: "role knowledge", problem_solving: "problem solving", self_presentation: "presence" };
const KEYS = Object.keys(SKILL) as (keyof typeof SKILL)[];

export async function briefFacts(studentId: string, before: string): Promise<Facts> {
  const svc = createServiceClient();
  const [{ data: con }, { data: targets }, { data: held }, { data: fb }, { data: coach }] = await Promise.all([
    svc.from("consents").select("share_feedback_ok").eq("student_id", studentId).maybeSingle(),
    svc.from("student_targets").select("company, role, interview_on, stage").eq("student_id", studentId).not("stage", "in", "(closed,offer)").order("interview_on", { ascending: true, nullsFirst: false }).limit(3),
    svc.from("sessions").select("scheduled_at").eq("student_id", studentId).eq("status", "completed").lt("scheduled_at", before).order("scheduled_at", { ascending: false }).limit(20),
    svc.from("feedback").select("communication, structure, role_knowledge, problem_solving, self_presentation, sessions!inner(student_id, scheduled_at)").eq("sessions.student_id", studentId).order("submitted_at", { ascending: false }).limit(3),
    svc.from("student_coach").select("data").eq("student_id", studentId).maybeSingle(),
  ]);
  const shared = Boolean(con?.share_feedback_ok);
  const today = new Date().toISOString().slice(0, 10);
  const t = (targets ?? []).find((x) => !x.interview_on || x.interview_on >= today) ?? null;
  const avg = (f: Record<string, unknown>) => KEYS.reduce((a, k) => a + Number(f[k] ?? 0), 0) / KEYS.length;
  const rows = (fb ?? []) as unknown as Record<string, number>[];
  let weakest: Facts["weakest"] = null;
  if (shared && rows.length) {
    const per = KEYS.map((k) => ({ skill: SKILL[k], avg: rows.reduce((a, r) => a + Number(r[k] ?? 0), 0) / rows.length }));
    weakest = per.sort((a, b) => a.avg - b.avg)[0];
    weakest = { ...weakest, avg: Math.round(weakest.avg * 10) / 10 };
  }
  const trend = shared && rows.length > 1 ? (avg(rows[0]) - avg(rows[1]) > 0.15 ? "up" : avg(rows[1]) - avg(rows[0]) > 0.15 ? "down" : "flat") : null;
  const month = Date.now() - 30 * 86400e3;
  const m = (coach?.data as Coach | undefined)?.mistakes ?? [];
  return {
    target: t, shared, trend, weakest,
    recent: (held ?? []).filter((h) => Date.parse(h.scheduled_at) > month).length,
    lastAt: held?.[0]?.scheduled_at ?? null,
    faults: shared ? m.filter((x) => x.status !== "fixed").slice(0, 3).map((x) => ({ theme: x.theme, status: x.status ?? "still", quote: x.quote })) : [],
  };
}

const SCHEMA = {
  type: "object",
  properties: {
    opener: { type: "string", description: "The first question to ask, tailored to this student and round. Under 25 words." },
    pointers: { type: "array", minItems: 3, maxItems: 3, items: { type: "object", properties: {
      probe: { type: "string", description: "What to test, 3-8 words" },
      why: { type: "string", description: "Why, from this student's record or goal. Under 18 words" },
      ask: { type: "string", description: "A concrete question that tests it. Under 25 words" },
    }, required: ["probe", "why", "ask"] } },
    watch: { type: "string", description: "One thing to listen for that tells you if they have really fixed their main mistake. Under 20 words." },
  },
  required: ["opener", "pointers", "watch"],
};

/** Builds and caches the interviewer's pointers for one mock. Callers must have checked access. */
export async function buildPointers(sessionId: string): Promise<Pointers | null> {
  if (!geminiConfigured()) return null;
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions").select("student_id, scheduled_at, format, duration_min, student_focus, student_questions").eq("id", sessionId).single();
  if (!s) return null;
  const [facts, { data: cp }] = await Promise.all([
    briefFacts(s.student_id, s.scheduled_at),
    svc.from("career_profiles").select("target_roles, target_sectors, work_experience_months, last_company").eq("student_id", s.student_id).maybeSingle(),
  ]);
  const ctx = { round: s.format, minutes: s.duration_min, student_wants: s.student_focus, student_questions: s.student_questions, profile: cp, upcoming_real_interview: facts.target,
    weakest_skill: facts.weakest, open_mistakes: facts.faults, mocks_last_30_days: facts.recent };
  const out = await gemini<Pointers>([{ type: "text", text: `You brief a busy industry interviewer 1 minute before a ${s.duration_min}-minute mock interview with a business-school student.
Give them a tailored opener, 3 pointers that test this student's real gaps and goal (use the open mistakes and the upcoming real interview first, then what the student asked for), and one thing to listen for.
Be specific to the role and company. Plain, short sentences. No emojis. No generic advice.
${JSON.stringify(ctx)}` }], SCHEMA);
  await svc.from("sessions").update({ iv_brief: out, iv_brief_at: new Date().toISOString() }).eq("id", sessionId);
  return out;
}

/** One line on who is coming and what for. Used on the mock page and the interviewer's Today list. */
export function whoLine(f: Facts, roles: string[] | undefined) {
  const goal = f.target ? `${f.target.role} at ${f.target.company}` : roles?.length ? roles.slice(0, 2).join(" or ") : "no target set yet";
  const when = f.target?.interview_on ? `, real interview ${daysTo(f.target.interview_on)}` : f.target ? ` (${f.target.stage})` : "";
  return `Going for ${goal}${when}.`;
}

export function practiceLine(f: Facts, first: string) {
  if (!f.lastAt) return `First mock on Mesa. Set ${first} at ease, then find the baseline.`;
  const ago = Math.round((Date.now() - Date.parse(f.lastAt)) / 86400e3);
  const pace = `${f.recent} mock${f.recent === 1 ? "" : "s"} in 30 days, last one ${ago <= 0 ? "today" : ago === 1 ? "yesterday" : `${ago} days ago`}`;
  if (!f.shared) return `${pace}. Earlier scores are private.`;
  const tr = f.trend === "up" ? "scores rising" : f.trend === "down" ? "scores slipped last time" : f.trend === "flat" ? "scores flat" : "";
  return `${pace}${tr ? `, ${tr}` : ""}${f.weakest ? `. Weakest: ${f.weakest.skill} (${f.weakest.avg}/4)` : ""}.`;
}

function daysTo(day: string) {
  const d = Math.round((Date.parse(day) - Date.parse(new Date().toISOString().slice(0, 10))) / 86400e3);
  return d <= 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
}
