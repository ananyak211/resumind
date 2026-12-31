"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError, updateProfile } from "@/lib/api-client";

const EXPERIENCE_LEVELS = ["student", "entry", "mid", "senior", "lead"] as const;

interface Props {
  onDone: () => void;
}

/** PRD 3.3 step 3: target roles (up to 3), preferred locations, experience level - profile
 * metadata only, never written into the resume. Skippable (this step only). */
export function TargetsStep({ onDone }: Props) {
  const [roles, setRoles] = useState(["", "", ""]);
  const [locations, setLocations] = useState("");
  const [experienceLevel, setExperienceLevel] = useState<(typeof EXPERIENCE_LEVELS)[number]>("mid");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await updateProfile({
        target_roles: roles.map((r) => r.trim()).filter(Boolean),
        locations: locations
          .split(",")
          .map((l) => l.trim())
          .filter(Boolean),
        experience_level: experienceLevel,
      });
      onDone();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Target roles (up to 3)</Label>
        {roles.map((role, i) => (
          <Input
            key={i}
            value={role}
            placeholder={`Role ${i + 1}`}
            onChange={(e) => setRoles((r) => r.map((v, idx) => (idx === i ? e.target.value : v)))}
          />
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="locations">Preferred locations</Label>
        <Input id="locations" value={locations} onChange={(e) => setLocations(e.target.value)} placeholder="Bengaluru, Remote" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="experience-level">Experience level</Label>
        <select
          id="experience-level"
          value={experienceLevel}
          onChange={(e) => setExperienceLevel(e.target.value as (typeof EXPERIENCE_LEVELS)[number])}
          className="h-9 rounded-lg border border-input bg-background px-3 py-2 text-sm"
        >
          {EXPERIENCE_LEVELS.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Finish"}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Skip
        </Button>
      </div>
    </div>
  );
}
