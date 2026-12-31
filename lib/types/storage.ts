import { z } from "zod";

// The 4 private buckets from supabase/migrations/0018_storage_buckets.sql. Every object's path
// must start with the owning user's id - the bucket policies enforce this, so an upload that
// doesn't follow it is rejected by Postgres, not just by convention.

export const storageBucketSchema = z.enum(["originals", "versions", "exports", "cover-letters"]);
export type StorageBucket = z.infer<typeof storageBucketSchema>;

/** Builds the required `${user_id}/...` prefix for a path in any of the 4 buckets above. */
export function ownerPath(userId: string, ...segments: string[]): string {
  return [userId, ...segments].join("/");
}
