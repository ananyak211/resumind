import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthForm } from "@/components/auth/AuthForm";
import { AuthSplit } from "@/components/auth/AuthSplit";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata: Metadata = pageMetadata(
  "Log in / Sign in",
  "Sign in with your email and password to pick up the resume you already uploaded.",
);

export default function LoginPage() {
  return (
    <AuthSplit
      title="Log in / Sign in"
      lede="Welcome back. Pick up the resume you already uploaded."
      switchPrompt="New here?"
      switchHref="/signup"
      switchLabel="Get started"
    >
      <Suspense fallback={null}>
        <AuthForm mode="login" />
      </Suspense>
    </AuthSplit>
  );
}
