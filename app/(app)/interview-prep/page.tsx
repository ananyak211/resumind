import type { Metadata } from "next";

import { Placeholder } from "@/components/Placeholder";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Interview prep",
  "Prepare for interviews using the resume version and job you already saved.",
);

export default function Page() {
  return <Placeholder title="Interview prep" module="Module 10 · AI interview preparation" />;
}
