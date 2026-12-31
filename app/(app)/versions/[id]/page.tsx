import type { Metadata } from "next";

import { VersionDetail } from "@/components/versions/VersionDetail";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Resume version",
  "View a saved resume version. Finalised tailored versions stay unchanged.",
);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VersionDetail versionId={id} />;
}
