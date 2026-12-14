import "server-only";

/**
 * Thin client for the Gemini Interactions API. Key and model come from env so they can change without a deploy.
 * GEMINI_API_KEY is required; GEMINI_MODEL defaults to the current general model.
 */
const BASE = "https://generativelanguage.googleapis.com/v1beta";
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
const model = () => process.env.GEMINI_MODEL || "gemini-4-hydrogen";

export type Part = { type: "text"; text: string } | { type: "document"; data: string; mime_type: string } | { type: "audio"; data: string; mime_type: string } | { type: "audio"; uri: string; mime_type: string };

/** Pulls the model's text out of the response, whatever envelope the API revision uses. */
function textOf(j: Record<string, unknown>): string {
  if (typeof j.output_text === "string") return j.output_text;
  // 2026 revision: the answer sits in steps[] next to thought steps (which only carry a signature).
  if (Array.isArray(j.steps)) {
    type Node = { type?: string; text?: string; content?: Node[] | Node; outputs?: Node[] };
    const grab = (n: Node | undefined): string => {
      if (!n || /thought/i.test(n.type ?? "")) return "";
      if (typeof n.text === "string") return n.text;
      const kids = ([] as Node[]).concat(n.content ?? [], n.outputs ?? []);
      return kids.map(grab).join("");
    };
    const t = (j.steps as Node[]).map(grab).join("");
    if (t.trim()) return t;
  }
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
  if (!text.trim()) {
    const shape = JSON.stringify((j as { steps?: unknown[] }).steps?.map((x) => Object.keys(x as object)) ?? Object.keys(j));
    throw new Error(`Gemini returned no text (${shape.slice(0, 300)})`);
  }
  return (schema ? JSON.parse(text) : text) as T;
}

/** Uploads a large file to the Gemini Files API and waits until it can be used. Returns its URI. */
export async function uploadFile(bytes: Buffer, mime: string, name: string) {
  const key = process.env.GEMINI_API_KEY!;
  const start = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key, "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.length), "X-Goog-Upload-Header-Content-Type": mime, "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: name } }),
  });
  const up = start.headers.get("x-goog-upload-url");
  if (!up) throw new Error(`Gemini upload did not start (${start.status})`);
  const done = await fetch(up, {
    method: "POST",
    headers: { "Content-Length": String(bytes.length), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: new Uint8Array(bytes),
  });
  let file = (await done.json()).file as { name: string; uri: string; state?: string };
  for (let i = 0; i < 30 && file.state === "PROCESSING"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    file = await (await fetch(`${BASE}/${file.name}`, { headers: { "x-goog-api-key": key } })).json();
  }
  if (file.state === "FAILED") throw new Error("Gemini could not read the audio");
  return file.uri;
}
