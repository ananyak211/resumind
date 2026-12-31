import type { Metadata } from "next";
import type { ReactNode } from "react";

import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Onboarding",
  "Upload your master resume, review what we found, and set your target roles.",
);

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return children;
}
