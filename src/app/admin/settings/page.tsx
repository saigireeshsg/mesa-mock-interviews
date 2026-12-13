import { requireAdmin } from "@/lib/auth";
import { googleConfigured, upcomingEvents } from "@/lib/google";
import { disconnectCalendar } from "./actions";

const MSG: Record<string, string> = {
  calendar_connected: "Google Calendar connected.",
  calendar_disconnected: "Google Calendar disconnected and access revoked.",
  google_not_configured: "Google sign-in is not configured on the server yet (GOOGLE_CLIENT_ID / SECRET).",
  google_denied: "Google access was not granted.",
  google_state: "The Google sign-in expired. Try again.",
  google_no_refresh: "Google did not return offline access. Remove the app from your Google account permissions and connect again.",
  google_scope: "Calendar permission was not granted. Tick the calendar box on Google's consent screen.",
  google_exchange: "Could not finish connecting to Google. Try again.",
};

export default async function Settings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase, user, name, role } = await requireAdmin();
  const sp = await searchParams;
  const { data: conn } = await supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string; connected_at: string }>();
  let events: { id: string; summary: string; start: string }[] = [];
  let eventsError: string | null = null;
  if (conn) {
    try { events = await upcomingEvents(user.id); } catch (e) { eventsError = (e as Error).message; }
  }

  return (
    <>
      <div className="head"><div><div className="crumb">Settings</div><h1>Profile &amp; calendar</h1></div></div>
      {sp.ok && <div className="alert ok">{MSG[sp.ok] ?? sp.ok}</div>}
      {sp.error && <div className="alert err">{MSG[sp.error] ?? sp.error}</div>}

      <div className="two">
        <div className="panel">
          <h2>Google Calendar</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            When connected, every mock you book creates an event on your calendar with a Google Meet link, invites the student and
            interviewer, and sends reminders 24 hours and 1 hour before.
          </p>
          {conn ? (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <span className="badge active">Connected</span><span>{conn.google_email}</span>
                <span className="muted">since {new Date(conn.connected_at).toLocaleDateString("en-IN")}</span>
              </div>
              <h3>Next on your calendar</h3>
              {eventsError && <div className="alert err">{eventsError}</div>}
              {events.map((e) => (
                <div key={e.id} style={{ borderTop: "1px solid var(--line)", padding: "6px 0" }}>
                  <span className="muted">{new Date(e.start).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> · {e.summary}
                </div>
              ))}
              {!events.length && !eventsError && <div className="muted">Nothing upcoming.</div>}
              <form action={disconnectCalendar} style={{ marginTop: 14 }}><button className="btn danger small">Disconnect</button></form>
            </>
          ) : googleConfigured() ? (
            <a className="btn" href="/api/google/connect">Connect Google Calendar</a>
          ) : (
            <div className="alert err" style={{ marginBottom: 0 }}>{MSG.google_not_configured}</div>
          )}
        </div>
        <div className="panel">
          <h2>Your profile</h2>
          <div className="muted">Name</div><div style={{ marginBottom: 10 }}>{name ?? "–"}</div>
          <div className="muted">Email</div><div style={{ marginBottom: 10 }}>{user.email}</div>
          <div className="muted">Role</div><div>{role === "admin" ? "Placement admin" : role}</div>
        </div>
      </div>
    </>
  );
}
