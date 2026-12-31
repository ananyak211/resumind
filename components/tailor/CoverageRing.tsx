interface Props {
  before: number;
  after: number | null;
}

/** PRD 7.6: "coverage ring (before → now)" at the top of the workspace. A plain inline SVG
 * donut - no chart library needed for one ring. */
export function CoverageRing({ before, after }: Props) {
  const value = after ?? before;
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - value / 100);

  return (
    <div className="flex items-center gap-3">
      <svg width="72" height="72" viewBox="0 0 72 72" className="shrink-0" role="img" aria-label={`Coverage ${value}%`}>
        <circle cx="36" cy="36" r={radius} fill="none" stroke="var(--border)" strokeWidth="8" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 36 36)"
        />
        <text x="36" y="41" textAnchor="middle" className="fill-foreground text-sm font-semibold">
          {value}%
        </text>
      </svg>
      <div className="text-sm text-muted-foreground">
        {after !== null ? (
          <span>
            Coverage: <span className="font-medium text-foreground">{before}%</span> →{" "}
            <span className="font-medium text-foreground">{after}%</span>
          </span>
        ) : (
          <span>Coverage before tailoring</span>
        )}
      </div>
    </div>
  );
}
