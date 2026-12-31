import type { Metadata } from "next";

import { AnalysisPage } from "@/components/analysis/AnalysisPage";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Resume analysis",
  "See analysis issues on your master resume and how to fix them using facts already in the file.",
);

export default function Page() {
  return <AnalysisPage />;
}
