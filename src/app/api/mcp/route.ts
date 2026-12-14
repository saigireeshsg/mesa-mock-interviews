import { CORS, json, preflight } from "@/lib/mcp/http";
import { origin, verifyBearer } from "@/lib/mcp/oauth";
import { callTool, toolList } from "@/lib/mcp/tools";

/**
 * Remote MCP server (Streamable HTTP, stateless, JSON responses) for the placement team's Claude.
 * Auth: OAuth access token from /admin/claude/authorize, or a personal token made on /admin/claude.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = `You are helping Mesa's placement team run mock interviews. Times are India time (Asia/Kolkata).
Start with "today" for the queue or "daily_summary" for numbers against targets (mock score is 1.0-4.0), and "who_is_practising" for which students are active, stalled or not started. Use "find" to turn names into ids. To add an interviewer, "add_interviewer" returns their onboarding link.
Before any write that touches more than one mock or person, or that cancels, run it with dry_run true, show the admin what would change, and wait for a yes.
Every write returns a change_id. Tell the admin, so they can say "undo that". "recent_changes" shows what anyone changed (app, Claude, agents); "undo_change" reverses one, and undoing an undo is a redo.
Never invent ids. "draft_nudge" writes reminder emails; "send_email" sends from the admin's Gmail, only after they say yes to the exact text, because email cannot be undone.`;

type Msg = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function handle(userId: string, m: Msg) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id ?? null, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: m.id ?? null, error: { code, message } });
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "mesa-placement", title: "Mesa placement", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: toolList() });
    case "tools/call": return ok(await callTool(userId, String(m.params?.name ?? ""), (m.params?.arguments ?? {}) as Record<string, unknown>));
    case "resources/list": return ok({ resources: [] });
    case "prompts/list": return ok({ prompts: [] });
    default: return err(-32601, `Method not found: ${m.method}`);
  }
}

export async function POST(req: Request) {
  const userId = await verifyBearer(req.headers.get("authorization"));
  if (!userId) {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in as a placement admin" } }, 401, {
      "www-authenticate": `Bearer resource_metadata="${origin(req)}/.well-known/oauth-protected-resource/api/mcp"`,
    });
  }
  const body = await req.json().catch(() => null) as Msg | Msg[] | null;
  if (!body) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  const list = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(list.filter((m) => m.id !== undefined && m.method).map((m) => handle(userId, m))));
  if (!out.length) return new Response(null, { status: 202, headers: CORS }); // notifications only
  return json(Array.isArray(body) ? out : out[0]);
}

export const GET = () => new Response("Use POST", { status: 405, headers: { allow: "POST", ...CORS } });
export const DELETE = () => new Response(null, { status: 405, headers: CORS });
export const OPTIONS = preflight;
