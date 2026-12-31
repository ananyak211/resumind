"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

const emailSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
});

type EmailForm = z.infer<typeof emailSchema>;

interface Props {
  /** Only changes copy — both modes do the same thing (PF-1: magic link or Google), since
   * Supabase doesn't distinguish "sign up" from "sign in" for either method. */
  mode: "login" | "signup";
}

export function AuthForm({ mode }: Props) {
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/dashboard";
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<EmailForm>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: EmailForm) {
    setError(null);
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: values.email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (authError) throw authError;
      setSent(true);
    } catch {
      setError("Couldn't send the link. Check the address and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function withGoogle() {
    setError(null);
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (authError) throw authError;
    } catch {
      setError("Couldn't start Google sign-in. Try again.");
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="rounded-[10px] border border-border bg-[#d6f3ff] px-4 py-3 text-sm text-foreground">
        Check your email for a sign-in link.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" disabled={busy} className="h-11 rounded-lg px-3" {...form.register("email")} />
          {form.formState.errors.email && (
            <p role="alert" className="text-sm text-danger">
              {form.formState.errors.email.message}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? "Sending…" : mode === "signup" ? "Sign up with email" : "Send me a sign-in link"}
        </Button>
      </form>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="outline" size="lg" disabled={busy} onClick={withGoogle}>
        Continue with Google
      </Button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
