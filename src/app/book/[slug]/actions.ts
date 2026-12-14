"use server";

import { FORMATS } from "@/lib/taxonomy";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireStudent } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { createMeetEvent, googleConfigured, moveEvent, slotClashes } from "@/lib/google";
import { sentence } from "@/lib/profile-payload";
import { env } from "@/lib/env";
import { cancelBot, scheduleBot } from "@/lib/recall";
import { after } from "next/server";
import { buildPointers } from "@/lib/brief";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
type Booked = { id: string; interviewer_id: string; student_id: string; scheduled_at: string; duration_min: number; format: string; student_focus?: string | null; student_questions?: string | null };

const fmtRound = (f: string) => FORMATS.find(([v]) => v === f)?.[1] ?? f.replace(/_/g, " ");
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The invite body both people get by email. Calendar renders this small HTML subset (b, a, br, ul, li). */
function invite({ s, st, iv, resume, targets, roles }: {
  s: Booked; resume: string | null | undefined; targets: { company: string; role: string }[]; roles: string[];
  st: { full_name: string; email: string; linkedin_url?: string | null }; iv: { full_name: string; designation?: string | null; organisation?: string | null; linkedin_url?: string | null; interview_approach?: string | null };
}) {
  const first = st.full_name.split(" ")[0];
  const link = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`;
  const going = targets.length ? targets.map((t) => `${t.role} at ${t.company}`).join(", ") : roles.join(", ");
  return [
    `<b>${esc(fmtRound(s.format))} mock interview · ${s.duration_min} min</b>`,
    `<b>Interviewer:</b> ${esc(iv.full_name)}${iv.designation || iv.organisation ? `, ${esc([iv.designation, iv.organisation].filter(Boolean).join(" at "))}` : ""}${iv.linkedin_url ? ` (${link(iv.linkedin_url, "LinkedIn")})` : ""}`,
    `<b>Student:</b> ${esc(st.full_name)}${going ? `, preparing for ${esc(going)}` : ""}${st.linkedin_url ? ` (${link(st.linkedin_url, "LinkedIn")})` : ""}`,
    iv.interview_approach ? `<b>How the round runs</b><br>${esc(iv.interview_approach)}` : null,
    s.student_focus || s.student_questions ? `<b>What ${esc(first)} wants from it</b><ul>${s.student_focus ? `<li>Push me on: ${esc(s.student_focus)}</li>` : ""}${s.student_questions ? `<li>Questions: ${esc(s.student_questions)}</li>` : ""}</ul>` : null,
    `<b>📎 Resume:</b> ${resume ? link(resume, `${first}'s resume (PDF)`) : "not uploaded yet"}`,
    `<b>Before the call</b><ul><li>Student: ${link(`${env.siteUrl()}/student`, "open your AI prep kit")} (likely questions, your story, a warm-up)</li><li>Interviewer: ${link(`${env.siteUrl()}/interviewer/mocks/${s.id}`, "60-second brief")} (who they are, where they slipped last time, 3 pointers to test)</li></ul>`,
    `<b>Joining</b><br>Use the Google Meet link on this invite, signed in to Google with the email this invite was sent to. Mesa Notetaker joins on its own and takes notes, so you both get a summary after.`,
    `<b>Last 10 minutes: debrief out loud</b><br>Interviewer, tell ${esc(first)} the verdict, what worked and the 3 fixes while the note-taker is still in the call. It fills your scorecard from what you say, so there is nothing to remember later.`,
    `<b>After the call</b><br>Transcript, audio and notes reach you both. The interviewer checks the pre-filled scorecard and sends it within 24 hours. ${esc(first)} sees it at ${link(`${env.siteUrl()}/student/mocks?tab=past`, "My mocks")}.`,
  ].filter(Boolean).join("<br><br>");
}

/**
 * Puts the mock on a Google Calendar with a Meet link and emails the invite to the other person.
 * Returns true if a Meet link was made.
 */
async function attachMeet(s: Booked, adminId?: string) {
  // The interviewer's brief (opener, 3 pointers) is ready long before they open the prep page.
  after(() => buildPointers(s.id).catch(() => {}));
  if (!googleConfigured()) return false;
  const svc = createServiceClient();
  const [{ data: iv }, { data: st }] = await Promise.all([
    svc.from("interviewers").select("full_name, email, user_id, is_demo, designation, organisation, linkedin_url, interview_approach").eq("id", s.interviewer_id).single(),
    svc.from("students").select("full_name, email, is_demo, linkedin_url, career_profiles(resume_path, target_roles)").eq("id", s.student_id).single(),
  ]);
  if (!iv || !st) return false;
  // Calendly-style: the event lives on the interviewer's calendar and the student is invited, so it blocks both.
  // If the interviewer has not connected Google, the student's calendar hosts it, then the placement team's.
  const { data: stUser } = await svc.from("students").select("user_id").eq("id", s.student_id).single();
  const { data: admins } = await svc.from("profiles").select("id").eq("role", "admin");
  const order = [iv.user_id, stUser?.user_id, adminId, ...(admins ?? []).map((a) => a.id as string)].filter(Boolean) as string[];
  const { data: conns } = await svc.from("calendar_connections").select("user_id").in("user_id", order);
  const owner = order.find((o) => conns?.some((c) => c.user_id === o));
  if (!owner) return false;
  try {
    const end = new Date(Date.parse(s.scheduled_at) + s.duration_min * 60e3).toISOString();
    // The resume rides along in the invite as a link that works until a day after the mock.
    const cp = st.career_profiles as unknown as { resume_path: string | null } | { resume_path: string | null }[] | null;
    const resumePath = (Array.isArray(cp) ? cp[0] : cp)?.resume_path;
    const ttl = Math.max(3600, Math.round((Date.parse(end) - Date.now()) / 1000) + 86400);
    const resume = resumePath ? (await svc.storage.from("resumes").createSignedUrl(resumePath, ttl)).data?.signedUrl : null;
    const { data: tg } = await svc.from("student_targets").select("company, role").eq("student_id", s.student_id).neq("stage", "closed").limit(3);
    const ev = await createMeetEvent(owner, {
      summary: `Mock interview · ${fmtRound(s.format)} · ${st.full_name} with ${iv.full_name}`,
      description: invite({ s, st, iv, resume, targets: (tg ?? []) as { company: string; role: string }[], roles: ((Array.isArray(cp) ? cp[0] : cp) as { target_roles?: string[] } | null)?.target_roles ?? [] }),
      start: s.scheduled_at, end,
      // Demo people never get calendar invites: their addresses are made up.
      attendees: [iv.is_demo ? null : iv.email, st.is_demo ? null : st.email].filter(Boolean) as string[],
    });
    await svc.from("sessions").update({ meeting_url: ev.meetUrl, calendar_event_id: ev.eventId, calendar_owner: owner }).eq("id", s.id);
    // The note-taker joins on its own; a failure here never blocks the booking.
    if (ev.meetUrl) await scheduleBot(s.id).catch(() => {});
    return Boolean(ev.meetUrl);
  } catch {
    return false; // booking stands; Meet can be added later
  }
}

/** Placement team books a student into an open time. */
export async function bookSlot(f: FormData) {
  const { supabase, user } = await requireAdmin();
  const slug = str(f, "slug");
  const back = (q: Record<string, string>) => redirect(`/book/${slug}?${new URLSearchParams(q)}`);
  const { data: session, error } = await supabase.rpc("book_session", {
    p_slot: str(f, "slot"), p_student: str(f, "student"), p_format: str(f, "format"),
  });
  if (error || !session) back({ error: sentence(error?.message ?? "Could not book") });
  const meet = await attachMeet(session as Booked, user.id);
  back({ booked: meet ? "meet" : "1" });
}

/** A student books themselves: optional resume/LinkedIn refresh, then the booking. Quota, clashes and caps are checked in the database. */
export async function bookAsStudent(f: FormData) {
  const { supabase, user } = await requireStudent();
  const slug = str(f, "slug"), slot = str(f, "slot");
  const fail = (m: string) => redirect(`/student/book/${slug}?${new URLSearchParams({ slot, error: sentence(m) })}`);
  const { data: me } = await supabase.from("students").select("id, linkedin_url").eq("user_id", user.id).single();
  if (!me) fail("We could not find your student record");
  if (await slotClashes(slot)) fail("The interviewer just got busy at that time. Please pick another time");
  const file = f.get("resume");
  if (file instanceof File && file.size > 0) {
    if (file.type !== "application/pdf") fail("Resume must be a PDF");
    if (file.size > 5 * 1024 * 1024) fail("Resume must be under 5 MB");
    const path = `${me!.id}/resume.pdf`;
    const { error } = await supabase.storage.from("resumes").upload(path, file as File, { upsert: true, contentType: "application/pdf" });
    if (error) fail(error.message);
    await supabase.from("career_profiles").upsert({ student_id: me!.id, resume_path: path });
  }
  const linkedin = str(f, "linkedin");
  if (linkedin && linkedin !== me!.linkedin_url) await supabase.from("students").update({ linkedin_url: linkedin }).eq("id", me!.id);
  const { data: session, error } = await supabase.rpc("book_session", { p_slot: slot, p_student: me!.id, p_format: str(f, "format") });
  if (error || !session) fail(error?.message ?? "Could not book");
  const booked = session as Booked;
  const focus = str(f, "focus"), questions = str(f, "questions");
  if (focus || questions) {
    await supabase.rpc("set_session_prep", { p_session: booked.id, p_focus: focus, p_questions: questions });
    booked.student_focus = focus || null; booked.student_questions = questions || null;
  }
  await attachMeet(booked);
  revalidatePath("/student", "layout");
  redirect(`/student/book/${slug}?done=${booked.id}`);
}

/** A student moves a booked mock to another open time with the same interviewer (free if 12+ hours ahead). */
export async function moveMock(f: FormData) {
  const { supabase } = await requireStudent();
  const slug = str(f, "slug"), old = str(f, "session");
  if (await slotClashes(str(f, "slot"))) redirect(`/student/book/${slug}?${new URLSearchParams({ move: old, error: "The interviewer just got busy at that time. Please pick another time." })}`);
  const { data, error } = await supabase.rpc("reschedule_session", { p_session: old, p_slot: str(f, "slot") });
  if (error || !data) redirect(`/student/book/${slug}?${new URLSearchParams({ move: old, error: sentence(error?.message ?? "Could not move it") })}`);
  const s = data as Booked & { calendar_event_id: string | null; calendar_owner: string | null };
  let note = "Moved. The calendar invite has the new time.";
  if (s.calendar_event_id && s.calendar_owner && googleConfigured()) {
    const end = new Date(Date.parse(s.scheduled_at) + s.duration_min * 60e3).toISOString();
    await moveEvent(s.calendar_owner, s.calendar_event_id, s.scheduled_at, end).catch(() => { note = "Moved. Ask the interviewer to update the calendar invite."; });
  } else {
    const meet = await attachMeet(s);
    note = meet ? "Moved. A new invite with the Meet link is in your calendar." : "Moved.";
  }
  await cancelBot(old).catch(() => {});
  if (s.calendar_event_id) await scheduleBot(s.id).catch(() => {});
  revalidatePath("/student", "layout");
  redirect(`/student/mocks?ok=${encodeURIComponent(note)}`);
}

/** A student starts a 15-minute mock right now with an interviewer who takes instant mocks (used for testing). */
export async function startNow(f: FormData) {
  const { supabase } = await requireStudent();
  const slug = str(f, "slug");
  const { data, error } = await supabase.rpc("instant_session", { p_interviewer: str(f, "interviewer") });
  if (error || !data) redirect(`/student/book/${slug}?${new URLSearchParams({ error: sentence(error?.message ?? "Could not start the mock") })}`);
  const booked = data as Booked;
  await attachMeet(booked);
  revalidatePath("/student", "layout");
  redirect(`/student/book/${slug}?done=${booked.id}`);
}
