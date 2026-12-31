"use client";

import { usePathname } from "next/navigation";

import { MobileTabBar } from "@/components/app-shell/MobileTabBar";
import { Sidebar } from "@/components/app-shell/Sidebar";
import { TopBar } from "@/components/app-shell/TopBar";
import { titleForPath } from "@/lib/nav";

interface Props {
  children: React.ReactNode;
  userEmail?: string | null;
  usage?: { used: number; limit: number };
}

/** The authenticated app shell (PRD 3.5): sidebar + top bar on desktop, a bottom tab bar on
 * mobile, with the page content padded to clear both. */
export function AppShell({ children, userEmail, usage }: Props) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen bg-[#f7fbff] text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={titleForPath(pathname)} usage={usage} userEmail={userEmail} />
        <main className="flex-1 overflow-x-hidden px-4 py-6 pb-20 md:px-8 md:pb-8">{children}</main>
      </div>
      <MobileTabBar />
    </div>
  );
}
