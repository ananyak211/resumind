import type { LucideIcon } from "lucide-react";
import {
  CalendarCheck,
  FileText,
  History,
  LayoutDashboard,
  LineChart,
  Mail,
  Search,
  Settings,
  SlidersHorizontal,
  Kanban,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** Left sidebar items, PRD 3.5. Order matches the spec. */
export const SIDEBAR_NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Tailor", href: "/tailor/new", icon: SlidersHorizontal },
  { label: "Versions", href: "/versions", icon: History },
  { label: "Cover letters", href: "/cover-letters", icon: Mail },
  { label: "Jobs", href: "/jobs", icon: Search },
  { label: "Tracker", href: "/tracker", icon: Kanban },
  { label: "Interview prep", href: "/interview-prep", icon: CalendarCheck },
  { label: "Insights", href: "/insights", icon: LineChart },
  { label: "Settings", href: "/settings", icon: Settings },
];

const TITLE_OVERRIDES: [prefix: string, title: string][] = [
  ["/resume/review", "Review your resume"],
  ["/resume/edit", "Edit your resume"],
  ["/resume/analysis", "Resume analysis"],
  ["/resume", "Your resume"],
  ["/tailor/new", "Tailor for a job"],
  ["/tailor", "Tailoring workspace"],
  ["/cover-letters", "Cover letters"],
  ["/interview-prep", "Interview prep"],
];

/** The top bar's page title (PRD 3.5), derived from the path since the (app) layout is
 * shared across every route. Falls back to the matching sidebar item, then "Resumind". */
export function titleForPath(pathname: string): string {
  for (const [prefix, title] of TITLE_OVERRIDES) {
    if (pathname.startsWith(prefix)) return title;
  }
  const navMatch = SIDEBAR_NAV.find((item) => pathname.startsWith(item.href));
  return navMatch?.label ?? "Resumind";
}

/** Mobile bottom tab bar, PRD 3.5: a short subset plus "More" for the rest. */
export const MOBILE_TAB_NAV: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Tailor", href: "/tailor/new", icon: SlidersHorizontal },
  { label: "Tracker", href: "/tracker", icon: Kanban },
  { label: "More", href: "/settings", icon: FileText },
];
