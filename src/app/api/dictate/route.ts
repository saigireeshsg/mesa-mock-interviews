import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { gemini, geminiConfigured } from "@/lib/gemini";

export const maxDuration = 120;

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

/** Interviewer dictation -> verbatim transcript + a draft of the form. Nothing is saved here. */
export async function POST(req: Request) {
  const s = await getSessionUser();
  if (!s.user || s.role !== "interviewer") return NextResponse.json({ error: "Sign in as an interviewer" }, { status: 401 });
  if (!geminiConfigured()) return NextResponse.json({ error: "Dictation turns on once the Gemini key is added. You can type for now." }, { status: 503 });
  const form = await req.formData();
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return NextResponse.json({ error: "No audio received" }, { status: 400 });
  if (audio.size > 4 * 1024 * 1024) return NextResponse.json({ error: "That recording is too long. Keep it under 10 minutes." }, { status: 413 });
  // The session must be one of theirs; the RPC raises otherwise.
  const { error } = await s.supabase.rpc("interviewer_session", { p_session: String(form.get("session")) });
  if (error) return NextResponse.json({ error: "Not your mock" }, { status: 403 });
  try {
    const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
    const out = await gemini<{ transcript: string; draft: Record<string, unknown> }>(
      [{ type: "text", text: PROMPT }, { type: "audio", data, mime_type: (audio.type || "audio/webm").split(";")[0] }], SCHEMA);
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: `Could not transcribe: ${(e as Error).message}` }, { status: 502 });
  }
}
