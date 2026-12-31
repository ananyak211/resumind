import { Suspense } from "react";

import { AuthForm } from "@/components/auth/AuthForm";
import { AuthSplit } from "@/components/auth/AuthSplit";

export default function SignupPage() {
  return (
    <AuthSplit
      title="Get started"
      lede="Tailor your resume for every job, free during beta."
      switchPrompt="Already have an account?"
      switchHref="/login"
      switchLabel="Log in / Sign in"
    >
      <Suspense fallback={null}>
        <AuthForm mode="signup" />
      </Suspense>
    </AuthSplit>
  );
}
