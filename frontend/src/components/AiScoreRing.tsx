interface Props {
  score: number;
  size?: number;
}

export function AiScoreRing({ score, size = 46 }: Props) {
  const stroke = 4;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const offset = circ - (pct / 100) * circ;

  const color =
    pct >= 72 ? "#34d399" : pct >= 58 ? "#22d3ee" : pct <= 35 ? "#fb7185" : "#fbbf24";

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(30,41,59,0.9)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${color}66)`, transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <span className="absolute font-mono-num text-[11px] font-bold text-white">{Math.round(score)}</span>
    </div>
  );
}
