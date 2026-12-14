/** Hand-drawn accents. Pure SVG strokes, so they stay crisp and cost nothing. Decorative: hidden from screen readers. */
const S = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export const Squiggle = ({ w = 120, className = "" }: { w?: number; className?: string }) => (
  <svg {...S} className={`dd ${className}`} width={w} height={12} viewBox="0 0 120 12" preserveAspectRatio="none"><path d="M2 8c10-8 18 6 28-1s18-6 28 1 18 6 28-1 18-6 32 0" /></svg>
);
export const Sparkle = ({ s = 22, className = "" }: { s?: number; className?: string }) => (
  <svg {...S} className={`dd ${className}`} width={s} height={s} viewBox="0 0 24 24"><path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" /></svg>
);
export const Star = ({ s = 22, className = "" }: { s?: number; className?: string }) => (
  <svg {...S} className={`dd ${className}`} width={s} height={s} viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></svg>
);
export const LoopArrow = ({ s = 56, className = "" }: { s?: number; className?: string }) => (
  <svg {...S} className={`dd ${className}`} width={s} height={s * 0.6} viewBox="0 0 60 36"><path d="M3 30c8-2 14-8 14-15 0-6-6-9-9-5-4 5 4 12 14 12 12 0 22-8 30-18M46 3l7 1-1 7" /></svg>
);
export const Dots = ({ className = "" }: { className?: string }) => (
  <svg className={`dd ${className}`} width="46" height="22" viewBox="0 0 46 22" aria-hidden><g fill="currentColor"><circle cx="4" cy="4" r="2.2" /><circle cx="16" cy="4" r="2.2" /><circle cx="28" cy="4" r="2.2" /><circle cx="10" cy="14" r="2.2" /><circle cx="22" cy="14" r="2.2" /><circle cx="34" cy="14" r="2.2" /></g></svg>
);
export const Flame = ({ s = 22, lit = true }: { s?: number; lit?: boolean }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z" fill={lit ? "#fb923c" : "#e6e2d8"} stroke="#141414" strokeWidth="1.6" strokeLinejoin="round" /></svg>
);
