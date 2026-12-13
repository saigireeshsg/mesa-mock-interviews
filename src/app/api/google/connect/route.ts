import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { authUrl, googleConfigured } from "@/lib/google";

export async function GET(req: Request) {
  const { user, role } = await getSessionUser();
  const origin = new URL(req.url).origin;
  if (!user || (role !== "admin" && role !== "leadership" && role !== "interviewer")) return NextResponse.redirect(new URL("/login", origin));
  if (!googleConfigured()) return NextResponse.redirect(new URL(`${role === "interviewer" ? "/interviewer" : "/admin/settings"}?error=google_not_configured`, origin));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set("g_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/google", maxAge: 600 });
  return res;
}
