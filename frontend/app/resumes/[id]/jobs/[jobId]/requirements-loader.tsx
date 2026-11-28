"use client";

import { useRouter } from "next/navigation";
import { use } from "react";

import { RequirementsScreen } from "@/components/RequirementsScreen";

export function RequirementsLoader({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = use(params);
  const router = useRouter();
  return (
    <RequirementsScreen
      resumeId={id}
      jobId={jobId}
      onSuggestionsReady={() => router.push(`/resumes/${id}/jobs/${jobId}/suggestions`)}
    />
  );
}
