import type { Metadata } from "next";

export const SITE_NAME = "Resumind";

export const SITE_TITLE = "Resumind — One resume. Tailored for every job. Nothing made up.";

export const SITE_DESCRIPTION =
  "Upload your resume once, paste a job description, and review suggestions that keep your original format. Every change uses only facts already in the file.";

export function pageMetadata(title: string, description: string): Metadata {
  return { title, description };
}

export const ROOT_METADATA: Metadata = {
  title: {
    default: SITE_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};
