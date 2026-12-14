import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
  // Lets us create the Meet ourselves with "open" access, so the student, interviewer and note-taker join without knocking.
  "https://www.googleapis.com/auth/meetings.space.created",
];

export const googleConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.CALENDAR_TOKEN_KEY);

export const redirectUri = () => `${env.siteUrl()}/api/google/callback`;

// ---- token encryption (AES-256-GCM, key = 32 random bytes, base64 in CALENDAR_TOKEN_KEY) ----
function key() {
  const k = Buffer.from(process.env.CALENDAR_TOKEN_KEY ?? "", "base64");
  if (k.length !== 32) throw new Error("CALENDAR_TOKEN_KEY must be 32 bytes, base64-encoded");
  return k;
}
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}
export function decrypt(blob: string) {
  const [iv, tag, body] = blob.split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

export function authUrl(state: string, signInOnly = false) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: (signInOnly ? GOOGLE_SCOPES.slice(0, 2) : GOOGLE_SCOPES).join(" "),
    access_type: signInOnly ? "online" : "offline",
    prompt: signInOnly ? "select_account" : "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function token(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description ?? json.error ?? "Google token request failed");
  return json as { access_token: string; refresh_token?: string; id_token?: string; scope: string; expires_in: number };
}

export async function exchangeCode(code: string) {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  // id_token comes straight from Google's token endpoint over TLS, so reading its payload is safe here.
  const claims = t.id_token ? JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()) : {};
  return { ...t, email: (claims.email ?? null) as string | null, emailVerified: claims.email_verified === true };
}

async function accessTokenFor(userId: string) {
  const { data } = await createServiceClient().from("calendar_connections").select("refresh_token_encrypted").eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Google Calendar is not connected");
  return (await token({ refresh_token: decrypt(data.refresh_token_encrypted), grant_type: "refresh_token" })).access_token;
}

export async function disconnect(userId: string) {
  const svc = createServiceClient();
  const { data } = await svc.from("calendar_connections").select("refresh_token_encrypted").eq("user_id", userId).maybeSingle();
  if (data) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(data.refresh_token_encrypted))}`, { method: "POST" }).catch(() => {});
    await svc.from("calendar_connections").delete().eq("user_id", userId);
  }
}

/** Next events on the connected calendar (used to show the connection works). */
export async function upcomingEvents(userId: string, max = 5) {
  const at = await accessTokenFor(userId);
  const p = new URLSearchParams({ timeMin: new Date().toISOString(), maxResults: String(max), singleEvents: "true", orderBy: "startTime" });
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${p}`, { headers: { authorization: `Bearer ${at}` } });
  if (!res.ok) throw new Error(`Google Calendar error ${res.status}`);
  const json = await res.json();
  return (json.items ?? []).map((e: { id: string; summary?: string; start?: { dateTime?: string; date?: string } }) => ({
    id: e.id, summary: e.summary ?? "(no title)", start: e.start?.dateTime ?? e.start?.date ?? "",
  })) as { id: string; summary: string; start: string }[];
}

/** Creates a calendar event with a Google Meet link and emails the attendees. Used by booking. */
/** A Meet space where anyone with the link joins straight in. Null when the Meet API is off or the scope was not granted. */
async function openMeetSpace(at: string): Promise<{ uri: string; code: string } | null> {
  const res = await fetch("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ config: { accessType: "OPEN", entryPointAccess: "ALL" } }),
  }).catch(() => null);
  if (!res?.ok) {
    const e = res ? await res.json().catch(() => ({})) : {};
    console.error("Open Meet space failed; falling back to a normal Meet (guests may need to be admitted):", res?.status, e?.error?.message ?? "network error");
    return null;
  }
  const j = await res.json();
  return j.meetingUri && j.meetingCode ? { uri: j.meetingUri, code: j.meetingCode } : null;
}

export async function createMeetEvent(userId: string, ev: { summary: string; description?: string; start: string; end: string; attendees: string[] }) {
  const at = await accessTokenFor(userId);
  const open = await openMeetSpace(at);
  const conferenceData = open
    ? { conferenceSolution: { key: { type: "hangoutsMeet" } }, conferenceId: open.code, entryPoints: [{ entryPointType: "video", uri: open.uri, label: open.uri.replace("https://", "") }] }
    : { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } };
  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all", {
    method: "POST",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({
      summary: ev.summary,
      description: ev.description,
      start: { dateTime: ev.start, timeZone: "Asia/Kolkata" },
      end: { dateTime: ev.end, timeZone: "Asia/Kolkata" },
      attendees: ev.attendees.map((email) => ({ email })),
      conferenceData,
      reminders: { useDefault: false, overrides: [{ method: "email", minutes: 1440 }, { method: "popup", minutes: 60 }] },
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? "Could not create the calendar event");
  return { eventId: json.id as string, meetUrl: (json.hangoutLink ?? open?.uri ?? null) as string | null, open: Boolean(open) };
}

/** Busy blocks on the user's primary calendar between two instants. Used to hide clashing slots. */
export async function freeBusy(userId: string, from: string, to: string) {
  const at = await accessTokenFor(userId);
  const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ timeMin: from, timeMax: to, items: [{ id: "primary" }] }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message ?? "Could not read calendar busy times");
  return (json.calendars?.primary?.busy ?? []) as { start: string; end: string }[];
}

/** Drops slots that overlap a busy block. Fails open: if Google is unreachable, slots stay visible. */
export async function hideBusy<T extends { starts_at: string; ends_at: string }>(userId: string | null, slots: T[]) {
  if (!userId || !googleConfigured() || slots.length === 0) return slots;
  try {
    const busy = await freeBusy(userId, slots[0].starts_at, slots[slots.length - 1].ends_at);
    const b = busy.map((x) => [Date.parse(x.start), Date.parse(x.end)] as const);
    return slots.filter((s) => {
      const a = Date.parse(s.starts_at), z = Date.parse(s.ends_at);
      return !b.some(([bs, be]) => a < be && z > bs);
    });
  } catch {
    return slots;
  }
}

/** Events that make the user busy (not free, not declined), with titles. For the interviewer's own view only: students never see titles. */
export async function busyEvents(userId: string, from: string, to: string) {
  const at = await accessTokenFor(userId);
  const p = new URLSearchParams({ timeMin: from, timeMax: to, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${p}`, { headers: { authorization: `Bearer ${at}` } });
  if (!res.ok) throw new Error(`Google Calendar error ${res.status}`);
  type E = { status?: string; summary?: string; transparency?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
    attendees?: { self?: boolean; responseStatus?: string }[] };
  const items = ((await res.json()).items ?? []) as E[];
  return items
    .filter((e) => e.status !== "cancelled" && e.transparency !== "transparent" && !e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
    .map((e) => ({
      title: e.summary?.trim() || "Busy",
      // All-day events: whole IST day.
      start: e.start?.dateTime ?? `${e.start?.date}T00:00:00+05:30`,
      end: e.end?.dateTime ?? `${e.end?.date}T00:00:00+05:30`,
    }));
}

/** True when a slot now clashes with the interviewer's Google Calendar. Fails open (false) if Google can't be read. */
export async function slotClashes(slotId: string) {
  if (!googleConfigured()) return false;
  try {
    const svc = createServiceClient();
    const { data: s } = await svc.from("availability_slots").select("starts_at, ends_at, interviewers(user_id)").eq("id", slotId).single();
    const iv = (Array.isArray(s?.interviewers) ? s?.interviewers[0] : s?.interviewers) as { user_id: string | null } | null | undefined;
    if (!s || !iv?.user_id) return false;
    const busy = await freeBusy(iv.user_id, s.starts_at, s.ends_at);
    const a = Date.parse(s.starts_at), z = Date.parse(s.ends_at);
    return busy.some((b) => a < Date.parse(b.end) && z > Date.parse(b.start));
  } catch {
    return false;
  }
}

/** Adds a line to an existing event and re-sends it, so every attendee gets an email from Google. */
export async function notifyEvent(userId: string, eventId: string, line: string) {
  const at = await accessTokenFor(userId);
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const cur = await (await fetch(url, { headers: { authorization: `Bearer ${at}` } })).json();
  const res = await fetch(`${url}?sendUpdates=all`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ description: `${line}\n\n${cur.description ?? ""}`.slice(0, 7900) }),
  });
  if (!res.ok) throw new Error((await res.json()).error?.message ?? "Could not update the calendar event");
}

/** Moves an event to a new time and re-sends the invite, so both people get the update by email. */
export async function moveEvent(userId: string, eventId: string, start: string, end: string) {
  const at = await accessTokenFor(userId);
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ start: { dateTime: start, timeZone: "Asia/Kolkata" }, end: { dateTime: end, timeZone: "Asia/Kolkata" } }),
  });
  if (!res.ok) throw new Error((await res.json()).error?.message ?? "Could not move the calendar event");
}

/** Diagnostics for one booked Meet: can we create open spaces, and who is on the event. No tokens leave the server. */
export async function meetCheck(userId: string, eventId: string | null) {
  const at = await accessTokenFor(userId);
  const sp = await fetch("https://meet.googleapis.com/v2/spaces", {
    method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ config: { accessType: "OPEN", entryPointAccess: "ALL" } }),
  });
  const spJson = await sp.json().catch(() => ({}));
  let event: unknown = null;
  if (eventId) {
    const ev = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`, { headers: { authorization: `Bearer ${at}` } });
    const e = await ev.json().catch(() => ({}));
    event = ev.ok
      ? { status: e.status, hangoutLink: e.hangoutLink, conference: e.conferenceData?.conferenceSolution?.key?.type, organizer: e.organizer?.email, guestsCanModify: e.guestsCanModify,
          attendees: (e.attendees ?? []).map((a: { email: string; responseStatus: string }) => ({ email: a.email, rsvp: a.responseStatus })) }
      : { error: e.error?.message ?? ev.status };
  }
  let space: unknown = null;
  if (sp.ok && spJson.name) space = { ok: true, accessType: spJson.config?.accessType };
  else space = { ok: false, status: sp.status, error: spJson.error?.message ?? null, reason: spJson.error?.details?.[0]?.reason ?? null };
  return { openSpaceTest: space, event };
}

/** Swaps an existing event's Meet for an open one (no knocking). Null when open spaces are unavailable. */
export async function reopenMeet(userId: string, eventId: string) {
  const at = await accessTokenFor(userId);
  const open = await openMeetSpace(at);
  if (!open) return null;
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=all`, {
    method: "PATCH", headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ conferenceData: { conferenceSolution: { key: { type: "hangoutsMeet" } }, conferenceId: open.code, entryPoints: [{ entryPointType: "video", uri: open.uri, label: open.uri.replace("https://", "") }] } }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error?.message ?? "Could not update the calendar event");
  return (j.hangoutLink ?? open.uri) as string;
}

/** Brings an event back (also one that was deleted) at the given time and re-sends it. Used by undo. */
export async function restoreEvent(userId: string, eventId: string, start: string, end: string) {
  const at = await accessTokenFor(userId);
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ status: "confirmed", start: { dateTime: start, timeZone: "Asia/Kolkata" }, end: { dateTime: end, timeZone: "Asia/Kolkata" } }),
  });
  if (!res.ok) throw new Error((await res.json()).error?.message ?? "Could not restore the calendar event");
}

/** Deletes an event and tells the attendees. */
export async function deleteEvent(userId: string, eventId: string) {
  const at = await accessTokenFor(userId);
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`, {
    method: "DELETE", headers: { authorization: `Bearer ${at}` },
  });
  if (!res.ok && res.status !== 410) throw new Error((await res.json().catch(() => ({}))).error?.message ?? "Could not delete the calendar event");
}
