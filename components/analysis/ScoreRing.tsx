interface Props {
  score: number;
  size?: number;
}

/** M3-1: the score ring, shown on `/resume/analysis` and the dashboard's master card. */
export function ScoreRing({ score, size = 72 }: Props) {
  const radius = size * 0.39;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - score / 100);
  const color = score >= 80 ? "var(--color-accent)" : score >= 60 ? "var(--color-warning)" : "var(--color-danger)";

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Resume score ${score} out of 100`}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--border)" strokeWidth={size * 0.11} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={size * 0.11}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x={size / 2} y={size / 2 + size * 0.07} textAnchor="middle" className="fill-foreground text-sm font-semibold">
        {score}
      </text>
    </svg>
  );
}
