/** Mesa mark: lowercase m under a bar, drawn as SVG so it stays crisp at any size. */
export function MesaMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={(size * 44) / 48} viewBox="0 0 48 44" fill="none" aria-label="Mesa" role="img" className={className}>
      <rect x="1" y="0" width="46" height="5" fill="currentColor" />
      <path
        d="M6 44V20M6 28c0-7 4.5-11 10-11s9.5 4 9.5 11v16M25.5 28c0-7 4.5-11 10-11S43 21 43 28v16"
        stroke="currentColor" strokeWidth="6.5"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <MesaMark size={26} />
      <span>
        <b>mesa</b> <em>mock interviews</em>
      </span>
    </span>
  );
}
