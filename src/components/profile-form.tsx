"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PasswordPair } from "@/components/password-pair";
import { FORMATS, FUNCTIONS, KINDS, LEVELS } from "@/lib/taxonomy";
import { DAYS, PARTS } from "@/lib/availability";

/** Profile data shared by the interviewer's own link form and the admin form. */
export type ProfileData = {
  full_name?: string; email?: string; phone?: string | null; linkedin_url?: string | null; photo_url?: string | null;
  city?: string | null; timezone?: string; organisation?: string | null; designation?: string | null;
  years_experience?: number | null; headline?: string | null; bio?: string | null; past_companies?: string[]; education?: string[];
  functions?: string[]; formats?: string[]; levels?: string[]; sectors?: string[]; target_companies?: string[];
  target_roles?: string[]; highlights?: string[]; interview_approach?: string | null; languages?: string[];
  modes?: string[]; max_sessions_per_month?: number; scheduling_link?: string | null; weekly_availability?: string[];
  session_length_min?: number; min_notice_hours?: number; away_from?: string | null; away_until?: string | null;
  kind?: string; is_internal?: boolean; source?: string | null;
};

type Props = {
  mode: "self" | "admin";
  layout?: "steps" | "all";
  action: (f: FormData) => void | Promise<void>;
  hidden: Record<string, string>;
  data?: ProfileData;
  programs?: { id: string; code: string }[];
  selectedPrograms?: string[];
  draftKey: string;
  submitLabel: string;
  alreadySubmitted?: boolean;
  /** Self mode, first time: let them pick a password so the account exists right after submit. */
  offerPassword?: boolean;
  /** Portal edit: availability has its own page there. */
  hideAvailability?: boolean;
};

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles"];
const STEPS = ["About you", "Experience", "Interviews", "Availability", "Review"] as const;
const ADMIN_STEPS = ["Basics", "Experience", "Interviews", "Availability", "Review"] as const;
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** Comma-separated list shown as removable chips. Submits as one comma-joined field. */
function TagInput({ name, initial, placeholder }: { name: string; initial: string[]; placeholder: string }) {
  const [tags, setTags] = useState<string[]>(initial);
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const next = raw.split(",").map((t) => t.trim()).filter(Boolean).filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()));
    if (next.length) setTags([...tags, ...next]);
    setText("");
  };
  return (
    <div className="taginput">
      <input type="hidden" name={name} value={[...tags, text.trim()].filter(Boolean).join(", ")} />
      {tags.map((t) => (
        <span key={t} className="tag">{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>×</button></span>
      ))}
      <input value={text} placeholder={tags.length ? "" : placeholder}
        onChange={(e) => (e.target.value.includes(",") ? add(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); add(text); }
          if (e.key === "Backspace" && !text && tags.length) setTags(tags.slice(0, -1));
        }}
        onBlur={() => text.trim() && add(text)} />
    </div>
  );
}

function Counter({ name, max, initial, rows, placeholder }: { name: string; max: number; initial: string; rows?: number; placeholder: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      {rows ? <textarea name={name} rows={rows} maxLength={max} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
        : <input name={name} maxLength={max} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />}
      <span className="hint count">{v.length}/{max}</span>
    </>
  );
}

function Pills({ name, options, selected }: { name: string; options: readonly (readonly [string, string])[]; selected: string[] }) {
  return (
    <div className="pills">
      {options.map(([v, l]) => (
        <label key={v}><input type="checkbox" name={name} value={v} defaultChecked={selected.includes(v)} />{l}</label>
      ))}
    </div>
  );
}

export function ProfileForm(p: Props) {
  const d = p.data ?? {};
  const layout = p.layout ?? "steps";
  const form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(p.alreadySubmitted ? STEPS.length - 1 : 0);
  const [err, setErr] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(d.photo_url ?? null);
  const [name, setName] = useState(d.full_name ?? "");
  const [restored, setRestored] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [review, setReview] = useState<Record<string, string[]>>({});

  // Restore a draft saved in this browser (never the photo file).
  useEffect(() => {
    const raw = localStorage.getItem(p.draftKey);
    if (!raw || !form.current) return;
    try {
      const saved = JSON.parse(raw) as Record<string, string[]>;
      for (const el of Array.from(form.current.elements) as HTMLInputElement[]) {
        if (!el.name || el.type === "file" || el.type === "hidden" || !(el.name in saved)) continue;
        if (el.type === "checkbox") el.checked = saved[el.name].includes(el.value);
        else el.value = saved[el.name][0] ?? "";
      }
      if (saved.full_name) setName(saved.full_name[0] ?? "");
      setRestored(true);
    } catch { /* ignore a corrupt draft */ }
  }, [p.draftKey]);

  const snapshot = () => {
    const out: Record<string, string[]> = {};
    if (!form.current) return out;
    for (const el of Array.from(form.current.elements) as HTMLInputElement[]) {
      if (!el.name || el.type === "file") continue;
      out[el.name] ??= [];
      if (el.type === "checkbox") { if (el.checked) out[el.name].push(el.value); }
      else if (el.value) out[el.name].push(el.value);
    }
    return out;
  };

  const saveDraft = () => {
    const s = snapshot();
    for (const k of Object.keys(p.hidden)) delete s[k];
    localStorage.setItem(p.draftKey, JSON.stringify(s));
    setSavedAt(new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }));
  };

  const stepEl = (i: number) => form.current?.querySelector<HTMLElement>(`[data-step="${i}"]`);

  const validate = (i: number): string | null => {
    const el = stepEl(i);
    if (!el) return null;
    for (const f of Array.from(el.querySelectorAll<HTMLInputElement>("input, select, textarea"))) {
      if (!f.checkValidity()) {
        if (f.name === "consent") return "Tick the consent box to submit.";
        const label = f.closest("label")?.firstChild?.textContent?.trim() || f.getAttribute("aria-label") || "A field";
        if (!el.hidden) f.focus();
        return `${label}: ${f.validationMessage}`;
      }
    }
    if (i === 0) {
      const file = el.querySelector<HTMLInputElement>('input[type="file"]')?.files?.[0];
      if (file && file.size > 2 * 1024 * 1024) return "The photo is over 2 MB. Pick a smaller one.";
    }
    if (i === 2 && p.mode === "self") {
      if (!el.querySelector('input[name="functions"]:checked')) return "Pick at least one function.";
      if (!el.querySelector('input[name="formats"]:checked')) return "Pick at least one interview format.";
    }
    return null;
  };

  const go = (to: number) => {
    if (to > step) {
      for (let i = step; i < to; i++) { const e = validate(i); if (e) { setErr(e); setStep(i); return; } }
    }
    setErr(null);
    if (to === STEPS.length - 1) setReview(snapshot());
    setStep(to);
    setMaxStep((m) => Math.max(m, to));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const show = (i: number) => layout === "all" || step === i;
  const pct = useMemo(() => Math.round((step / (STEPS.length - 1)) * 100), [step]);
  const last = layout === "all" || step === STEPS.length - 1;
  const has = (a: string[] | undefined, v: string) => (a ?? []).includes(v);
  const hl = [...(d.highlights ?? []), "", "", ""].slice(0, 3);
  const r1 = (k: string) => review[k]?.[0] ?? "";
  const rl = (k: string) => (review[k]?.[0] ?? "").split(",").map((x) => x.trim()).filter(Boolean);

  return (
    <form ref={form} action={p.action} className={`pf ${layout}`} noValidate
      onChange={() => p.mode && saveDraft()}
      onSubmit={(e) => {
        if (layout === "steps" && step !== STEPS.length - 1) { e.preventDefault(); go(step + 1); return; }
        for (let i = 0; i < STEPS.length; i++) { const m = validate(i); if (m) { e.preventDefault(); setErr(m); if (layout === "steps") setStep(i); return; } }
        setSubmitting(true);
      }}>
      {Object.entries(p.hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}

      {layout === "steps" && (
        <div className="pf-progress">
          <ol>
            {(p.mode === "admin" ? ADMIN_STEPS : STEPS).map((s, i) => (
              <li key={s} className={i === step ? "on" : i <= maxStep ? "done" : ""}>
                <button type="button" disabled={i > maxStep} onClick={() => go(i)}><span>{i < step || (i <= maxStep && i !== step) ? "✓" : i + 1}</span>{s}</button>
              </li>
            ))}
          </ol>
          <div className="bar"><span style={{ width: `${pct}%` }} /></div>
        </div>
      )}

      {restored && <div className="alert ok pf-note">We restored what you typed last time on this device.
        <button type="button" className="btn ghost sm" onClick={() => { localStorage.removeItem(p.draftKey); location.reload(); }}>Start over</button></div>}
      {err && <div className="alert err" role="alert">{err}</div>}

      {/* 1. About */}
      <section className="panel pf-sec" data-step={0} hidden={!show(0)}>
        <header><h2>{p.mode === "self" ? "About you" : "Basics"}</h2><p className="hint">{p.mode === "self" ? "Students see your name and photo. Phone and email stay with the placement team." : "Basic details and how to reach them."}</p></header>
        <div className="pf-photo">
          <span className="av lg">{initials(name)}{photo && <i style={{ backgroundImage: `url("${photo}")` }} />}</span>
          <label className="file">
            <span className="btn secondary">{photo ? "Change photo" : "Upload photo"}</span>
            <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 2 * 1024 * 1024) { setErr("The photo is over 2 MB. Pick a smaller one."); e.target.value = ""; return; }
              setErr(null); setPhoto(URL.createObjectURL(f));
            }} />
            <span className="hint">A clear, square headshot. JPG, PNG or WebP, under 2 MB.</span>
          </label>
        </div>
        <div className="g2">
          <label>Full name<input name="full_name" required defaultValue={d.full_name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
          {p.mode === "self"
            ? <label>Email<input value={d.email ?? ""} disabled /><span className="hint">To change it, ask the placement team.</span></label>
            : <label>Email<input name="email" type="email" required defaultValue={d.email} autoComplete="off" /></label>}
          <label>Phone or WhatsApp<input name="phone" type="tel" required={p.mode === "self"} defaultValue={d.phone ?? ""} placeholder="+91 98765 43210" pattern="[0-9 +\-]{8,20}" title="Digits, spaces, + and - only" autoComplete="tel" /></label>
          <label>LinkedIn profile<input name="linkedin_url" type="url" required={p.mode === "self"} defaultValue={d.linkedin_url ?? ""} placeholder="https://www.linkedin.com/in/your-name" pattern="https?://([a-zA-Z]+\.)?linkedin\.com/.+" title="A linkedin.com profile link" /></label>
          <label>City<input name="city" defaultValue={d.city ?? ""} placeholder="Bengaluru" autoComplete="address-level2" /></label>
          <label>Time zone<select name="timezone" defaultValue={d.timezone ?? "Asia/Kolkata"}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select></label>
          {p.mode === "admin" && (<>
            <label>Type<select name="kind" defaultValue={d.kind ?? "founder"}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label>Internal or external<select name="is_internal" defaultValue={String(d.is_internal ?? false)}><option value="false">External</option><option value="true">Internal (Mesa)</option></select></label>
            <label>Referred by<input name="source" defaultValue={d.source ?? ""} placeholder="Optional" /></label>
          </>)}
        </div>
      </section>

      {/* 2. Experience */}
      <section className="panel pf-sec" data-step={1} hidden={!show(1)}>
        <header><h2>Experience</h2><p className="hint">This is what students read before they book.</p></header>
        <div className="g2">
          <label>Current role<input name="designation" required={p.mode === "self"} defaultValue={d.designation ?? ""} placeholder="Product Lead" /></label>
          <label>Company<input name="organisation" required={p.mode === "self"} defaultValue={d.organisation ?? ""} placeholder="Razorpay" autoComplete="organization" /></label>
          <label>Years of experience<input name="years_experience" type="number" inputMode="numeric" min={0} max={60} defaultValue={d.years_experience ?? ""} /></label>
          <label>Previous companies<TagInput name="past_companies" initial={d.past_companies ?? []} placeholder="Type and press Enter" /></label>
          <label>Education<TagInput name="education" initial={d.education ?? []} placeholder="BITS Pilani, IIM Ahmedabad" /></label>
        </div>
        <label>One-line headline<Counter name="headline" max={120} initial={d.headline ?? ""} placeholder="Product lead, ex-Flipkart. Hired 40+ APMs." /></label>
        <label>Short bio<Counter name="bio" max={1200} rows={4} initial={d.bio ?? ""} placeholder="A few lines about your career and what you like helping with." /></label>
        <div className="pf-group">
          <div className="pf-label">Highlights <span className="hint">Up to 3. Short and specific works best.</span></div>
          {hl.map((h, i) => <input key={i} name="highlights" defaultValue={h} maxLength={140} aria-label={`Highlight ${i + 1}`}
            placeholder={["Built payments from 0 to 10M users", "Interviewed 300+ candidates for PM roles", "Angel investor in 12 startups"][i]} />)}
        </div>
      </section>

      {/* 3. Interviews */}
      <section className="panel pf-sec" data-step={2} hidden={!show(2)}>
        <header><h2>What {p.mode === "self" ? "you interview" : "they interview"} for</h2><p className="hint">Used to match {p.mode === "self" ? "you" : "them"} with the right students and companies.</p></header>
        <div className="pf-group"><div className="pf-label">Functions{p.mode === "self" && <span className="req">Required</span>}</div>
          <Pills name="functions" options={FUNCTIONS.map((f) => [f, f] as const)} selected={d.functions ?? []} /></div>
        <div className="pf-group"><div className="pf-label">Interview formats{p.mode === "self" && <span className="req">Required</span>}</div>
          <Pills name="formats" options={FORMATS} selected={d.formats ?? []} /></div>
        <div className="pf-group"><div className="pf-label">Students {p.mode === "self" ? "you" : "they"} can assess</div>
          <Pills name="levels" options={LEVELS} selected={d.levels ?? []} /></div>
        {p.mode === "admin" && p.programs && p.programs.length > 0 && (
          <div className="pf-group"><div className="pf-label">Programs</div>
            <Pills name="programs" options={p.programs.map((x) => [x.id, x.code] as const)} selected={p.selectedPrograms ?? []} /></div>
        )}
        <div className="g2">
          <label>Companies {p.mode === "self" ? "you" : "they"} can mock for<TagInput name="target_companies" initial={d.target_companies ?? []} placeholder="Swiggy, Zepto, CRED" /><span className="hint">Where {p.mode === "self" ? "you know" : "they know"} the hiring bar</span></label>
          <label>Roles<TagInput name="target_roles" initial={d.target_roles ?? []} placeholder="APM, Founder's Office" /></label>
          <label>Sectors<TagInput name="sectors" initial={d.sectors ?? []} placeholder="Fintech, SaaS" /></label>
          <label>Languages<TagInput name="languages" initial={d.languages?.length ? d.languages : ["English"]} placeholder="English, Hindi" /></label>
        </div>
        <label>What students can expect<Counter name="interview_approach" max={1200} rows={3} initial={d.interview_approach ?? ""}
          placeholder="e.g. A 30-minute product case, then 10 minutes of feedback. Bring one product you use every day." /></label>
      </section>

      {/* 4. Availability */}
      {!p.hideAvailability && <section className="panel pf-sec" data-step={3} hidden={!show(3)}>
        <header><h2>Availability</h2><p className="hint">Pick the times that usually work. Each mock is confirmed with a calendar invite, so it lands on the calendar.</p></header>
        <div className="scroll-x">
          <table className="week">
            <thead><tr><th />{DAYS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>
              {PARTS.map(([part, l, hrs]) => (
                <tr key={part}>
                  <th style={{ textAlign: "left", paddingRight: 8 }}>{l}<div className="hint">{hrs}</div></th>
                  {DAYS.map(([k, dl]) => (
                    <td key={k}><label aria-label={`${dl} ${l}`}><input type="checkbox" name="weekly_availability" value={`${k}:${part}`}
                      defaultChecked={has(d.weekly_availability, `${k}:${part}`)} />✓</label></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="g3">
          <label>Mocks per month<input name="max_sessions_per_month" type="number" inputMode="numeric" min={0} max={30} defaultValue={d.max_sessions_per_month ?? 4} /></label>
          <label>Session length<select name="session_length_min" defaultValue={String(d.session_length_min ?? 45)}>{[30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label>
          <label>Minimum notice<select name="min_notice_hours" defaultValue={String(d.min_notice_hours ?? 24)}>
            {[[0, "None (on demand)"], [12, "12 hours"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [168, "1 week"]].map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
          <label>Away from<input type="date" name="away_from" defaultValue={d.away_from ?? ""} /></label>
          <label>Away until<input type="date" name="away_until" defaultValue={d.away_until ?? ""} /></label>
          <div className="pf-group"><div className="pf-label">Mode</div>
            <Pills name="modes" options={[["online", "Online"], ["campus", "On campus"]]} selected={d.modes?.length ? d.modes : ["online"]} /></div>
        </div>
        <label>Booking link <span className="hint">Optional</span><input name="scheduling_link" type="url" pattern="https://.+" title="Starts with https://" defaultValue={d.scheduling_link ?? ""} placeholder="https://calendly.com/you/mock" />
          <span className="hint">If {p.mode === "self" ? "you use" : "they use"} Calendly or a Google booking page, we book through it.</span></label>
      </section>}

      {/* 5. Review */}
      {layout === "steps" && (
        <section className="panel pf-sec" data-step={4} hidden={!show(4)}>
          <header><h2>Review</h2><p className="hint">This is roughly how students will see {p.mode === "self" ? "you" : "this profile"}.</p></header>
          <div className="pf-preview">
            <span className="av md">{initials(r1("full_name"))}{photo && <i style={{ backgroundImage: `url("${photo}")` }} />}</span>
            <div>
              <div className="nm">{r1("full_name")}</div>
              <div className="sub">{[r1("designation"), r1("organisation")].filter(Boolean).join(" at ")}</div>
              {r1("headline") && <div className="sub" style={{ color: "var(--ink-2)" }}>{r1("headline")}</div>}
              <div style={{ marginTop: 8 }}>
                {rl("target_companies").slice(0, 4).map((c) => <span key={c} className="tag fit">{c}</span>)}
                {(review.functions ?? []).slice(0, 3).map((c) => <span key={c} className="tag">{c}</span>)}
              </div>
            </div>
          </div>
          <dl className="pf-summary">
            <dt>Highlights</dt><dd>{(review.highlights ?? []).join(" · ") || "None"}</dd>
            <dt>Formats</dt><dd>{(review.formats ?? []).map((f) => FORMATS.find(([k]) => k === f)?.[1] ?? f).join(", ") || "None"}</dd>
            <dt>Usual times</dt><dd>{(review.weekly_availability ?? []).length ? `${review.weekly_availability.length} time${review.weekly_availability.length > 1 ? "s" : ""} a week` : "Not set"} · {r1("session_length_min")} min · up to {r1("max_sessions_per_month")} a month</dd>
            <dt>Contact</dt><dd>{[r1("phone"), r1("linkedin_url") ? "LinkedIn added" : ""].filter(Boolean).join(" · ") || "–"}</dd>
          </dl>
          <div className="pf-edits">{(p.mode === "admin" ? ADMIN_STEPS : STEPS).slice(0, 4).map((s, i) => <button key={s} type="button" className="btn secondary sm" onClick={() => go(i)}>Edit {s.toLowerCase()}</button>)}</div>
          {p.mode === "self" && (
            <label className="consent"><input type="checkbox" name="consent" required defaultChecked={p.alreadySubmitted} />
              <span>I agree that Mesa can show my name, photo, role and highlights to its students, and store the feedback I give in mock interviews.</span></label>
          )}
          {p.offerPassword && (
            <div className="pf-pass">
              <h3>Create your login</h3>
              <p className="hint">Set a password to sign in later, see your mocks and change your hours. You can also skip this and use Continue with Google.</p>
              <PasswordPair required={false} />
            </div>
          )}
        </section>
      )}

      <div className="pf-foot">
        <span className="hint">{savedAt ? `Draft saved on this device at ${savedAt}` : layout === "steps" ? `Step ${step + 1} of ${STEPS.length}` : ""}</span>
        <div className="row">
          {layout === "steps" && step > 0 && <button type="button" className="btn secondary" onClick={() => go(step - 1)}>Back</button>}
          {last
            ? <button key="submit" className="btn" type="submit" disabled={submitting}>{submitting ? "Saving…" : p.submitLabel}</button>
            : <button key="next" className="btn" type="button" onClick={() => go(step + 1)}>Continue</button>}
        </div>
      </div>
    </form>
  );
}

/** Clears a saved draft once the server has accepted the form. */
export function ClearDraft({ keys }: { keys: string[] }) {
  useEffect(() => { keys.forEach((k) => localStorage.removeItem(k)); }, [keys]);
  return null;
}
