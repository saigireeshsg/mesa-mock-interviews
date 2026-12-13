"use client";

import { useState } from "react";

/** Password + confirm, with a live match check. Both inputs post; the server checks again. */
export function PasswordPair({ required = true, autoFocus = false }: { required?: boolean; autoFocus?: boolean }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const short = a.length > 0 && a.length < 8;
  const off = b.length > 0 && a !== b;
  return (
    <div className="pw-pair">
      <label>Password
        <input name="password" type="password" minLength={8} required={required} autoComplete="new-password" autoFocus={autoFocus}
          placeholder="At least 8 characters" value={a} onChange={(e) => setA(e.target.value)} />
      </label>
      <label>Confirm password
        <input name="confirm" type="password" minLength={8} required={required || a.length > 0} autoComplete="new-password"
          value={b} onChange={(e) => setB(e.target.value)} aria-invalid={off} />
      </label>
      <span className={`pw-hint${short || off ? " bad" : b && !off ? " good" : ""}`}>
        {short ? "Use at least 8 characters." : off ? "The passwords don't match yet." : b && !off ? "Passwords match." : " "}
      </span>
    </div>
  );
}
