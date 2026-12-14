"use client";

import { useState } from "react";

type Res = { dryRun: boolean; summary: { total: number; inserted: number; updated: number; errors: { row_no: number; roll_no: string; error: string }[] }; invited: number; error?: string; unknownHeaders?: string[] };

/** CSV in, preview, then import. The preview is a dry run of the same server check, so what you see is what lands. */
export function StudentImport({ cohorts }: { cohorts: { id: string; name: string }[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [cohort, setCohort] = useState(cohorts[0]?.id ?? "");
  const [invite, setInvite] = useState(true);
  const [res, setRes] = useState<Res | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(dry: boolean) {
    if (!file || !cohort) return;
    setBusy(true);
    const f = new FormData();
    f.set("cohortId", cohort); f.set("file", file); f.set("dryRun", String(dry)); f.set("invite", String(invite));
    const r = await fetch("/api/admin/students/import", { method: "POST", body: f });
    setRes(await r.json().catch(() => ({ error: "The server did not answer" })));
    setBusy(false);
  }

  const s = res?.summary;
  return (
    <div className="imp">
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <select value={cohort} onChange={(e) => { setCohort(e.target.value); setRes(null); }}>{cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="file" accept=".csv,text/csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} />
        <label className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} />Email each new student a sign-in link</label>
      </div>
      <p className="hint">Any Superset or admissions export works. Needs roll number, name and email; phone, group and term are picked up if present.</p>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn secondary sm" disabled={!file || busy} onClick={() => run(true)}>{busy ? "Checking…" : "Preview"}</button>
        {res?.dryRun && s && s.total > s.errors.length && <button className="btn sm" disabled={busy} onClick={() => run(false)}>Import {s.inserted + s.updated} students</button>}
      </div>
      {res?.error && <div className="alert err">{res.error}</div>}
      {s && (
        <div className="imp-res">
          <span className="chip">{s.inserted} new</span><span className="chip">{s.updated} updated</span>
          {s.errors.length > 0 && <span className="chip warn">{s.errors.length} with problems</span>}
          {!res!.dryRun && <b> Imported.{invite ? ` ${res!.invited} sign-in emails sent.` : ""}</b>}
          {s.errors.length > 0 && <ul className="nl">{s.errors.slice(0, 8).map((e) => <li key={e.row_no}>Row {e.row_no} ({e.roll_no || "no roll no"}): {e.error}</li>)}</ul>}
          {res?.unknownHeaders?.length ? <div className="hint">Ignored columns: {res.unknownHeaders.join(", ")}</div> : null}
        </div>
      )}
    </div>
  );
}
