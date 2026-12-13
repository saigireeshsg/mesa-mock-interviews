export const initials = (s: string) =>
  s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** Profile photo over initials on the lime accent; if the photo fails, the initials show. Sizes follow DESIGN.md. */
export function Avatar({ name, src, size = "sm" }: { name: string; src?: string | null; size?: "xs" | "sm" | "md" | "lg" }) {
  return (
    <span className={`av ${size}`} role="img" aria-label={name}>
      {initials(name)}
      {src && <i style={{ backgroundImage: `url("${encodeURI(src)}")` }} />}
    </span>
  );
}
