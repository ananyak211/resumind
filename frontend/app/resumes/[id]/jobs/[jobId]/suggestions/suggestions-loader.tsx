"use client";

import { use } from "react";

import { SuggestionsReviewScreen } from "@/components/SuggestionsReviewScreen";

export function SuggestionsLoader({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = use(params);
  return <SuggestionsReviewScreen resumeId={id} jobId={jobId} />;
}
