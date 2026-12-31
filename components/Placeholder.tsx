interface Props {
  title: string;
  module: string;
  description?: string;
}

/** Marks a route as scaffolded but not yet built. The app shell already shows the page title. */
export function Placeholder({ title, module, description }: Props) {
  return (
    <div className="rounded-[10px] border border-border bg-white p-6">
      <h2 className="font-display text-2xl">{title}</h2>
      <p className="font-italic mt-2 text-base text-muted-foreground">{description ?? `${module} — not built yet.`}</p>
    </div>
  );
}
