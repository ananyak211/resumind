import { z } from "zod";

// profiles (PRD 16.3) - supabase/migrations/0001_profiles.sql

export const defaultExportFormatSchema = z.enum(["docx", "pdf"]);
export type DefaultExportFormat = z.infer<typeof defaultExportFormatSchema>;

export const profileSchema = z.object({
  id: z.uuid(), // = auth.users.id
  full_name: z.string().nullable(),
  target_roles: z.array(z.string()),
  locations: z.array(z.string()),
  experience_level: z.string().nullable(),
  /** supabase/migrations/0022_profiles_default_export_format.sql - PRD 3.5 lists this as a
   * real setting; not in PRD 16.3's own column list. */
  default_export_format: defaultExportFormatSchema,
  created_at: z.iso.datetime({ offset: true }),
});
export type Profile = z.infer<typeof profileSchema>;

/** PRD 3.3 onboarding step 3 and 3.5 Settings: what the user can actually set. Never written
 * into the resume. */
export const profileUpdateSchema = profileSchema.pick({
  full_name: true,
  target_roles: true,
  locations: true,
  experience_level: true,
  default_export_format: true,
}).partial();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
