import type { Metadata } from "next";

import { SettingsPage } from "@/components/settings/SettingsPage";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Settings",
  "Manage your Resumind account, target roles, and data export.",
);

export default function Page() {
  return <SettingsPage />;
}
