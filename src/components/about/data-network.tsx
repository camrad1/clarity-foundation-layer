import { useId } from "react";

export function DataNetwork() {
  const id = useId();
  const lineId = `${id}-line`;
  const glowId = `${id}-glow`;
  const nodes: Array<[number, number]> = [[60, 70], [150, 40], [250, 90], [330, 50], [90, 170], [200, 160], [310, 190], [140, 250], [260, 260], [360, 130]];
  const links: Array<[number, number]> = [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 2], [5, 6], [6, 9], [3, 9], [4, 7], [7, 8], [8, 6], [5, 8], [1, 5]];
  return (
    <svg viewBox="0 0 420 320" className="h-auto w-full" role="img" aria-label="Abstract network of connected data points rising into a growth trend">
      <defs>
        <linearGradient id={lineId} x1="0" x2="1">
          <stop offset="0" stopColor="var(--clarity-primary-mid)" />
          <stop offset="1" stopColor="var(--clarity-signal)" />
        </linearGradient>
        <radialGradient id={glowId}><stop offset="0" stopColor="var(--clarity-signal)" stopOpacity="0.35" /><stop offset="1" stopColor="var(--clarity-signal)" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="210" cy="160" r="150" fill={`url(#${glowId})`} />
      {links.map(([a, b], i) => {
        const start = nodes[a];
        const end = nodes[b];
        if (!start || !end) return null;
        return <line key={i} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke="var(--clarity-navy-muted)" strokeOpacity="0.35" strokeWidth="1" className={i % 3 === 0 ? "flow-dash" : ""} />;
      })}
      {nodes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 5 ? 7 : 4} fill={i === 5 ? "var(--clarity-signal)" : "var(--clarity-navy-foreground)"} fillOpacity={i === 5 ? 1 : 0.8} />)}
      <polyline points="30,300 110,282 180,288 250,250 320,226 400,180" fill="none" stroke={`url(#${lineId})`} strokeWidth="3" strokeLinecap="round" />
      <circle cx="400" cy="180" r="5" fill="var(--clarity-signal)" />
    </svg>
  );
}