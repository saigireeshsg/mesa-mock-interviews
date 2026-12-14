import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { gemini, geminiConfigured, type Part } from "@/lib/gemini";

export type PrepKit = {
  angle: string;
  questions: { q: string; why: string; tip: string }[];
  story: { pick: string; frame: string };
  carry: string[];
  warmup: string[];
  ask: string;
  resume?: boolean;
};

const SCHEMA = {
  type: "object",
  properties: {
    angle: { type: "string", description: "One sentence: what this interviewer will test and how to win the room." },
    questions: { type: "array", minItems: 5, maxItems: 6, items: { type: "object", properties: {
      q: { type: "string" }, why: { type: "string", description: "What the interviewer is really checking" }, tip: { type: "string", description: "How to answer, specific to this student" },
    }, required: ["q", "why", "tip"] } },
    story: { type: "object", properties: { pick: { type: "string", description: "Which real experience from the resume to lead with" }, frame: { type: "string", description: "Situation, action, numbers, result in 2-3 lines" } }, required: ["pick", "frame"] },
    carry: { type: "array", maxItems: 3, items: { type: "string" }, description: "Past fixes to visibly show improvement on, phrased as an action" },
    warmup: { type: "array", minItems: 3, maxItems: 4, items: { type: "string" }, description: "15 minute warm-up right before the mock" },
    ask: { type: "string", description: "One sharp question to ask the interviewer at the end" },
  },
  required: ["angle", "questions", "story", "carry", "warmup", "ask"],
};

/** Builds (or rebuilds) the AI prep kit for one booked mock. Caller must have checked the student owns it. */
export async function buildPrepKit(sessionId: string, studentId: string): Promise<PrepKit> {
  if (!geminiConfigured()) throw new Error("AI is not set up yet");
  const svc = createServiceClient();
  const [{ data: s }, { data: cp }, { data: past }] = await Promise.all([
    svc.from("sessions").select("format, duration_min, student_focus, student_questions, interviewers(full_name, designation, organisation, headline, interview_approach, functions, past_companies)").eq("id", sessionId).single(),
    svc.from("career_profiles").select("target_roles, target_sectors, last_company, resume_path").eq("student_id", studentId).maybeSingle(),
    svc.from("feedback").select("top_fixes, strengths, verdict, sessions!inner(student_id, format, scheduled_at)").eq("sessions.student_id", studentId).order("submitted_at", { ascending: false }).limit(4),
  ]);
  if (!s) throw new Error("Mock not found");
  const iv = (Array.isArray(s.interviewers) ? s.interviewers[0] : s.interviewers) as Record<string, unknown> | null;
  const brief = {
    round: s.format, minutes: s.duration_min, interviewer: iv, student_targets: cp,
    student_wants_to_practise: s.student_focus, student_questions: s.student_questions,
    past_feedback: (past ?? []).map((f) => ({ fixes: f.top_fixes, strengths: f.strengths, verdict: f.verdict })),
  };
  const prompt = `You are a sharp interview coach for an Indian business-school student about to do a mock interview.
Write a prep kit for THIS mock. Be concrete: use the interviewer's background and approach, the student's resume and target roles, and the fixes from past feedback.
No generic advice. Questions must be the ones this interviewer would plausibly ask. Tips must reference the student's own experience where possible.
Plain, short sentences. No emojis.
Context JSON:
${JSON.stringify(brief)}`;
  const parts: Part[] = [{ type: "text", text: prompt }];
  if (cp?.resume_path) {
    const { data: file } = await svc.storage.from("resumes").download(cp.resume_path);
    if (file && file.size < 4_000_000) parts.push({ type: "document", data: Buffer.from(await file.arrayBuffer()).toString("base64"), mime_type: "application/pdf" });
  }
  let kit: PrepKit;
  try { kit = await gemini<PrepKit>(parts, SCHEMA); }
  catch { kit = await gemini<PrepKit>([parts[0]], SCHEMA); } // retry without the resume if the PDF part is refused
  kit.resume = parts.length > 1;
  await svc.from("sessions").update({ prep_kit: kit, prep_kit_at: new Date().toISOString() }).eq("id", sessionId);
  return kit;
}

export async function prepKits(ids: string[]) {
  if (!ids.length) return {} as Record<string, PrepKit>;
  const { data } = await createServiceClient().from("sessions").select("id, prep_kit").in("id", ids).not("prep_kit", "is", null);
  return Object.fromEntries((data ?? []).map((r) => [r.id, r.prep_kit as PrepKit])) as Record<string, PrepKit>;
}
