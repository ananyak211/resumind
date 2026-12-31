import type { Metadata } from "next";

import { VersionsLibrary } from "@/components/versions/VersionsLibrary";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Versions",
  "Browse your master resume and every saved tailored version.",
);

export default function Page() {
  return <VersionsLibrary />;
}
