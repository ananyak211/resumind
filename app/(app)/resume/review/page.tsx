import type { Metadata } from "next";

import { Placeholder } from "@/components/Placeholder";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Review resume",
  "Confirm or correct the facts Resumind found in your uploaded resume.",
);

export default function Page() {
  return <Placeholder title="Review what we found" module="Module 1 · Master resume upload and parsing" />;
}
