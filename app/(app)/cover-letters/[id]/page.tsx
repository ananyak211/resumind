import type { Metadata } from "next";

import { CoverLetterDetail } from "@/components/cover-letters/CoverLetterDetail";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Cover letter",
  "Review a saved cover letter before you export or send it.",
);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CoverLetterDetail id={id} />;
}
