import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { gemini, uploadFile, type Part } from "@/lib/gemini";
import { googleConfigured, notifyEvent } from "@/lib/google";
import { env } from "@/lib/env";

const list = { type: "array", items: { type: "string" } };
const score = { type: "integer", minimum: 1, maximum: 4 };
const SCHEMA = {
  type: "object",
  properties: {
    transcript: { type: "string" },
    summary: { type: "object", properties: { covered: list, key_moments: { type: "array", items: { type: "object", properties: { at: { type: "string" }, note: { type: "string" }, kind: { type: "string", enum: ["strong", "fix", "debrief"] } }, required: ["at", "note", "kind"] } },
      debrief: { type: "object", properties: { given: { type: "boolean" }, at: { type: "string" }, said: list }, required: ["given", "at", "said"] } }, required: ["covered", "key_moments", "debrief"] },
    analysis: { type: "object", properties: { overall: { type: "string" }, improved: list, still_to_fix: list, fix_next: list, should_have_asked: list, strong_moments: list,
      makeovers: { type: "array", maxItems: 3, items: { type: "object", properties: {
        at: { type: "string" }, question: { type: "string" }, said: { type: "string" }, missing: list, better: { type: "string" }, pattern: { type: "string" }, fix: { type: "integer" } },
        required: ["at", "question", "said", "missing", "better", "pattern", "fix"] } } },
      required: ["overall", "improved", "still_to_fix", "fix_next", "should_have_asked", "strong_moments", "makeovers"] },
    draft: { type: "object", properties: { communication: score, structure: score, role_knowledge: score, problem_solving: score, self_presentation: score,
      strengths: { type: "string" }, top_fixes: list, verdict: { type: "string", enum: ["not_ready", "almost", "ready"] },
      evidence: { type: "array", items: { type: "object", properties: {
        field: { type: "string", enum: ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation", "verdict"] },
        at: { type: "string" }, quote: { type: "string" }, why: { type: "string" }, sure: { type: "boolean" } },
        required: ["field", "at", "quote", "why", "sure"] } } },
      required: ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation", "strengths", "top_fixes", "verdict", "evidence"] },
  },
  required: ["transcript", "summary", "analysis", "draft"],
};

type Ctx = { format: string; focus: string | null; roles: string[]; earlierFixes: string[]; student: string; interviewer: string };

const prompt = (c: Ctx) => `This is the audio of a mock job interview at Mesa School of Business.
Interviewer: ${c.interviewer}. Student: ${c.student}, aiming for ${c.roles.join(", ") || "a business role"}. Round: ${c.format.replace(/_/g, " ")}.
${c.focus ? `The student asked to be pushed on: ${c.focus}.` : ""}
${c.earlierFixes.length ? `Fixes from the student's earlier mocks: ${c.earlierFixes.join("; ")}.` : "No earlier feedback is available."}

Return JSON:
- transcript: the full conversation word for word, one line per turn, each starting with [MM:SS] and "Interviewer:" or "Student:". Do not clean up or summarise. Skip pure noise.
- summary.covered: the questions and topics covered, in order, short.
- summary.key_moments: up to 8 moments that mattered, with the MM:SS time; kind is strong (worked), fix (needs work) or debrief (start of spoken feedback).
- summary.debrief: interviewers are asked to give spoken feedback in the last 10 minutes. given is true if the interviewer did; at is when it started (MM:SS, empty if not given); said lists each point they made, close to their words (verdict, what worked, what to fix).
- analysis (written to the student, plain and kind but direct, second person):
  overall: two sentences on how it went.
  improved: which earlier fixes they visibly improved on, with evidence. Empty if none or no earlier feedback.
  still_to_fix: earlier fixes that still showed up.
  fix_next: the 3 most useful, specific things to fix before the next mock.
  should_have_asked: 2 to 4 sharp questions the student could have asked the interviewer, given the role and conversation.
  strong_moments: what worked, with times.
  makeovers: the 3 weakest answers rewritten. at and question from the call; said is the student's own words (verbatim, under 40 words); missing is 2-3 short tags like "No number", "Answer buried", "Said we"; better is the same answer done well, using only the student's real facts from this call, under 70 words, spoken style; pattern is the reusable shape in under 15 words; fix is the 0-based index of the fix_next item it shows.
- draft: the full scorecard, filled in so the interviewer only has to check it. If the interviewer gave a spoken debrief, it is their own judgement: take the verdict, strengths and fixes from it first, set scores to agree with it, and quote the debrief as evidence with sure true. Scores 1 to 4 (1 needs a lot of work, 2 developing, 3 strong, 4 exceptional) for communication (clear, concise), structure (frames before answering), role_knowledge (knows the role, product, metrics), problem_solving (sensible answers and trade-offs), self_presentation (confident, owns their story). strengths in one or two sentences, written to the student. top_fixes: exactly 3 specific actions, each under 15 words, like "Lead with the answer, then the reasons". verdict not_ready, almost or ready for this round today.
  evidence: one item for each of the five scores and one for the verdict. at is the MM:SS of the moment, quote is the student's own words from the transcript (under 25 words, verbatim), why is under 15 words on how it supports the score. sure is false when the call gave little to go on for that field, so the interviewer knows to look closely.
Base everything only on what was said. If the audio is mostly silent or not an interview, say so in overall and leave lists empty.`;

/** Transcribes and analyses an uploaded recording, saves the notes and emails both people via the calendar invite. */
export async function processRecording(sessionId: string) {
  const svc = createServiceClient();
  const { data: n } = await svc.from("mock_notes").select("audio_path").eq("session_id", sessionId).single();
  const { data: s } = await svc.from("sessions")
    .select("id, format, student_focus, scheduled_at, student_id, calendar_event_id, calendar_owner, students(full_name), interviewers(full_name)")
    .eq("id", sessionId).single();
  if (!n?.audio_path || !s) throw new Error("No recording found");
  await svc.from("mock_notes").update({ status: "processing", error: null }).eq("session_id", sessionId);
  try {
    const [{ data: cp }, { data: con }, { data: hist }] = await Promise.all([
      svc.from("career_profiles").select("target_roles").eq("student_id", s.student_id).maybeSingle(),
      svc.from("consents").select("ai_analysis_ok, share_feedback_ok").eq("student_id", s.student_id).maybeSingle(),
      svc.from("sessions").select("feedback(top_fixes)").eq("student_id", s.student_id).lt("scheduled_at", s.scheduled_at).neq("id", s.id),
    ]);
    const earlierFixes = (hist ?? []).flatMap((h) => ((h.feedback as unknown as { top_fixes: string[] } | null)?.top_fixes ?? [])).slice(-6);
    const { data: blob, error } = await svc.storage.from("recordings").download(n.audio_path);
    if (error || !blob) throw new Error("Could not read the recording");
    const bytes = Buffer.from(await blob.arrayBuffer());
    const mime = (blob.type || "audio/webm").split(";")[0];
    const audio: Part = bytes.length > 12 * 1024 * 1024
      ? { type: "audio", uri: await uploadFile(bytes, mime, `mock-${s.id}`), mime_type: mime }
      : { type: "audio", data: bytes.toString("base64"), mime_type: mime };
    const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x);
    const ctx: Ctx = {
      format: s.format, focus: s.student_focus, roles: cp?.target_roles ?? [],
      earlierFixes, student: one(s.students as never as { full_name: string })?.full_name ?? "the student",
      interviewer: one(s.interviewers as never as { full_name: string })?.full_name ?? "the interviewer",
    };
    const out = await gemini<{ transcript: string; summary: unknown; analysis: unknown; draft: unknown }>([{ type: "text", text: prompt(ctx) }, audio], SCHEMA);
    await svc.from("mock_notes").update({
      status: "ready", transcript: out.transcript, summary: out.summary,
      // On by default; a student who turned AI analysis off gets the transcript and summary only.
      analysis: con?.ai_analysis_ok === false ? null : out.analysis,
      draft: out.draft, ready_at: new Date().toISOString(),
    }).eq("session_id", sessionId);
  } catch (e) {
    await svc.from("mock_notes").update({ status: "failed", error: (e as Error).message.slice(0, 500) }).eq("session_id", sessionId);
    throw e;
  }
  // Free notification: re-send the calendar invite with a notes line, so Google emails both people.
  if (googleConfigured() && s.calendar_event_id && s.calendar_owner) {
    try {
      await notifyEvent(s.calendar_owner, s.calendar_event_id,
        `Notes from this mock are ready. Interviewer: your scorecard is already filled in from the call, check and send it in 2 minutes: ${env.siteUrl()}/interviewer/mocks/${s.id} · Student: ${env.siteUrl()}/student/mocks?tab=past`);
      await svc.from("mock_notes").update({ notified_at: new Date().toISOString() }).eq("session_id", sessionId);
    } catch { /* notes are saved; the email is a nice-to-have */ }
  }
}
