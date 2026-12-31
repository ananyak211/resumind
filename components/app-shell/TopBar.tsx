import Link from "next/link";

import { AvatarMenu } from "@/components/app-shell/AvatarMenu";
import { Button } from "@/components/ui/button";

interface Props {
  title: string;
  /** AI actions used this month vs. the plan limit — PRD 3.5 "usage indicator". */
  usage?: { used: number; limit: number };
  userEmail?: string | null;
}

export function TopBar({ title, usage, userEmail }: Props) {
  return (
    <header className="flex h-14 items-center justify-between gap-4 border-b border-border bg-card/80 px-4 backdrop-blur-sm md:px-6">
      <h1 className="font-display truncate text-base tracking-tight">{title}</h1>
      <div className="flex items-center gap-3">
        {usage && (
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {usage.used}/{usage.limit} AI actions this month
          </span>
        )}
        <Button asChild size="sm">
          <Link href="/tailor/new">Tailor for a job</Link>
        </Button>
        <AvatarMenu email={userEmail} />
      </div>
    </header>
  );
}
