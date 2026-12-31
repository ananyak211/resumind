interface Props {
  title: string;
  module: string;
  description?: string;
}

/** Marks a route as scaffolded but not yet built. The app shell already shows the page title. */
export function Placeholder({ title, module, description }: Props) {
  return (
    <div className="rounded-[10px] border border-border bg-card p-6">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{description ?? `${module} — not built yet.`}</p>
    </div>
  );
}
