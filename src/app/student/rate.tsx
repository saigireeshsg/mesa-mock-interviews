"use client";

import { useState } from "react";
import { rateMock } from "./actions";

/** Two taps and an optional note. Stars are buttons so they work with a keyboard. */
export function RateInline({ session, back }: { session: string; back: string }) {
  const [r, setR] = useState(0);
  const [u, setU] = useState(0);
  return (
    <form action={rateMock} className="rate">
      <input type="hidden" name="session" value={session} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="rating" value={r} />
      <input type="hidden" name="useful" value={u} />
      <div className="rate-row"><span>Interviewer</span><Stars v={r} set={setR} /></div>
      <div className="rate-row"><span>Useful</span><Stars v={u} set={setU} /></div>
      {r > 0 && u > 0 && (
        <div className="rate-row"><input name="comment" placeholder="Anything to add? (optional)" /><button className="btn sm">Send</button></div>
      )}
    </form>
  );
}

function Stars({ v, set }: { v: number; set: (n: number) => void }) {
  return (
    <span className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={n <= v ? "on" : ""} onClick={() => set(n)} aria-label={`${n} of 5`}>★</button>
      ))}
    </span>
  );
}
