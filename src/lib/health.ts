import "server-only";
import { gemini, geminiConfigured } from "@/lib/gemini";
import { recallConfigured } from "@/lib/recall";

export type KeyState = { state: "missing" | "ok" | "error"; detail?: string };

/** Makes one real call with each key, so a typo or wrong region shows up before a demo, not during one. */
type Keys = { gemini: KeyState; recall: KeyState };
let cache: { at: number; v: Keys } | null = null;

/** Cached for 5 minutes per instance, so the public health URL cannot burn Gemini quota. */
export async function checkKeys(): Promise<Keys> {
  if (cache && Date.now() - cache.at < 5 * 60e3) return cache.v;
  cache = { at: Date.now(), v: await runChecks() };
  return cache.v;
}

async function runChecks(): Promise<Keys> {
  const g: Promise<KeyState> = !geminiConfigured() ? Promise.resolve({ state: "missing" })
    : gemini([{ type: "text", text: "Reply with the single word OK." }]).then(
      () => ({ state: "ok" as const, detail: process.env.GEMINI_MODEL || "gemini-4-hydrogen" }),
      (e: Error) => ({ state: "error" as const, detail: e.message.slice(0, 200) }));
  const r: Promise<KeyState> = !recallConfigured() ? Promise.resolve({ state: "missing" }) : (async () => {
    const regions = [process.env.RECALL_REGION || "us-west-2", "us-west-2", "us-east-1", "eu-central-1", "ap-northeast-1"];
    for (const [i, reg] of [...new Set(regions)].entries()) {
      const res = await fetch(`https://${reg}.recall.ai/api/v1/bot/?page_size=1`, { headers: { authorization: process.env.RECALL_API_KEY!, accept: "application/json" } }).catch(() => null);
      if (res?.ok) return i === 0 ? { state: "ok" as const, detail: reg } : { state: "error" as const, detail: `Key works in ${reg}. Set RECALL_REGION=${reg} in Vercel.` };
    }
    return { state: "error" as const, detail: "Recall rejected the key in every region. Copy it again from the Recall dashboard." };
  })();
  const [gemini_, recall] = await Promise.all([g, r]);
  return { gemini: gemini_, recall };
}
