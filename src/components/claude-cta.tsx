import Link from "next/link";

const ASKS = ["How did today go against our targets?", "Add Neha Kapoor (neha@swiggy.in) as an interviewer and email her the link", "Show Aarav's last scorecard"];

/** Call to action for the placement team to run the desk from Claude. Compact once connected. */
export function ClaudeCta({ connected }: { connected: boolean }) {
  if (connected) {
    return (
      <div className="panel row" style={{ justifyContent: "space-between", padding: "12px 16px" }}>
        <span><span className="badge active" style={{ marginRight: 8 }}>Claude connected</span>Ask it to book, move, add interviewers or find who is stalling. Every change can be undone.</span>
        <Link href="/admin/claude#history" className="btn secondary small">What Claude changed</Link>
      </div>
    );
  }
  return (
    <div className="panel" style={{ borderColor: "var(--accent)", display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 260 }}>
        <h2 style={{ margin: "0 0 4px" }}>Run the placement desk from Claude</h2>
        <p className="muted" style={{ margin: "0 0 8px" }}>Connect once, then just ask. Claude sees every mock, student and interviewer, makes changes as you, and every change can be undone.</p>
        <div className="row" style={{ gap: 6 }}>{ASKS.map((a) => <span key={a} className="badge">&ldquo;{a}&rdquo;</span>)}</div>
      </div>
      <Link href="/admin/claude" className="btn">Connect Claude</Link>
    </div>
  );
}
