"use client";

import { useRouter } from "next/navigation";

import { UploadForm } from "@/components/UploadForm";

export function UploadScreen() {
  const router = useRouter();
  return <UploadForm onUploaded={(resume) => router.push(`/resumes/${resume.id}/jobs/new`)} />;
}
