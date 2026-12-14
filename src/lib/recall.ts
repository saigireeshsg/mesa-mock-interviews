import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { geminiConfigured } from "@/lib/gemini";
import { processRecording } from "@/lib/notes";

/**
 * Note-taker bot via Recall.ai. A bot is scheduled for every mock at booking and joins the Meet on its own.
 * Env: RECALL_API_KEY, RECALL_REGION (default us-west-2). Without a key, nothing is scheduled.
 */
export const recallConfigured = () => Boolean(process.env.RECALL_API_KEY);
const base = () => `https://${process.env.RECALL_REGION || "us-west-2"}.recall.ai/api/v1`;
const headers = () => ({ authorization: process.env.RECALL_API_KEY!, accept: "application/json", "content-type": "application/json" });

/** Schedules the bot for a booked mock. Skips demo people and students who switched recording off. */
export async function scheduleBot(sessionId: string) {
  if (!recallConfigured()) return null;
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions")
    .select("id, meeting_url, scheduled_at, recall_bot_id, student_id, students(is_demo), interviewers(is_demo)").eq("id", sessionId).single();
  if (!s?.meeting_url || s.recall_bot_id) return s?.recall_bot_id ?? null;
  const demo = [s.students, s.interviewers].some((x) => (Array.isArray(x) ? x[0] : (x as { is_demo?: boolean } | null))?.is_demo);
  const { data: c } = await svc.from("consents").select("recording_ok").eq("student_id", s.student_id).maybeSingle();
  if (demo || c?.recording_ok === false) return null; // on by default; an explicit "no" wins
  const joinAt = new Date(Math.max(Date.now() + 60e3, Date.parse(s.scheduled_at) - 60e3)).toISOString();
  const res = await fetch(`${base()}/bot/`, {
    method: "POST", headers: headers(),
    body: JSON.stringify({
      meeting_url: s.meeting_url, bot_name: "Mesa Notetaker", join_at: joinAt,
      recording_config: { audio_mixed_mp3: {} },
      metadata: { session_id: s.id },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.id) throw new Error(`Could not schedule the note-taker: ${JSON.stringify(j).slice(0, 200)}`);
  await svc.from("sessions").update({ recall_bot_id: j.id }).eq("id", s.id);
  return j.id as string;
}

export async function cancelBot(sessionId: string) {
  if (!recallConfigured()) return;
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions").select("recall_bot_id").eq("id", sessionId).single();
  if (!s?.recall_bot_id) return;
  await fetch(`${base()}/bot/${s.recall_bot_id}/`, { method: "DELETE", headers: headers() }).catch(() => {});
  await svc.from("sessions").update({ recall_bot_id: null }).eq("id", sessionId);
}

/** Cancels a bot whose mock row no longer exists (an undone booking). */
export async function cancelBotById(botId: string) {
  if (!recallConfigured() || !botId) return;
  await fetch(`${base()}/bot/${botId}/`, { method: "DELETE", headers: headers() }).catch(() => {});
}

type Bot = { id: string; metadata?: { session_id?: string }; status_changes?: { code: string }[];
  recordings?: { media_shortcuts?: Record<string, { data?: { download_url?: string }; format?: string } | null> }[] };

/**
 * Pulls a finished bot's audio into our own storage (Recall keeps it 7 days), then runs the Gemini notes.
 * Safe to call repeatedly: it does nothing until the recording exists, and nothing twice.
 */
export async function syncBot(botId: string) {
  if (!recallConfigured()) return "off";
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions").select("id").eq("recall_bot_id", botId).maybeSingle();
  if (!s) return "unknown";
  const { data: n } = await svc.from("mock_notes").select("status, audio_path").eq("session_id", s.id).maybeSingle();
  if (n && (n.status === "ready" || n.status === "processing")) return n.status;

  if (!n?.audio_path) {
    const bot = (await (await fetch(`${base()}/bot/${botId}/`, { headers: headers() })).json()) as Bot;
    const media = bot.recordings?.[0]?.media_shortcuts;
    const url = media?.audio_mixed?.data?.download_url ?? media?.video_mixed?.data?.download_url;
    if (!url) {
      const last = bot.status_changes?.at(-1)?.code;
      return last === "done" || last === "fatal" ? "no_recording" : "waiting";
    }
    const file = await fetch(url);
    const mp3 = Boolean(media?.audio_mixed?.data?.download_url);
    const path = `${s.id}/meeting.${mp3 ? "mp3" : "mp4"}`;
    const { error } = await svc.storage.from("recordings").upload(path, await file.arrayBuffer(), { upsert: true, contentType: mp3 ? "audio/mpeg" : "audio/mp4" });
    if (error) throw new Error(error.message);
    await svc.from("mock_notes").upsert({ session_id: s.id, audio_path: path, status: "uploaded" });
  }
  if (!geminiConfigured()) return "waiting_for_gemini";
  await processRecording(s.id);
  return "ready";
}

/** Called from pages: if a mock with a bot has ended and has no notes yet, fetch them in the background. */
export async function syncIfDue(session: { id: string; scheduled_at: string; duration_min: number }) {
  if (!recallConfigured()) return;
  if (Date.parse(session.scheduled_at) + session.duration_min * 60e3 > Date.now()) return;
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions").select("recall_bot_id").eq("id", session.id).single();
  if (s?.recall_bot_id) await syncBot(s.recall_bot_id).catch(() => {});
}

/** Moves a booked mock onto an open Meet link and re-points the note-taker. Returns the new link or null. */
export async function upgradeToOpenMeet(sessionId: string) {
  const { reopenMeet } = await import("@/lib/google");
  const svc = createServiceClient();
  const { data: s } = await svc.from("sessions").select("calendar_owner, calendar_event_id").eq("id", sessionId).single();
  if (!s?.calendar_owner || !s.calendar_event_id) return null;
  const url = await reopenMeet(s.calendar_owner, s.calendar_event_id);
  if (!url) return null;
  await cancelBot(sessionId).catch(() => {});
  await svc.from("sessions").update({ meeting_url: url }).eq("id", sessionId);
  await scheduleBot(sessionId).catch(() => {});
  return url;
}

/** Pulls notes for any ended mock that still has none. Called after page renders for every role, so notes arrive without a webhook. */
export async function syncAllDue() {
  if (!recallConfigured()) return;
  const svc = createServiceClient();
  const since = new Date(Date.now() - 3 * 86400e3).toISOString();
  const { data: rows } = await svc.from("sessions").select("id, scheduled_at, duration_min, recall_bot_id, mock_notes(status)")
    .not("recall_bot_id", "is", null).gte("scheduled_at", since).lte("scheduled_at", new Date().toISOString()).limit(20);
  const due = (rows ?? []).filter((r) => {
    const n = (Array.isArray(r.mock_notes) ? r.mock_notes[0] : r.mock_notes) as { status?: string } | null;
    return Date.parse(r.scheduled_at) + r.duration_min * 60e3 < Date.now() && (!n || n.status === "uploaded");
  }).slice(0, 3);
  for (const r of due) await syncBot(r.recall_bot_id!).catch(() => {});
}

/** Support view of one bot: Recall's status history and what our sync makes of it. */
export async function botStatus(botId: string) {
  const bot = (await (await fetch(`${base()}/bot/${botId}/`, { headers: headers() })).json()) as Bot & { join_at?: string; meeting_url?: unknown };
  return { join_at: bot.join_at, statuses: (bot.status_changes ?? []).map((x) => x.code), has_recording: Boolean(bot.recordings?.length) };
}
