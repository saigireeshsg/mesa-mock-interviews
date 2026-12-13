// Everything is shown in India time: students and the placement team are in IST.
const TZ = "Asia/Kolkata";
export const fmtDay = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
export const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase();
export const dayKey = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
export const todayIST = () => dayKey(new Date().toISOString());

/** Groups items by their IST calendar day, keeping order. */
export function byDay<T>(items: T[], at: (t: T) => string) {
  const out = new Map<string, T[]>();
  for (const it of items) {
    const k = dayKey(at(it));
    out.set(k, [...(out.get(k) ?? []), it]);
  }
  return [...out.entries()];
}
