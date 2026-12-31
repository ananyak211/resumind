"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, getProfile, updateProfile } from "@/lib/api-client";
import { createClient } from "@/lib/supabase/client";

/** PRD 3.5 Settings: profile, target roles, default export format, data export, delete
 * account, log out (PF-3). */
export function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Awaited<ReturnType<typeof getProfile>> | null>(null);
  const [fullName, setFullName] = useState("");
  const [targetRoles, setTargetRoles] = useState("");
  const [locations, setLocations] = useState("");
  const [exportFormat, setExportFormat] = useState<"docx" | "pdf">("docx");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    getProfile()
      .then((p) => {
        setProfile(p);
        setFullName(p.full_name ?? "");
        setTargetRoles(p.target_roles.join(", "));
        setLocations(p.locations.join(", "));
        setExportFormat((p as { default_export_format?: "docx" | "pdf" }).default_export_format ?? "docx");
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : "Could not load your profile."));
  }, []);

  async function save() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await updateProfile({
        full_name: fullName || null,
        target_roles: targetRoles.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3),
        locations: locations.split(",").map((s) => s.trim()).filter(Boolean),
        default_export_format: exportFormat,
      });
      setSaved(true);
      toast.success("Settings saved");
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Could not save your settings.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  async function exportData() {
    setExporting(true);
    try {
      const response = await fetch("/api/me/export");
      const body = await response.json();
      const blob = new Blob([JSON.stringify(body, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "resumind-export.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Export downloaded");
    } catch {
      setError("Could not export your data.");
      toast.error("Could not export your data.");
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount() {
    if (!window.confirm("Delete your account and everything in it? This can't be undone.")) return;
    setDeleting(true);
    try {
      const response = await fetch("/api/me", { method: "DELETE" });
      if (!response.ok) throw new Error();
      router.push("/");
    } catch {
      setError("Could not delete your account.");
      toast.error("Could not delete your account.");
      setDeleting(false);
    }
  }

  if (error && !profile) {
    return (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!profile) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Profile</h3>
        <Input aria-label="Full name" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input aria-label="Target roles" placeholder="Target roles (up to 3, comma-separated)" value={targetRoles} onChange={(e) => setTargetRoles(e.target.value)} />
        <Input aria-label="Preferred locations" placeholder="Preferred locations (comma-separated)" value={locations} onChange={(e) => setLocations(e.target.value)} />

        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Default export format</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={exportFormat === "docx" ? "default" : "outline"} onClick={() => setExportFormat("docx")}>
              DOCX
            </Button>
            <Button type="button" size="sm" variant={exportFormat === "pdf" ? "default" : "outline"} onClick={() => setExportFormat("pdf")}>
              PDF
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="button" disabled={saving} onClick={save} className="self-start">
          {saving ? "Saving…" : "Save"}
        </Button>
        {saved && <p className="text-xs text-success">Saved.</p>}
      </div>

      <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Your data</h3>
        <Button type="button" variant="outline" disabled={exporting} onClick={exportData} className="self-start">
          {exporting ? "Preparing…" : "Export all my data"}
        </Button>
      </div>

      <div className="flex flex-col gap-2 rounded-[10px] border border-border bg-card p-5">
        <h3 className="text-sm font-semibold">Account</h3>
        <Button type="button" variant="outline" onClick={signOut} className="self-start">
          Log out
        </Button>
        <Button type="button" variant="destructive" disabled={deleting} onClick={deleteAccount} className="self-start">
          {deleting ? "Deleting…" : "Delete account"}
        </Button>
      </div>
    </div>
  );
}
