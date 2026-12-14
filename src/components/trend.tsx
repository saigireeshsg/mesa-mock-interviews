/** Average score after each mock, as a line with verdict-coloured dots. Pure SVG, scales to its box. */
export function Trend({ points }: { points: { label: string; value: number; verdict: string; round: string }[] }) {
  if (points.length < 2) return <div className="empty">Your trend line starts after your second mock.</div>;
  const W = 960, H = 170, px = 36, py = 22;
  const x = (i: number) => px + (i * (W - 2 * px)) / (points.length - 1);
  const y = (v: number) => H - py - ((v - 1) / 3) * (H - 2 * py);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H + 34}`} className="trend" role="img" aria-label={`Average score over ${points.length} mocks, from ${points[0].value.toFixed(1)} to ${points.at(-1)!.value.toFixed(1)}`}>
      {[1, 2, 3, 4].map((v) => <g key={v}><line x1={px} x2={W - px} y1={y(v)} y2={y(v)} className="grid" /><text x={4} y={y(v) + 4} className="ax">{v}</text></g>)}
      <line x1={px} x2={W - px} y1={y(3)} y2={y(3)} className="bar-line" /><text x={px + 6} y={y(3) - 6} className="ax ready-t">Ready line</text>
      <path d={`${d} L${x(points.length - 1)},${H - py} L${x(0)},${H - py} Z`} className="area" />
      <path d={d} className="line" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r={6} className={`pt ${p.verdict}`} />
          <text x={x(i)} y={y(p.value) - 11} textAnchor="middle" className="val">{p.value.toFixed(1)}</text>
          <text x={x(i)} y={H + 6} textAnchor="middle" className="ax">{p.label}</text>
          <text x={x(i)} y={H + 22} textAnchor="middle" className="ax sub">{p.round}</text>
        </g>
      ))}
    </svg>
  );
}
