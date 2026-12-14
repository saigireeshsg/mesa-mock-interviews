/**
 * The game layer: levels, streaks and badges computed from data we already have. No new tables.
 * It rewards the behaviours that move the north star: showing up, fixing what was flagged, and fast feedback.
 */
type Fb = { communication: number; structure: number; role_knowledge: number; problem_solving: number; self_presentation: number; top_fixes: string[]; verdict: string; submitted_at?: string };
type SSess = { scheduled_at: string; status: string; rated: boolean; feedback: Fb | null };
export type Badge = { key: string; label: string; hint: string; got: boolean };

const avg = (f: Fb) => (f.communication + f.structure + f.role_knowledge + f.problem_solving + f.self_presentation) / 5;
const key = (t: string) => t.toLowerCase().replace(/[^a-z ]/g, "").split(" ").filter(Boolean).slice(0, 3).join(" ");
const week = (iso: string) => Math.floor((Date.parse(iso) + 3 * 86400e3) / (7 * 86400e3)); // Monday-based week number

/** Consecutive weeks (ending this week or last) that had at least one item. */
function weekStreak(isos: string[]) {
  const ws = new Set(isos.map(week));
  let w = week(new Date().toISOString());
  if (!ws.has(w)) w -= 1;
  let n = 0;
  while (ws.has(w)) { n++; w--; }
  return n;
}

export const LEVELS = ["Getting started", "Warming up", "Almost there", "Interview-ready"] as const;

export function studentGame(sessions: SSess[]) {
  const done = sessions.filter((s) => s.feedback).sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  const last = done.at(-1)?.feedback ?? null;
  const recent = done.slice(-2).map((s) => avg(s.feedback!));
  const readiness = recent.length ? Math.round((recent.reduce((a, b) => a + b, 0) / recent.length / 4) * 100) : 0;
  const level = !last ? 0 : last.verdict === "ready" ? 3 : last.verdict === "almost" ? 2 : 1;
  let closed = 0;
  for (let i = 1; i < done.length; i++) {
    const now = new Set(done[i].feedback!.top_fixes.map(key));
    closed += done[i - 1].feedback!.top_fixes.filter((t) => !now.has(key(t))).length;
  }
  const improved = done.length > 1 && avg(done.at(-1)!.feedback!) > avg(done[0].feedback!);
  const streak = weekStreak(sessions.filter((s) => s.status === "completed").map((s) => s.scheduled_at));
  const badges: Badge[] = [
    { key: "first", label: "First mock", hint: "Finish your first mock", got: done.length >= 1 },
    { key: "rated", label: "Closed the loop", hint: "Rate a mock", got: sessions.some((s) => s.rated) },
    { key: "fix", label: "Fix closer", hint: "A flagged fix stops showing up", got: closed > 0 },
    { key: "up", label: "Levelling up", hint: "Average score goes up", got: improved },
    { key: "three", label: "Three-peat", hint: "Three mocks with feedback", got: done.length >= 3 },
    { key: "ready", label: "Interview-ready", hint: "Get a Ready verdict", got: level === 3 },
  ];
  return { readiness, level, levelName: LEVELS[level], nextLevel: LEVELS[Math.min(3, level + 1)], closed, streak, badges, done: done.length };
}

type IRow = { scheduled_at: string; duration_min: number; status: string; has_feedback: boolean; student: { full_name: string } };
type IFb = { session_id: string; submitted_at: string; source: string | null };

export function interviewerGame(rows: (IRow & { id: string })[], fbs: IFb[]) {
  const by = new Map(fbs.map((f) => [f.session_id, f]));
  const given = rows.filter((r) => by.has(r.id)).map((r) => ({ r, f: by.get(r.id)! }))
    .sort((a, b) => Date.parse(a.f.submitted_at) - Date.parse(b.f.submitted_at));
  const hrs = (x: (typeof given)[number]) => (Date.parse(x.f.submitted_at) - Date.parse(x.r.scheduled_at) - x.r.duration_min * 60e3) / 3600e3;
  const onTime = given.filter((x) => hrs(x) <= 24);
  let streak = 0;
  for (let i = given.length - 1; i >= 0 && hrs(given[i]) <= 24; i--) streak++;
  const helped = new Set(given.map((x) => x.r.student.full_name)).size;
  const due = rows.filter((r) => !r.has_feedback && Date.parse(r.scheduled_at) < Date.now() && ["scheduled", "completed"].includes(r.status)).length;
  const badges: Badge[] = [
    { key: "first", label: "First feedback", hint: "Send your first scorecard", got: given.length >= 1 },
    { key: "fast", label: "Same-day hero", hint: "Feedback within 6 hours", got: given.some((x) => hrs(x) <= 6) },
    { key: "voice", label: "Voice pro", hint: "Dictate a scorecard", got: given.some((x) => x.f.source === "dictation") },
    { key: "five", label: "Five on time", hint: "Five scorecards within 24h", got: onTime.length >= 5 },
    { key: "ten", label: "Ten mocks", hint: "Ten mocks with feedback", got: given.length >= 10 },
    { key: "zero", label: "Inbox zero", hint: "No feedback owed", got: due === 0 && given.length > 0 },
  ];
  return { given: given.length, onTimePct: given.length ? Math.round((100 * onTime.length) / given.length) : 0, streak, helped, due, badges };
}
