import type { Metadata } from "next";

import { TrackerBoard } from "@/components/tracker/TrackerBoard";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Tracker",
  "Track applications, the resume version you sent, and the next follow-up.",
);

export default function Page() {
  return <TrackerBoard />;
}
