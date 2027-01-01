"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInOrCreate } from "@/lib/auth-password";
import { createClient } from "@/lib/supabase/client";

const credentialsSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type CredentialsForm = z.infer<typeof credentialsSchema>;

interface Props {
  mode: "login" | "signup";
}

export function AuthForm({ mode }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/dashboard";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<CredentialsForm>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: CredentialsForm) {
    setError(null);
    setBusy(true);
    try {
      const supabase = createClient();
      const result = await signInOrCreate(supabase.auth, values.email, values.password);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(next);
      router.refresh();
    } catch {
      setError("Couldn't sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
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
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          disabled={busy}
          className="h-11 rounded-lg px-3"
          {...form.register("password")}
        />
        {form.formState.errors.password && (
          <p role="alert" className="text-sm text-danger">
            {form.formState.errors.password.message}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "Signing in…" : mode === "signup" ? "Create account" : "Sign in"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
