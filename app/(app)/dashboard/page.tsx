import type { Metadata } from "next";

import { Dashboard } from "@/components/dashboard/Dashboard";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Dashboard",
  "Your Resumind home: tailor a resume, review versions, and continue where you left off.",
);

export default function Page() {
  return <Dashboard />;
}
