"use client";

import { use } from "react";

import { VersionPreviewScreen } from "@/components/VersionPreviewScreen";

export function VersionPreviewLoader({
  params,
}: {
  params: Promise<{ id: string; jobId: string; versionId: string }>;
}) {
  const { id, versionId } = use(params);
  return <VersionPreviewScreen resumeId={id} versionId={versionId} />;
}
