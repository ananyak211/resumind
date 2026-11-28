"use client";

import { useRouter } from "next/navigation";
import { use } from "react";

import { JobForm } from "@/components/JobForm";

export function NewJobLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  return <JobForm resumeId={id} onReady={(jobId) => router.push(`/resumes/${id}/jobs/${jobId}/download`)} />;
}
