import "server-only";
import { gemini } from "@/lib/gemini";

const score = { type: "integer", minimum: 1, maximum: 4, nullable: true };
const SCHEMA = {
  type: "object",
  properties: {
    transcript: { type: "string" },
    draft: {
      type: "object",
      properties: {
        communication: score, structure: score, role_knowledge: score, problem_solving: score, self_presentation: score,
        strengths: { type: "string" },
        top_fixes: { type: "array", items: { type: "string" }, maxItems: 3 },
        verdict: { type: "string", enum: ["not_ready", "almost", "ready", ""] },
      },
    },
  },
  required: ["transcript", "draft"],
};

const PROMPT = `You are transcribing an interviewer's spoken feedback on a student's mock interview.

1. transcript: write exactly what the interviewer said, word for word, in the language they used. Keep their wording, fillers removed only if they are pure noise ("um", "uh"). Do not summarise, correct, or add anything. Ignore background noise, keyboard sounds and other voices.
2. draft: fill the feedback form ONLY from what they said. Scores are 1 to 4 (1 needs a lot of work, 2 developing, 3 strong, 4 exceptional). If they did not say enough to score a skill, use null. strengths is one or two sentences in their words. top_fixes are up to 3 short, specific actions for the student, in their words. verdict is not_ready, almost or ready only if they said so or clearly implied it, else empty.`;

/** Audio -> verbatim transcript + draft scorecard. */
export function transcribeFeedback(base64: string, mime: string) {
  return gemini<{ transcript: string; draft: Record<string, unknown> }>([{ type: "text", text: PROMPT }, { type: "audio", data: base64, mime_type: mime }], SCHEMA);
}
