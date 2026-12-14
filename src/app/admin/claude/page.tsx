import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/admin";
import { makeToken, revokeAccess, undoFromApp } from "./actions";

type Change = {
  change_id: number; at: string; by: string | null; source: string; undo_of: number | null; undone: boolean;
  rows: { table: string; id: string; action: string; what: string | null; fields: Record<string, [unknown, unknown]> | null }[];
};

const ASK = [
  "What needs my attention today?",
  "Which students are practising, and who has stalled?",
  "Add Neha Kapoor (neha@swiggy.in, Product lead at Swiggy) as an interviewer and give me her link.",
  "Which interviewers owe feedback? Draft a nudge to each.",
  "Move Aarav's case mock with Asha to her next free time on Thursday.",
  "Cancel every mock with Rohan next week. Show me first.",
  "What did Claude change today? Undo the last one.",
  "Which students haven't booked in 30 days, and who has open times for them?",
];
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const val = (v: unknown) => (v === null || v === undefined ? "empty" : typeof v === "string" ? (/^\d{4}-\d\d-\d\dT/.test(v) ? when(v) : v) : JSON.stringify(v));
function describe(c: Change) {
  return c.rows.map((r) => {
    const what = r.what ?? `${r.table} ${r.id.slice(0, 8)}`;
    if (r.action === "insert") return `Added ${r.table === "sessions" ? "mock" : r.table.replace(/s$/, "")}: ${what}`;
    if (r.action === "delete") return `Removed ${what}`;
    const f = Object.entries(r.fields ?? {}).filter(([k]) => !["status_changed_at", "slot_id", "last_asked_at"].includes(k));
    return f.length ? `${what}: ${f.map(([k, [a, b]]) => `${k.replace(/_/g, " ")} ${val(a)} → ${val(b)}`).join(", ")}` : null;
  }).filter(Boolean).join(" · ");
}

export default async function ConnectClaude({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; token?: string }> }) {
  const { supabase, user } = await requireAdmin();
  const sp = await searchParams;
  const url = `${env.siteUrl()}/api/mcp`;
  const svc = createServiceClient();
  const [{ data: tokens }, { data: changes }] = await Promise.all([
    svc.from("mcp_tokens").select("token_hash, kind, client_id, label, last_used_at, created_at, mcp_clients(client_name)")
      .eq("user_id", user.id).is("revoked_at", null).in("kind", ["refresh", "personal"]).order("created_at", { ascending: false }),
    supabase.rpc("mcp_changes", { p_limit: 15 }),
  ]);
  type T = { token_hash: string; kind: string; client_id: string | null; label: string | null; last_used_at: string | null; created_at: string; mcp_clients: { client_name: string | null } | null };
  const live = (tokens ?? []) as unknown as T[];
  const apps = [...new Map(live.filter((t) => t.kind === "refresh" && t.client_id).map((t) => [t.client_id!, t])).values()];
  const personal = live.filter((t) => t.kind === "personal");

  return (
    <>
      <div className="head"><div><div className="crumb">Settings</div><h1>Connect Claude</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>Run the placement desk by asking Claude. It sees what you see, changes what you can, and every change can be undone.</p></div></div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="two">
        <div>
          <div className="panel">
            <h2>Claude on web, desktop or phone</h2>
            <p className="muted" style={{ marginTop: 0 }}>Needs a paid Claude plan. On a Team or Enterprise plan an owner adds the connector once for everyone.</p>
            <ol style={{ paddingLeft: 18, lineHeight: 1.8, margin: "0 0 12px" }}>
              <li>In Claude, open <b>Settings → Connectors → Add custom connector</b>.</li>
              <li>Name it <b>Mesa placement</b> and paste this URL:</li>
            </ol>
            <input readOnly value={url} style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 13, height: 40, padding: "0 10px" }} />
            <ol start={3} style={{ paddingLeft: 18, lineHeight: 1.8, margin: "12px 0 0" }}>
              <li>Click <b>Connect</b>. You land here: sign in with your admin account and click <b>Allow</b>.</li>
              <li>In a chat, turn the connector on from the tools menu and ask away.</li>
            </ol>
          </div>

          <div className="panel" id="code">
            <h2>Claude Code or another MCP client</h2>
            <p className="muted" style={{ marginTop: 0 }}>Sign in the same way with <code>claude mcp add --transport http mesa {url}</code>, then run <code>/mcp</code>. For scripts, make a token instead:</p>
            {sp.token ? (
              <div className="alert warn">
                Copy it now, it is shown once:
                <input readOnly value={sp.token} style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 12, height: 36, margin: "8px 0", padding: "0 8px" }} />
                <code style={{ fontSize: 12, wordBreak: "break-all" }}>claude mcp add --transport http mesa {url} --header &quot;Authorization: Bearer {sp.token}&quot;</code>
              </div>
            ) : (
              <form action={makeToken} className="row">
                <input name="label" placeholder="What it is for, e.g. my laptop" style={{ height: 32, padding: "0 10px", flex: 1 }} />
                <button className="btn small">Make a token</button>
              </form>
            )}
          </div>

          <div className="panel" id="history">
            <h2>What changed</h2>
            <p className="muted" style={{ marginTop: 0 }}>Every change, from the app, Claude or an agent. Undo puts all of it back, calendar invite included. Undoing an undo redoes it.</p>
            {(changes as Change[] | null)?.map((c) => {
              const text = describe(c);
              if (!text) return null;
              return (
                <div key={c.change_id} style={{ borderTop: "1px solid var(--line)", padding: "10px 0", display: "flex", gap: 12, alignItems: "start" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <span className={`badge${c.source === "claude" ? " scheduled" : ""}`}>{c.undo_of ? "Undo" : c.source === "claude" ? "Claude" : c.source === "app" ? "App" : c.source}</span>
                      <span className="muted" style={{ fontSize: 13 }}>{when(c.at)} · {c.by ?? "system"} · #{c.change_id}</span>
                      {c.undone && <span className="badge cancelled">Undone</span>}
                    </div>
                    <div style={{ fontSize: 14, marginTop: 4 }}>{text}</div>
                  </div>
                  {!c.undone && (
                    <form action={undoFromApp}><input type="hidden" name="change" value={c.change_id} /><button className="btn secondary small">Undo</button></form>
                  )}
                </div>
              );
            })}
            {!(changes as Change[] | null)?.length && <div className="muted">Nothing yet.</div>}
          </div>
        </div>

        <div>
          <div className="panel">
            <h2>Try asking</h2>
            <ul style={{ paddingLeft: 18, lineHeight: 1.7, margin: 0 }}>{ASK.map((a) => <li key={a}>{a}</li>)}</ul>
            <p className="muted" style={{ marginBottom: 0 }}>Claude previews bulk changes and cancels before doing them, and tells you the change number so you can say &quot;undo that&quot;.</p>
          </div>
          <div className="panel">
            <h2>Who has access</h2>
            {[...apps.map((t) => ({ key: t.client_id!, name: t.mcp_clients?.client_name ?? "Claude", since: t.created_at, used: t.last_used_at, field: "client_id", value: t.client_id! })),
              ...personal.map((t) => ({ key: t.token_hash, name: `Token: ${t.label ?? "Claude Code"}`, since: t.created_at, used: t.last_used_at, field: "token_hash", value: t.token_hash }))]
              .map((a) => (
                <div key={a.key} className="row" style={{ borderTop: "1px solid var(--line)", padding: "8px 0", justifyContent: "space-between" }}>
                  <div><div>{a.name}</div><div className="muted" style={{ fontSize: 12 }}>since {when(a.since)}{a.used ? ` · used ${when(a.used)}` : ""}</div></div>
                  <form action={revokeAccess}><input type="hidden" name={a.field} value={a.value} /><button className="btn danger small">Remove</button></form>
                </div>
              ))}
            {!apps.length && !personal.length && <div className="muted">Nothing connected yet.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
