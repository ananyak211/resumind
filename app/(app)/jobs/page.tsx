import type { Metadata } from "next";

import { JobsPage } from "@/components/jobs/JobsPage";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Jobs",
  "Save job descriptions and see how they match the facts on your resume.",
);

export default function Page() {
  return <JobsPage />;
}
