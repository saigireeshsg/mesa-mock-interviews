import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { gemini, geminiConfigured } from "@/lib/gemini";

export type Coach = {
  headline: string;
  mistakes: { theme: string; skill: string; times: number; quote: string; drill: string }[];
  strengths: string[];
  next_focus: string;
};

const SKILLS = ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation"];
const SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string", description: "One honest sentence on where the student stands." },
    mistakes: { type: "array", maxItems: 4, items: { type: "object", properties: {
      theme: { type: "string", description: "The repeated mistake in 3-6 words, e.g. 'Jumps to features before the goal'" },
      skill: { type: "string", enum: SKILLS },
      times: { type: "integer", description: "How many separate mocks flagged it" },
      quote: { type: "string", description: "Short evidence quoted from the feedback" },
      drill: { type: "string", description: "A 10-minute exercise to fix it, concrete" },
    }, required: ["theme", "skill", "times", "quote", "drill"] } },
    strengths: { type: "array", maxItems: 3, items: { type: "string" } },
    next_focus: { type: "string", description: "The single thing to fix before the next mock" },
  },
  required: ["headline", "mistakes", "strengths", "next_focus"],
};

/** Groups every interviewer's fixes into repeated mistakes, ranked, with a drill each. Cached per feedback count. */
export async function buildCoach(studentId: string) {
  if (!geminiConfigured()) return null;
  const svc = createServiceClient();
  const { data: fb } = await svc.from("feedback")
    .select("communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict, submitted_at, sessions!inner(student_id, format)")
    .eq("sessions.student_id", studentId).order("submitted_at");
  if (!fb?.length) return null;
  const rows = fb.map((f) => ({ ...f, sessions: undefined, round: (Array.isArray(f.sessions) ? f.sessions[0] : f.sessions as { format?: string } | null)?.format }));
  const data = await gemini<Coach>([{ type: "text", text: `You coach a business-school student for internship interviews. Below is every scorecard from their mock interviews, oldest first (scores 1-4).
Find the mistakes that repeat across mocks, rank them by how often and how recently they appear, and give a concrete 10-minute drill for each. Ignore one-off issues unless they are severe. Plain, short sentences, second person, no emojis.
${JSON.stringify(rows)}` }], SCHEMA);
  await svc.from("student_coach").upsert({ student_id: studentId, data, feedback_count: fb.length, built_at: new Date().toISOString() });
  return data;
}
