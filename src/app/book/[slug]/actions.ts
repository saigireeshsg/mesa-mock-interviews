"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireStudent } from "@/lib/auth";
import { googleConfigured, moveEvent, slotClashes } from "@/lib/google";
import { attachMeet, type Booked } from "@/lib/booking";
import { sentence } from "@/lib/profile-payload";
import { cancelBot, scheduleBot } from "@/lib/recall";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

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
