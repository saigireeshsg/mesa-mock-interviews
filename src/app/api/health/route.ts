import { NextResponse } from "next/server";
import { checkKeys } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Says whether the AI keys work. No secrets in the answer, only ok / missing / error and a hint. */
export async function GET() {
  return NextResponse.json(await checkKeys(), { headers: { "cache-control": "no-store" } });
}
