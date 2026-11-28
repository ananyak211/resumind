"use client";

import { use } from "react";

import { TailoredDownloadScreen } from "@/components/TailoredDownloadScreen";

export function DownloadLoader({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = use(params);
  return <TailoredDownloadScreen resumeId={id} jobId={jobId} />;
}
