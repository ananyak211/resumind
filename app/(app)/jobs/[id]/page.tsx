import type { Metadata } from "next";

import { JobDetail } from "@/components/jobs/JobDetail";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Job",
  "Review a saved job and the requirements Resumind extracted from the description.",
);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobDetail id={id} />;
}
