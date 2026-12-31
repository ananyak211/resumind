import type { Metadata } from "next";
import type { ReactNode } from "react";

import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Edit resume",
  "Edit your master resume. Saving creates a new master version.",
);

export default function ResumeEditLayout({ children }: { children: ReactNode }) {
  return children;
}
