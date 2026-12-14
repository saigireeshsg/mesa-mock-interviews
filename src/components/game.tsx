import type { Badge } from "@/lib/game";

/** Progress ring. value 0–100. */
export function Ring({ value, size = 112, label, sub }: { value: number; size?: number; label: string; sub?: string }) {
  const r = (size - 14) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(20,20,20,.08)" strokeWidth="10" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#141414" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-in"><b>{label}</b>{sub && <span>{sub}</span>}</div>
    </div>
  );
}

const ICON: Record<string, string> = {
  first: "M5 13l4 4L19 7", rated: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z", fix: "M14 7l3-3 3 3-3 3M17 4v9a4 4 0 0 1-4 4H4",
  up: "M4 17l6-6 4 4 6-6M14 9h6v6", three: "M4 12h4M10 12h4M16 12h4", ready: "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z",
  fast: "M13 2L4 14h7l-1 8 9-12h-7z", voice: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3", five: "M5 13l4 4L19 7",
  ten: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z", zero: "M3 12h5l2 3h4l2-3h5M5 5h14l2 7v7H3v-7z",
};

export function Badges({ list }: { list: Badge[] }) {
  return (
    <ul className="badges">
      {list.map((b) => (
        <li key={b.key} className={b.got ? "got" : ""} title={b.got ? b.label : `Locked: ${b.hint}`}>
          <span className="bdg"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[b.key] ?? ICON.first} /></svg></span>
          <span className="bl">{b.label}</span>
        </li>
      ))}
    </ul>
  );
}
