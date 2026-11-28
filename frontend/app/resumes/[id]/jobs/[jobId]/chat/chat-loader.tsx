"use client";

import { use } from "react";

import { ExperienceChatScreen } from "@/components/ExperienceChatScreen";

export function ChatLoader({ params }: { params: Promise<{ id: string; jobId: string }> }) {
  const { id, jobId } = use(params);
  return <ExperienceChatScreen resumeId={id} jobId={jobId} />;
}
