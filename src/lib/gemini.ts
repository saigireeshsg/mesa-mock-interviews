import "server-only";

/**
 * Thin client for the Gemini Interactions API. Key and model come from env so they can change without a deploy.
 * GEMINI_API_KEY is required; GEMINI_MODEL defaults to the current general model.
 */
const BASE = "https://generativelanguage.googleapis.com/v1beta";
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
const model = () => process.env.GEMINI_MODEL || "gemini-4-hydrogen";

type Part = { type: "text"; text: string } | { type: "audio"; data: string; mime_type: string };

/** Pulls the model's text out of the response, whatever envelope the API revision uses. */
function textOf(j: Record<string, unknown>): string {
  if (typeof j.output_text === "string") return j.output_text;
  const outs = (j.outputs ?? j.output) as { type?: string; text?: string }[] | undefined;
  if (Array.isArray(outs)) return outs.filter((o) => o.type === "text" || typeof o.text === "string").map((o) => o.text ?? "").join("");
  const cand = (j.candidates as { content?: { parts?: { text?: string }[] } }[] | undefined)?.[0];
  return cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

export async function gemini<T = string>(input: Part[], schema?: object): Promise<T> {
  const res = await fetch(`${BASE}/interactions`, {
    method: "POST",
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
    body: JSON.stringify({
      model: model(), input,
      ...(schema ? { response_format: { type: "text", mime_type: "application/json", schema } } : {}),
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { error?: { message?: string } }).error?.message ?? `Gemini error ${res.status}`);
  const text = textOf(j as Record<string, unknown>);
  return (schema ? JSON.parse(text) : text) as T;
}
