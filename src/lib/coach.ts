import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { gemini, geminiConfigured } from "@/lib/gemini";

export type Track = "flagged" | "better" | "clean" | "not_tested";
export type Coach = {
  v?: number;
  headline: string;
  mistakes: { theme: string; skill: string; times: number; quote: string; drill: string; status?: "fixed" | "improving" | "still" | "new"; track?: Track[]; proof?: string }[];
  strengths: string[];
  next_focus: string;
};

const SKILLS = ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation"];
const SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string", description: "One honest sentence on where the student stands." },
    mistakes: { type: "array", maxItems: 6, items: { type: "object", properties: {
      theme: { type: "string", description: "The repeated mistake in 3-6 words, e.g. 'Jumps to features before the goal'" },
      skill: { type: "string", enum: SKILLS },
      times: { type: "integer", description: "How many separate mocks flagged it" },
      quote: { type: "string", description: "Short evidence quoted from the feedback" },
      drill: { type: "string", description: "A 10-minute exercise to fix it, concrete" },
      status: { type: "string", enum: ["fixed", "improving", "still", "new"], description: "fixed: the last two mocks that tested it were clean or better; improving: the latest mock was better; still: the latest mock flagged it again; new: only the latest mock flagged it" },
      track: { type: "array", items: { type: "string", enum: ["flagged", "better", "clean", "not_tested"] }, description: "One entry per mock, same order as the input: flagged = raised as a problem, better = interviewer or notes saw it improve, clean = the area was tested and not raised, not_tested = the mock did not test it" },
      proof: { type: "string", description: "One short line on the latest evidence, naming the mock date" },
    }, required: ["theme", "skill", "times", "quote", "drill", "status", "track", "proof"] } },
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
  // What the note-taker's analysis said improved or still showed, per mock.
  const { data: notes } = await svc.from("mock_notes").select("session_id, analysis, sessions!inner(student_id, scheduled_at)").eq("sessions.student_id", studentId).eq("status", "ready");
  const byDay = new Map((notes ?? []).map((n) => [String((n.sessions as unknown as { scheduled_at: string }).scheduled_at).slice(0, 10), n.analysis as { improved?: string[]; still_to_fix?: string[] } | null]));
  const rows = fb.map((f, i) => {
    const day = String(f.submitted_at).slice(0, 10);
    const a = byDay.get(day);
    return { mock: i + 1, date: day, ...f, sessions: undefined, round: (Array.isArray(f.sessions) ? f.sessions[0] : f.sessions as { format?: string } | null)?.format,
      notes_improved: a?.improved ?? [], notes_still: a?.still_to_fix ?? [] };
  });
  const data = await gemini<Coach>([{ type: "text", text: `You coach a business-school student for internship interviews. Below is every scorecard from their ${rows.length} mock interviews, oldest first (scores 1-4), with what the call notes said improved or still showed.
Find the mistakes that repeat across mocks, or that were serious once. For each, track it across every mock in order (exactly ${rows.length} entries in track), say whether it is fixed, improving, still showing or new, and give a concrete 10-minute drill. Put open ones first, fixed ones last. Plain, short sentences, second person, no emojis.
${JSON.stringify(rows)}` }], SCHEMA);
  data.v = 2;
  await svc.from("student_coach").upsert({ student_id: studentId, data, feedback_count: fb.length, built_at: new Date().toISOString() });
  return data;
}
