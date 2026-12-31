import type { Metadata } from "next";

import { InterviewPrepPage } from "@/components/interview-prep/InterviewPrepPage";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Interview prep",
  "Prepare for this application using the resume version and job you already saved.",
);

export default async function Page({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  return <InterviewPrepPage applicationId={applicationId} />;
}
