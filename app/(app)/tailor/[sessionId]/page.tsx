import type { Metadata } from "next";

import { TailorWorkspace } from "@/components/tailor/TailorWorkspace";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Tailor session",
  "Review AI suggestions that use only facts already in your resume, then approve the changes you want.",
);

export default async function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <TailorWorkspace sessionId={sessionId} />;
}
