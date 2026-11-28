import type { LibraryVersion } from "@/lib/types";

export interface LibraryFilters {
  search: string; // free-text match against company or role
  company: string; // "" means any
  role: string; // "" means any
}

export const EMPTY_FILTERS: LibraryFilters = { search: "", company: "", role: "" };

const UNKNOWN_ROLE = "Unspecified role";

export function roleLabel(version: LibraryVersion): string {
  return version.role_title ?? UNKNOWN_ROLE;
}

/** Distinct companies and roles present in the table, for the filter dropdowns. */
export function filterOptions(versions: LibraryVersion[]): { companies: string[]; roles: string[] } {
  const companies = new Set<string>();
  const roles = new Set<string>();
  for (const version of versions) {
    companies.add(version.company);
    roles.add(roleLabel(version));
  }
  return { companies: [...companies].sort(), roles: [...roles].sort() };
}

export function applyFilters(versions: LibraryVersion[], filters: LibraryFilters): LibraryVersion[] {
  const search = filters.search.trim().toLowerCase();
  return versions.filter((version) => {
    if (filters.company && version.company !== filters.company) return false;
    if (filters.role && roleLabel(version) !== filters.role) return false;
    if (search) {
      const haystack = `${version.company} ${roleLabel(version)}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}
