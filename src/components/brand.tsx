/** Mesa mark: lowercase m under a bar, drawn as SVG so it stays crisp at any size. */
export function MesaMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={(size * 40) / 47} viewBox="0 0 47 40" fill="none" aria-label="Mesa" role="img" className={className}>
      <rect x="0" y="0" width="47" height="5" rx="1" fill="currentColor" />
      <path d="M4.5 40V11M4.5 24a9.5 8.5 0 0 1 19 0V40M23.5 24a9.5 8.5 0 0 1 19 0V40" stroke="currentColor" strokeWidth="9" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <MesaMark size={26} />
      <span>
        <b>Mock Interview Prep</b>
      </span>
    </span>
  );
}
