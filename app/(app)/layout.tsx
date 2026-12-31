import { AppShell } from "@/components/app-shell/AppShell";
import { createClient } from "@/lib/supabase/server";

export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // middleware.ts already redirects a signed-out request to /login before this layout ever
  // renders; `user` is read again here only to pass the email down for display.
  return <AppShell userEmail={user?.email}>{children}</AppShell>;
}
