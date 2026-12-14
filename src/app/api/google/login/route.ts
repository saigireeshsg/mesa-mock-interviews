import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authUrl, googleConfigured } from "@/lib/google";

/** "Continue with Google": one consent signs the person in and connects their calendar (students and interviewers). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const origin = u.origin;
  const student = u.searchParams.get("as") === "student";
  if (!googleConfigured()) return NextResponse.redirect(new URL(`/?role=${student ? "student" : "interviewer"}&error=google_off`, origin));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(state)); // students too: their calendar creates the Meet when they book
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/google", maxAge: 600 };
  res.cookies.set("g_oauth_state", state, opts);
  res.cookies.set("g_oauth_mode", student ? "login_student" : "login", opts);
  return res;
}
