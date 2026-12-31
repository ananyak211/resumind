import type { Metadata } from "next";

import { InsightsPage } from "@/components/insights/InsightsPage";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Insights",
  "See application activity and outcomes across the jobs you are tracking.",
);

export default function Page() {
  return <InsightsPage />;
}
