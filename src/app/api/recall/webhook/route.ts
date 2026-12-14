import { after, NextResponse } from "next/server";
import { syncBot } from "@/lib/recall";

export const maxDuration = 300;

/**
 * Recall.ai status webhook. The body is only a hint: we look the bot up again with our own key,
 * so a forged call can at most make us check a bot early.
 */
export async function POST(req: Request) {
  const j = await req.json().catch(() => ({}));
  const id: unknown = j?.data?.bot?.id ?? j?.data?.bot_id ?? j?.bot_id;
  const event: string = j?.event ?? "";
  if (typeof id === "string" && /^[\w-]{8,64}$/.test(id) && /done|recording|status/.test(event || "status")) {
    after(() => syncBot(id).catch(() => {}));
  }
  return NextResponse.json({ ok: true });
}
