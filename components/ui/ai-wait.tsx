export function AiWait({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-[10px] border border-border bg-white px-4 py-3 text-sm text-muted-foreground"
    >
      <span className="size-2 animate-pulse rounded-full bg-foreground" aria-hidden="true" />
      {children}
    </div>
  );
}
