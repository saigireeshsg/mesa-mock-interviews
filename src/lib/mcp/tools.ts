import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";
import { googleConfigured, moveEvent, restoreEvent, deleteEvent, canSendMail, sendMail } from "@/lib/google";
import { attachMeet, type Booked } from "@/lib/booking";
import { cancelBot, cancelBotById, scheduleBot } from "@/lib/recall";
import { FORMATS } from "@/lib/taxonomy";
import { env } from "@/lib/env";

/**
 * Tools the placement team's Claude can call. Every call goes through public.mcp_rpc, which re-checks that the
 * user is an admin, runs only whitelisted RPCs (the same ones the web app uses), and tags writes as source 'claude'
 * in the shared change history so they can be undone. Calendar and note-taker side effects mirror the web app.
 */
type Json = Record<string, unknown>;
type Schema = { type: "object"; properties: Record<string, Json>; required?: string[]; additionalProperties?: boolean };
export type Tool = {
  name: string; title: string; description: string; inputSchema: Schema;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  run: (userId: string, args: Json) => Promise<unknown>;
};

class ToolError extends Error {}

async function rpc(userId: string, fn: string, args: Json = {}, dryRun = false) {
  const { data, error } = await createServiceClient().rpc("mcp_rpc", { p_user: userId, p_fn: fn, p_args: args, p_dry_run: dryRun });
  if (error) throw new ToolError(error.message);
  return data as Json;
}

const id = (d: string) => ({ type: "string", format: "uuid", description: d });
const dry = { type: "boolean", description: "Preview: run it, show exactly which rows would change, then roll back. Nothing is sent." };
const obj = (properties: Record<string, Json>, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
const read = { readOnlyHint: true, openWorldHint: false };
const str = (a: Json, k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
const undoHint = (r: Json) => (r.change_id ? { ...r, undo: `To reverse this, call undo_change with change_id ${r.change_id}.` } : r);
const end = (s: { scheduled_at: string; duration_min: number }) => new Date(Date.parse(s.scheduled_at) + s.duration_min * 60e3).toISOString();

/** Mock row the side effects need. Read with the service client after the RPC already authorised the change. */
async function sessionRow(sessionId: string) {
  const { data } = await createServiceClient().from("sessions")
    .select("id, interviewer_id, student_id, scheduled_at, duration_min, format, status, calendar_event_id, calendar_owner, student_focus, student_questions")
    .eq("id", sessionId).maybeSingle();
  return data as (Booked & { status: string; calendar_event_id: string | null; calendar_owner: string | null }) | null;
}

export const TOOLS: Tool[] = [
  // ---------- read ----------
  {
    name: "today", title: "Today's queue",
    description: "The placement team's Today page: this week vs last week (useful mocks, booked, held, show rate, feedback on time, rated useful), feedback overdue, interviewers awaiting approval or with no open times, idle students, and today's mocks. Start here.",
    inputSchema: obj({}), annotations: read, run: (u) => rpc(u, "admin_today"),
  },
  {
    name: "insights", title: "Insights",
    description: "Trends and breakdowns behind the north-star metric (useful mocks per week): funnel, by interviewer, by cohort.",
    inputSchema: obj({}), annotations: read, run: (u) => rpc(u, "admin_insights"),
  },
  {
    name: "list_mocks", title: "List mocks",
    description: "Mocks in one queue: 'upcoming' (booked, not over), 'feedback' (over, no scorecard yet), 'done' (feedback in or no-show), 'cancelled'.",
    inputSchema: obj({ tab: { type: "string", enum: ["upcoming", "feedback", "done", "cancelled"], default: "upcoming" } }),
    annotations: read, run: (u, a) => rpc(u, "admin_mocks", { p_tab: str(a, "tab") || "upcoming" }),
  },
  {
    name: "get_mock", title: "Mock details",
    description: "One mock: people, time, status, what the student asked for, scorecard, student rating, AI notes status, and other open times with the same interviewer (for moving it).",
    inputSchema: obj({ mock_id: id("Mock id") }, ["mock_id"]), annotations: read,
    run: (u, a) => rpc(u, "mcp_mock", { p_id: str(a, "mock_id") }),
  },
  {
    name: "list_students", title: "List students",
    description: "Every active student with mocks used, last and next mock, and readiness.",
    inputSchema: obj({}), annotations: read, run: (u) => rpc(u, "admin_students"),
  },
  {
    name: "list_interviewers", title: "List interviewers",
    description: "Interviewers with status, open times in the next 14 days, mocks in the last 30 days and missing feedback.",
    inputSchema: obj({ status: { type: "string", enum: ["invited", "pending_approval", "profile_complete", "active", "paused", "offboarded"] } }),
    annotations: read, run: (u, a) => rpc(u, "mcp_interviewers", str(a, "status") ? { p_status: str(a, "status") } : {}),
  },
  {
    name: "find", title: "Find people or mocks",
    description: "Search students, interviewers and mocks by name or email (2+ letters). Use it to turn a name into an id.",
    inputSchema: obj({ query: { type: "string", minLength: 2 } }, ["query"]), annotations: read,
    run: (u, a) => rpc(u, "mcp_find", { p_query: str(a, "query") }),
  },
  {
    name: "open_times", title: "Open times",
    description: "Bookable times (slot ids) for active interviewers, optionally for one interviewer, up to 28 days ahead.",
    inputSchema: obj({ interviewer_id: id("Only this interviewer"), days: { type: "integer", minimum: 1, maximum: 28, default: 14 } }),
    annotations: read,
    run: (u, a) => rpc(u, "mcp_slots", { ...(str(a, "interviewer_id") ? { p_interviewer: str(a, "interviewer_id") } : {}), p_days: Number(a.days ?? 14) }),
  },
  {
    name: "demand", title: "Demand vs supply",
    description: "How many students are waiting for a mock against open interviewer hours.",
    inputSchema: obj({}), annotations: read, run: (u) => rpc(u, "interviewer_demand"),
  },
  {
    name: "recent_changes", title: "Recent changes",
    description: "The shared change history, newest first: every booking, cancel, move, status change and edit, made in the app, by Claude or by an agent. Each entry has a change_id, who, when, source, the fields that changed (old, new) and whether it was undone.",
    inputSchema: obj({
      limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
      source: { type: "string", description: "'app', 'claude', or an agent name like 'agent:ops'" },
      since: { type: "string", format: "date-time" },
    }),
    annotations: read,
    run: (u, a) => rpc(u, "mcp_changes", {
      p_limit: Number(a.limit ?? 20), ...(str(a, "source") ? { p_source: str(a, "source") } : {}), ...(str(a, "since") ? { p_since: str(a, "since") } : {}),
    }),
  },
  {
    name: "daily_summary", title: "Daily summary vs targets",
    description: "One day at a glance (default today, India time): mocks booked, held, no-shows, cancelled, scorecards in and the day's average mock score; the last 7 days; and per cohort the target (mocks per student, average score) against actuals, with the students furthest behind. Mock score is 1.0-4.0, the mean of five attributes.",
    inputSchema: obj({ day: { type: "string", format: "date", description: "YYYY-MM-DD, default today" } }),
    annotations: read, run: (u, a) => rpc(u, "mcp_summary", str(a, "day") ? { p_day: str(a, "day") } : {}),
  },
  {
    name: "scorecard", title: "Mock scorecard",
    description: "The full scorecard for one mock, hiring-committee style: overall score out of 4.0 with a band (Strong, Solid, Mixed, Needs work), recommendation, the five attribute ratings (Poor, Mixed, Good, Excellent), strengths, top fixes, change since the previous mock, gap to target, how fast feedback came, and the student's rating.",
    inputSchema: obj({ mock_id: id("Mock id") }, ["mock_id"]), annotations: read,
    run: (u, a) => rpc(u, "mcp_scorecard", { p_session: str(a, "mock_id") }),
  },
  {
    name: "student_scores", title: "A student's mocks and scores",
    description: "Every mock for one student with its score, band and verdict in order, their average, and their cohort's targets.",
    inputSchema: obj({ student_id: id("Student id (from find)") }, ["student_id"]), annotations: read,
    run: (u, a) => rpc(u, "mcp_student", { p_student: str(a, "student_id") }),
  },
  {
    name: "who_is_practising", title: "Who is practising",
    description: "Every active student sorted into practising (a mock held in the window or one booked), stalled (practised before, nothing now) or not started, with mocks held, feedback received, no-shows, last verdict and the fixes they still owe. Totals on top. Stalled students come first.",
    inputSchema: obj({ days: { type: "integer", minimum: 1, maximum: 90, default: 14, description: "Window for 'practising'" } }),
    annotations: read, run: (u, a) => rpc(u, "mcp_practice", { p_days: Number(a.days ?? 14) }),
  },
  {
    name: "draft_nudge", title: "Draft a nudge email",
    description: "Writes the right reminder for a mock (interviewer: send the scorecard; student: add what you want from it, or rate the mock) with the recipient and a link. Sends nothing: send it with your email tool or open the mailto link.",
    inputSchema: obj({ mock_id: id("Mock id") }, ["mock_id"]), annotations: read,
    run: async (u, a) => {
      const m = await rpc(u, "mcp_mock", { p_id: str(a, "mock_id") }) as Json & {
        student: { name: string; email: string }; interviewer: { name: string; email: string };
      };
      const when = new Date(String(m.scheduled_at)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      const over = Date.parse(String(m.scheduled_at)) + Number(m.duration_min) * 60e3 < Date.now();
      const site = env.siteUrl();
      let to: string, subject: string, body: string;
      if (over && !m.feedback && ["scheduled", "completed"].includes(String(m.status))) {
        to = m.interviewer.email; subject = `Scorecard for ${m.student.name} (${when})`;
        body = `Hi ${m.interviewer.name.split(" ")[0]},\n\nThanks for taking ${m.student.name}'s mock on ${when}. Could you send the scorecard today? The AI notes have a draft ready, so it should take about 3 minutes:\n${site}/interviewer/mocks/${m.id}\n\nThanks,\nPlacement team`;
      } else if (over && m.feedback && !m.rating) {
        to = m.student.email; subject = `How useful was your mock with ${m.interviewer.name}?`;
        body = `Hi ${m.student.name.split(" ")[0]},\n\nYour scorecard from ${m.interviewer.name} is in. Take a look and rate the mock (two taps), it tells us which interviewers to book more of:\n${site}/student/mocks?tab=past\n\nPlacement team`;
      } else if (!over && String(m.status) === "scheduled") {
        to = m.student.email; subject = `Get more out of your mock on ${when}`;
        body = `Hi ${m.student.name.split(" ")[0]},\n\nYour mock with ${m.interviewer.name} is on ${when}. Tell them what to push you on and open your AI prep kit (likely questions and a warm-up):\n${site}/student\n\nPlacement team`;
      } else throw new ToolError(`Nothing to nudge: this mock is ${m.status}${m.feedback ? " with feedback in" : ""}.`);
      return { to, subject, body, mailto: `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
    },
  },

  // ---------- write ----------
  {
    name: "cancel_mock", title: "Cancel a mock",
    description: "Cancels a booked mock, frees the time and stops the note-taker. Inside 12 hours it counts against the student's quota. Undo with undo_change.",
    inputSchema: obj({ mock_id: id("Mock id"), reason: { type: "string", minLength: 3 }, dry_run: dry }, ["mock_id", "reason"]),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    run: async (u, a) => {
      const r = await rpc(u, "cancel_session", { p_session: str(a, "mock_id"), p_reason: str(a, "reason") }, a.dry_run === true);
      if (a.dry_run !== true) await cancelBot(str(a, "mock_id")).catch(() => {});
      return undoHint(r);
    },
  },
  {
    name: "mark_mock", title: "Record what happened",
    description: "Marks a mock completed, or a no-show by the student or the interviewer. Undo with undo_change.",
    inputSchema: obj({ mock_id: id("Mock id"), outcome: { type: "string", enum: ["completed", "no_show_student", "no_show_interviewer"] }, dry_run: dry }, ["mock_id", "outcome"]),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (u, a) => undoHint(await rpc(u, "mark_session", { p_session: str(a, "mock_id"), p_status: str(a, "outcome") }, a.dry_run === true)),
  },
  {
    name: "move_mock", title: "Move a mock",
    description: "Moves a booked mock to another open time with the same interviewer (12+ hours ahead). Updates the calendar invite and the note-taker. Get slot ids from get_mock or open_times. Undo with undo_change.",
    inputSchema: obj({ mock_id: id("Mock id"), slot_id: id("Open time to move to"), dry_run: dry }, ["mock_id", "slot_id"]),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    run: async (u, a) => {
      const r = await rpc(u, "reschedule_session", { p_session: str(a, "mock_id"), p_slot: str(a, "slot_id") }, a.dry_run === true);
      if (a.dry_run === true) return r;
      const s = r.result as Booked & { calendar_event_id: string | null; calendar_owner: string | null };
      let calendar = "not connected";
      if (s.calendar_event_id && s.calendar_owner && googleConfigured()) {
        calendar = await moveEvent(s.calendar_owner, s.calendar_event_id, s.scheduled_at, end(s)).then(() => "invite moved", (e) => `invite NOT moved: ${e.message}`);
      } else if (await attachMeet(s)) calendar = "new invite sent";
      await cancelBot(str(a, "mock_id")).catch(() => {});
      await scheduleBot(s.id).catch(() => {});
      return undoHint({ ...r, calendar });
    },
  },
  {
    name: "book_mock", title: "Book a mock",
    description: `Books a student into an open time (slot id from open_times), checks quota and clashes, and sends a Google Meet invite to both. Formats: ${FORMATS.map(([v]) => v).join(", ")}. Undo with undo_change.`,
    inputSchema: obj({
      student_id: id("Student id (from find or list_students)"), slot_id: id("Open time"),
      format: { type: "string", enum: FORMATS.map(([v]) => v) }, override_quota: { type: "boolean", default: false }, dry_run: dry,
    }, ["student_id", "slot_id", "format"]),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    run: async (u, a) => {
      const r = await rpc(u, "book_session", {
        p_slot: str(a, "slot_id"), p_student: str(a, "student_id"), p_format: str(a, "format"), p_override_quota: a.override_quota === true,
      }, a.dry_run === true);
      if (a.dry_run === true) return r;
      const meet = await attachMeet(r.result as Booked, u);
      return undoHint({ ...r, calendar: meet ? "Meet invite sent to both" : "booked; no calendar connected, add the Meet link from the app" });
    },
  },
  {
    name: "add_interviewer", title: "Add an interviewer",
    description: "Adds an interviewer from a name and email and returns their personal onboarding link (valid 14 days). They fill in photo, LinkedIn, formats and weekly hours themselves; then approve them with set_interviewer_status 'active'. Offer to email it with send_email. Undo with undo_change.",
    inputSchema: obj({
      full_name: { type: "string", minLength: 2 }, email: { type: "string", format: "email" },
      kind: { type: "string", enum: ["expert", "alumni", "founder", "cxo", "coach", "faculty", "staff", "peer", "vendor"], default: "expert" },
      is_internal: { type: "boolean", default: false }, organisation: { type: "string" }, designation: { type: "string" }, linkedin_url: { type: "string" },
      dry_run: dry,
    }, ["full_name", "email"]),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (u, a) => {
      const args: Json = { p_full_name: str(a, "full_name"), p_email: str(a, "email"), p_kind: str(a, "kind") || "expert", p_is_internal: a.is_internal === true };
      for (const k of ["organisation", "designation", "linkedin_url"]) if (str(a, k)) args[`p_${k}`] = str(a, k);
      const r = await rpc(u, "mcp_add_interviewer", args, a.dry_run === true);
      const res = (r.result ?? {}) as Json;
      if (a.dry_run === true || !res.onboarding_token) return r;
      const { onboarding_token: token, ...rest } = res;
      return undoHint({ ...r, result: { ...rest, onboarding_link: `${env.siteUrl()}/onboard/${token}` } });
    },
  },
  {
    name: "send_onboarding_link", title: "New onboarding link",
    description: "Makes a fresh onboarding link for an existing interviewer (the old one stops working). Share it with them by email.",
    inputSchema: obj({ interviewer_id: id("Interviewer id") }, ["interviewer_id"]),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (u, a) => {
      const token = await rpc(u, "admin_create_onboarding_link", { p_interviewer: str(a, "interviewer_id") }) as unknown as string;
      return { onboarding_link: `${env.siteUrl()}/onboard/${token}`, valid_days: 14 };
    },
  },
  {
    name: "set_target", title: "Set mock targets",
    description: "Sets how many mocks each student should do and the average score to reach, for one cohort or (no cohort_id) the default for all. Undo with undo_change.",
    inputSchema: obj({ cohort_id: id("Cohort id; leave out for the default"), mocks_per_student: { type: "integer", minimum: 1, maximum: 50 },
      target_score: { type: "number", minimum: 1, maximum: 4 }, dry_run: dry }),
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (u, a) => {
      const args: Json = {};
      if (str(a, "cohort_id")) args.p_cohort = str(a, "cohort_id");
      if (a.mocks_per_student != null) args.p_mocks_per_student = Number(a.mocks_per_student);
      if (a.target_score != null) args.p_target_score = Number(a.target_score);
      return undoHint(await rpc(u, "mcp_set_target", args, a.dry_run === true));
    },
  },
  {
    name: "send_email", title: "Send an email",
    description: "Sends a plain-text email from the admin's own Gmail (for example an onboarding link to a new interviewer, or a nudge from draft_nudge). Show the admin the recipient, subject and body and get a yes first: email cannot be undone. Needs the admin to have allowed Gmail sending on Mesa's Settings page; if not, the reply says how, and you can send it with your own email tool instead.",
    inputSchema: obj({
      to: { type: "array", items: { type: "string", format: "email" }, minItems: 1, maxItems: 10 },
      cc: { type: "array", items: { type: "string", format: "email" }, maxItems: 10 },
      subject: { type: "string", minLength: 1, maxLength: 200 }, body: { type: "string", minLength: 1, maxLength: 20000 },
    }, ["to", "subject", "body"]),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    run: async (u, a) => {
      const list = (k: string) => (Array.isArray(a[k]) ? (a[k] as unknown[]).map(String).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) : []);
      const to = list("to"), cc = list("cc");
      if (!to.length) throw new ToolError("Give at least one valid email address in to.");
      await rpc(u, "admin_today"); // re-checks that the caller is still an admin
      const can = await canSendMail(u);
      if (!can.ok) {
        return { sent: false, reason: `Gmail sending is not allowed yet. Open ${env.siteUrl()}/admin/settings and click "Let Claude send email", or send this with your own email tool.`,
          draft: { to, cc, subject: str(a, "subject"), body: str(a, "body") } };
      }
      const id = await sendMail(u, { to, cc, subject: str(a, "subject"), body: str(a, "body") });
      await createServiceClient().from("mcp_emails").insert({ sent_by: u, to_addr: [...to, ...cc].join(", "), subject: str(a, "subject"), gmail_id: id });
      return { sent: true, from: can.from, to, cc, subject: str(a, "subject"), gmail_id: id, note: "Sent. Email cannot be undone." };
    },
  },
  {
    name: "set_interviewer_status", title: "Change an interviewer's status",
    description: "Approve (active), pause, or offboard an interviewer. Paused and offboarded interviewers stop showing open times. Undo with undo_change.",
    inputSchema: obj({ interviewer_id: id("Interviewer id"), status: { type: "string", enum: ["active", "paused", "offboarded", "pending_approval"] }, dry_run: dry }, ["interviewer_id", "status"]),
    annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (u, a) => undoHint(await rpc(u, "admin_update_interviewer", { p_id: str(a, "interviewer_id"), p_status: str(a, "status") }, a.dry_run === true)),
  },
  {
    name: "undo_change", title: "Undo a change",
    description: "Reverses one change from recent_changes (all rows it wrote), from the app, Claude or an agent. Refuses if those rows changed again since, and names the newer change to undo first. Undoing an undo is a redo. Calendar invites and the note-taker follow.",
    inputSchema: obj({ change_id: { type: "integer" }, dry_run: dry }, ["change_id"]),
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    run: async (u, a) => {
      const r = await rpc(u, "mcp_undo", { p_change: Number(a.change_id) }, a.dry_run === true);
      if (a.dry_run === true) return r;
      const res = r.result as { sessions: { id: string; status: string }[]; deleted_mocks: { id: string; calendar_event_id: string | null; calendar_owner: string | null; recall_bot_id: string | null }[] };
      const notes: string[] = [];
      const rows = (await Promise.all((res.sessions ?? []).filter((x) => x.status !== "deleted").map((x) => sessionRow(x.id)))).filter((x) => x !== null);
      const kept = new Set(rows.filter((s) => s.status === "scheduled").map((s) => s.calendar_event_id));
      for (const d of res.deleted_mocks ?? []) {
        if (d.recall_bot_id) await cancelBotById(d.recall_bot_id);
        // an undone move: the restored booking keeps this invite, so it is moved back below instead of deleted
        if (d.calendar_event_id && !kept.has(d.calendar_event_id) && d.calendar_owner && googleConfigured()) {
          await deleteEvent(d.calendar_owner, d.calendar_event_id).then(() => notes.push("calendar invite withdrawn"), (e) => notes.push(`invite NOT withdrawn: ${e.message}`));
        }
      }
      for (const s of rows) {
        if (s.status === "scheduled") {
          if (s.calendar_event_id && s.calendar_owner && googleConfigured()) {
            await restoreEvent(s.calendar_owner, s.calendar_event_id, s.scheduled_at, end(s)).then(() => notes.push("calendar invite restored"), (e) => notes.push(`invite NOT restored: ${e.message}`));
          }
          await scheduleBot(s.id).catch(() => {});
        } else await cancelBot(s.id).catch(() => {});
      }
      return undoHint({ ...r, side_effects: notes });
    },
  },
];

export function toolList() {
  return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations: { title, ...annotations } }));
}

export async function callTool(userId: string, name: string, args: Json) {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { isError: true, content: [{ type: "text", text: `Unknown tool ${name}` }] };
  try {
    const out = await t.run(userId, args ?? {});
    return { content: [{ type: "text", text: JSON.stringify(out) }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: (e as Error).message }] };
  }
}
