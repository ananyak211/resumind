import type { Metadata } from "next";

import { Placeholder } from "@/components/Placeholder";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Your resume",
  "View the master resume Resumind uses as the source for every tailored version.",
);

export default function Page() {
  return <Placeholder title="Your resume" module="Module 1 · Master resume upload and parsing" />;
}
