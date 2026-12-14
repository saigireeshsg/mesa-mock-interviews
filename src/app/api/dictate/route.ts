import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { geminiConfigured } from "@/lib/gemini";
import { transcribeFeedback } from "@/lib/dictate";

export const maxDuration = 120;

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
    const out = await transcribeFeedback(data, (audio.type || "audio/webm").split(";")[0]);
    return NextResponse.json(out);
  } catch (e) {
    console.error("dictate failed", audio.type, audio.size, (e as Error).message);
    return NextResponse.json({ error: `Could not transcribe: ${(e as Error).message}` }, { status: 502 });
  }
}
