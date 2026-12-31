interface Props {
  title: string;
  module: string;
  description?: string;
}

/** Milestone 0 placeholder: marks a route as scaffolded but not yet built, and which PRD
 * module/milestone will fill it in. Every route in CLAUDE.md's routes table gets one of these
 * so the app shell and navigation are fully clickable from the first milestone on. */
export function Placeholder({ title, module, description }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">
        {description ?? `${module} — not built yet.`}
      </p>
    </div>
  );
}
