"use client";

import { useState } from "react";

export function CopyField({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="copybox">
      <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn secondary" onClick={async () => {
        await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500);
      }}>{done ? "Copied" : "Copy link"}</button>
    </div>
  );
}
